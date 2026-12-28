'use server'

import { revalidatePath } from 'next/cache'
import { headers } from 'next/headers'
import { z } from 'zod'
import { requireUser } from '@/lib/session'
import { prisma } from '@/lib/prisma'
import {
  approveSimulatedPayment,
  cancelSimulatedOrder,
  createSimulatedOrder,
  deliverNotification,
  orderNotification,
  readSimulatedOrder,
} from '@/lib/mercadolibre/simulator'

export type SimulatorResult =
  | { ok: true; orderId: string; webhookStatus: number }
  | { ok: false; error: string }

const simulateSchema = z.object({
  listingId: z.string().min(1, 'Pick a listing'),
  quantity: z.coerce.number().int().min(1, 'Quantity must be at least 1'),
  unitPriceArs: z.coerce.number().positive('Price must be positive'),
  feePercent: z.coerce.number().min(0).max(100),
  shippingArs: z.coerce.number().min(0),
  taxPercent: z.coerce.number().min(0).max(100),
  paymentStatus: z.enum(['approved', 'pending']),
})

/**
 * Where our own webhook lives: the origin that served this action, so a local
 * simulation hits the local server even when APP_BASE_URL points at a tunnel or
 * production (the DB is shared, so the wrong server would happily process it).
 */
async function appBaseUrl(): Promise<string> {
  const h = await headers()
  const host = h.get('x-forwarded-host') ?? h.get('host')
  if (!host) return process.env.APP_BASE_URL ?? 'http://localhost:3002'
  const proto =
    h.get('x-forwarded-proto') ??
    (host.startsWith('localhost') || host.startsWith('127.') ? 'http' : 'https')
  return `${proto}://${host}`
}

function revalidate() {
  revalidatePath('/simulator')
  revalidatePath('/sales')
  revalidatePath('/inventory')
  revalidatePath('/dashboard')
}

/**
 * Sends the order's notification to our webhook the way ML would. The webhook
 * answers 200 at once and processes in `after()`, so the outcome shows up on
 * the webhook event a moment later, not in this response.
 */
async function notify(orderId: string): Promise<SimulatorResult> {
  const row = await prisma.mlSimulatedOrder.findUnique({
    where: { id: orderId },
    include: { account: true },
  })
  if (!row) return { ok: false, error: 'Simulated order not found' }

  try {
    const res = await deliverNotification(orderNotification(row.account, row.id), await appBaseUrl())
    revalidate()
    if (res.status >= 400) {
      return { ok: false, error: `Webhook answered ${res.status}: ${res.body}` }
    }
    return { ok: true, orderId: row.id, webhookStatus: res.status }
  } catch (err) {
    return {
      ok: false,
      error: `Could not reach the webhook: ${err instanceof Error ? err.message : String(err)}`,
    }
  }
}

/** Makes up a purchase on one of the account's listings and notifies the webhook. */
export async function simulateOrder(formData: FormData): Promise<SimulatorResult> {
  await requireUser()
  const parsed = simulateSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
  }
  const input = parsed.data

  const listing = await prisma.mlListing.findUnique({
    where: { id: input.listingId },
    include: { account: true },
  })
  if (!listing) return { ok: false, error: 'Listing not found' }

  const row = await createSimulatedOrder(listing.account, {
    mlItemId: listing.mlItemId,
    title: listing.title ?? listing.mlItemId,
    sellerSku: listing.sku,
    quantity: input.quantity,
    unitPriceArs: input.unitPriceArs,
    feeRate: input.feePercent / 100,
    shippingArs: input.shippingArs,
    taxRate: input.taxPercent / 100,
    paymentStatus: input.paymentStatus,
  })
  return notify(row.id)
}

/** Credits a pending payment and re-notifies — ML's "order paid" notification. */
export async function approveSimulatedOrderPayment(orderId: string): Promise<SimulatorResult> {
  await requireUser()
  const row = await prisma.mlSimulatedOrder.findUnique({ where: { id: orderId } })
  if (!row) return { ok: false, error: 'Simulated order not found' }
  if (readSimulatedOrder(row).order.status !== 'payment_required') {
    return { ok: false, error: 'Payment is already settled' }
  }
  await approveSimulatedPayment(row)
  return notify(orderId)
}

/** Cancels the order and re-notifies — reverses the sale if it was booked. */
export async function cancelSimulatedOrderAction(orderId: string): Promise<SimulatorResult> {
  await requireUser()
  const row = await prisma.mlSimulatedOrder.findUnique({ where: { id: orderId } })
  if (!row) return { ok: false, error: 'Simulated order not found' }
  if (readSimulatedOrder(row).order.status === 'cancelled') {
    return { ok: false, error: 'Order is already cancelled' }
  }
  await cancelSimulatedOrder(row)
  return notify(orderId)
}

/** Sends the current state again, like ML retrying or re-notifying. */
export async function resendSimulatedNotification(orderId: string): Promise<SimulatorResult> {
  await requireUser()
  return notify(orderId)
}
