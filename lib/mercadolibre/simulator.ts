import 'server-only'
import { randomUUID } from 'node:crypto'
import type { MercadoLibreAccount, MlSimulatedOrder, Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { payoutFromPayments, type MlOrder, type MpPayment } from '@/lib/mercadolibre/client'

/**
 * Mercado Libre purchase simulator.
 *
 * A real sale reaches us as a bare notification — `{ resource: '/orders/<id>',
 * topic: 'orders_v2', user_id, ... }` — after which `processOrder` GETs the
 * order from ML and its payment from Mercado Pago. To exercise that whole path
 * without a real buyer, the simulator:
 *
 *   1. makes up an order + payment in the exact shape those two APIs return and
 *      stores them as an `MlSimulatedOrder`;
 *   2. POSTs the same notification body ML would to our own webhook endpoint.
 *
 * `processOrder` then finds the stored order instead of calling the APIs, and
 * everything downstream — dedupe, stock, FIFO cost, profit, Telegram — runs for
 * real. Later state changes (payment approved, cancellation) edit the stored
 * order and send a fresh notification, exactly like ML re-notifying a resource.
 */

/** The body ML POSTs to the notifications callback URL. */
export interface MlNotificationBody {
  _id: string
  resource: string
  user_id: number
  topic: string
  application_id: number
  attempts: number
  sent: string
  received: string
}

export type SimulatedPaymentStatus = 'approved' | 'pending'

export interface SimulateOrderInput {
  mlItemId: string
  title: string
  sellerSku: string | null
  quantity: number
  unitPriceArs: number
  /** ML's selling fee as a share of the gross, e.g. 0.14. */
  feeRate: number
  /** Shipping charged to the seller, ARS. */
  shippingArs: number
  /** Taxes withheld (IIBB etc.) as a share of the gross. */
  taxRate: number
  paymentStatus: SimulatedPaymentStatus
}

/** The stored order/payments, typed. */
export function readSimulatedOrder(row: MlSimulatedOrder) {
  return {
    order: row.order as unknown as MlOrder & Record<string, unknown>,
    payments: row.payments as unknown as Array<MpPayment & Record<string, unknown>>,
  }
}

/** The fixture for an ML order id, if that order was simulated on this account. */
export async function findSimulatedOrder(accountId: string, orderId: string) {
  const row = await prisma.mlSimulatedOrder.findUnique({ where: { id: orderId } })
  return row && row.accountId === accountId ? readSimulatedOrder(row) : null
}

/**
 * `getOrderPayout` for a simulated order: same arithmetic over the stored MP
 * payments, and the same null while none is approved.
 */
export function simulatedPayout(fixture: ReturnType<typeof readSimulatedOrder>) {
  const approved = fixture.payments.filter((p) => p.status === 'approved')
  return approved.length > 0 ? payoutFromPayments(approved) : null
}

/**
 * A random id shaped like ML's (orders: 16 digits starting 2000; payments and
 * shipments: 11 digits). Kept under 2^53 so it survives as a JSON number.
 */
function fakeId(prefix: string, length: number): number {
  const rest = length - prefix.length
  const digits = Array.from({ length: rest }, () => Math.floor(Math.random() * 10)).join('')
  return Number(prefix + digits)
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Creates a simulated order and returns its row. Nothing is booked yet — that
 * happens when the notification is processed.
 */
export async function createSimulatedOrder(
  account: MercadoLibreAccount,
  input: SimulateOrderInput
): Promise<MlSimulatedOrder> {
  const orderId = fakeId('2000', 16)
  const paymentId = fakeId('1', 11)
  const now = new Date().toISOString()
  const approved = input.paymentStatus === 'approved'

  const gross = round2(input.unitPriceArs * input.quantity)
  const fee = round2(gross * input.feeRate)
  const tax = round2(gross * input.taxRate)
  const shipping = round2(input.shippingArs)
  const net = round2(gross - fee - tax - shipping)

  const order = {
    id: orderId,
    status: approved ? 'paid' : 'payment_required',
    status_detail: null,
    date_created: now,
    date_closed: approved ? now : null,
    last_updated: now,
    expiration_date: null,
    currency_id: 'ARS',
    total_amount: gross,
    paid_amount: approved ? gross : 0,
    pack_id: null,
    fulfilled: null,
    tags: approved ? ['paid', 'not_delivered'] : ['not_delivered'],
    buyer: { id: fakeId('1', 9), nickname: 'TESTSIMULATOR' },
    seller: { id: Number(account.mlUserId) },
    order_items: [
      {
        item: {
          id: input.mlItemId,
          title: input.title,
          seller_sku: input.sellerSku ?? undefined,
          variation_id: null,
          condition: 'new',
        },
        quantity: input.quantity,
        unit_price: input.unitPriceArs,
        full_unit_price: input.unitPriceArs,
        currency_id: 'ARS',
        sale_fee: round2(fee / input.quantity),
        listing_type_id: 'gold_special',
      },
    ],
    payments: [
      {
        id: paymentId,
        order_id: orderId,
        status: input.paymentStatus,
        status_detail: approved ? 'accredited' : 'pending_waiting_payment',
        transaction_amount: gross,
        total_paid_amount: approved ? gross : 0,
        shipping_cost: 0,
        currency_id: 'ARS',
        date_created: now,
        date_approved: approved ? now : null,
      },
    ],
    shipping: { id: fakeId('4', 11) },
  }

  const payment = {
    id: paymentId,
    status: input.paymentStatus,
    status_detail: approved ? 'accredited' : 'pending_waiting_payment',
    currency_id: 'ARS',
    transaction_amount: gross,
    date_created: now,
    date_approved: approved ? now : null,
    external_reference: String(orderId),
    transaction_details: {
      total_paid_amount: gross,
      // MP only fills this once the money is credited.
      net_received_amount: approved ? net : null,
    },
    charges_details: [
      {
        type: 'fee',
        name: 'meli_fee',
        accounts: { from: 'collector', to: 'ml' },
        amounts: { original: fee, refunded: 0 },
      },
      {
        type: 'shipping',
        name: 'shp_fulfillment',
        accounts: { from: 'collector', to: 'mp' },
        amounts: { original: shipping, refunded: 0 },
      },
      {
        type: 'tax',
        name: 'tax_withholding_collector-iibb',
        accounts: { from: 'collector', to: 'mp' },
        amounts: { original: tax, refunded: 0 },
      },
    ],
  }

  return prisma.mlSimulatedOrder.create({
    data: {
      id: String(orderId),
      accountId: account.id,
      order: order as unknown as Prisma.InputJsonValue,
      payments: [payment] as unknown as Prisma.InputJsonValue,
    },
  })
}

/** Moves a pending simulated order to paid, as ML does once MP credits it. */
export async function approveSimulatedPayment(row: MlSimulatedOrder) {
  const { order, payments } = readSimulatedOrder(row)
  const now = new Date().toISOString()
  const gross = order.total_amount

  for (const p of order.payments ?? []) {
    Object.assign(p, { status: 'approved', status_detail: 'accredited', total_paid_amount: gross, date_approved: now })
  }
  Object.assign(order, {
    status: 'paid',
    date_closed: now,
    last_updated: now,
    paid_amount: gross,
    tags: ['paid', 'not_delivered'],
  })
  for (const p of payments) {
    const charges = (p.charges_details ?? []).reduce(
      (sum, c) => sum + (c.accounts?.from === 'collector' ? (c.amounts?.original ?? 0) : 0),
      0
    )
    Object.assign(p, {
      status: 'approved',
      status_detail: 'accredited',
      date_approved: now,
      transaction_details: { ...p.transaction_details, net_received_amount: round2(p.transaction_amount - charges) },
    })
  }
  return saveFixture(row.id, order, payments)
}

/** Cancels a simulated order, as ML does when the buyer or seller backs out. */
export async function cancelSimulatedOrder(row: MlSimulatedOrder) {
  const { order, payments } = readSimulatedOrder(row)
  const now = new Date().toISOString()
  const wasPaid = order.status === 'paid'

  Object.assign(order, {
    status: 'cancelled',
    status_detail: { code: 'buyer_cancelled', description: 'Simulated: buyer cancelled the purchase' },
    last_updated: now,
    tags: wasPaid ? ['not_delivered', 'paid', 'cancelled'] : ['cancelled'],
  })
  for (const p of order.payments ?? []) {
    p.status = wasPaid ? 'refunded' : 'cancelled'
  }
  for (const p of payments) {
    p.status = wasPaid ? 'refunded' : 'cancelled'
  }
  return saveFixture(row.id, order, payments)
}

function saveFixture(id: string, order: unknown, payments: unknown) {
  return prisma.mlSimulatedOrder.update({
    where: { id },
    data: {
      order: order as Prisma.InputJsonValue,
      payments: payments as Prisma.InputJsonValue,
    },
  })
}

/**
 * Builds the notification ML would send for this order. Each call carries a new
 * `sent`, so — like a real state change — it isn't deduped against earlier ones.
 */
export function orderNotification(account: MercadoLibreAccount, orderId: string): MlNotificationBody {
  const now = new Date()
  return {
    _id: randomUUID(),
    resource: `/orders/${orderId}`,
    user_id: Number(account.mlUserId),
    topic: 'orders_v2',
    application_id: Number(process.env.ML_CLIENT_ID ?? 0),
    attempts: 1,
    sent: now.toISOString(),
    received: now.toISOString(),
  }
}

/**
 * POSTs a notification to our own webhook over HTTP, so it goes through the
 * route handler exactly as ML's delivery would.
 */
export async function deliverNotification(body: MlNotificationBody, baseUrl: string) {
  const res = await fetch(new URL('/api/webhooks/mercadolibre', baseUrl), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
  })
  const text = await res.text()
  return { status: res.status, body: text.slice(0, 500) }
}
