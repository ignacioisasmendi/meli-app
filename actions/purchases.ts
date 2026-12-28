'use server'

import { revalidatePath } from 'next/cache'
import { z } from 'zod'
import { BatchStatus, Prisma, PurchaseStatus } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireUser } from '@/lib/session'
import {
  applyPurchase,
  movePurchaseToProduct,
  recomputeAverageCost,
  removePurchase,
  revisePurchase,
  statusOnArrival,
} from '@/lib/inventory/stock'
import { allocateOrder } from '@/lib/inventory/landed'
import { checkLowStock } from '@/lib/inventory/alerts'
import { purchaseSplitBlocker, splitPurchase } from '@/lib/inventory/split'
import { sendTelegramMessage } from '@/lib/telegram/client'
import { purchaseRegisteredMessage } from '@/lib/telegram/messages'
import type { ActionResult } from '@/actions/products'

const purchaseSchema = z.object({
  productId: z.string().min(1, 'Product is required'),
  quantity: z.coerce.number().int().positive('Quantity must be positive'),
  // `cost` is per unit or for the whole line, depending on `costMode`.
  cost: z.coerce.number().positive('Cost must be positive'),
  costMode: z.enum(['unit', 'total']).default('unit'),
  supplier: z.string().trim().optional().or(z.literal('')),
  /** The supplier's order number — groups the line under a `PurchaseOrder`. */
  orderNumber: z.string().trim().optional().or(z.literal('')),
  invoiceUrl: z.string().trim().url('Invalid invoice URL').optional().or(z.literal('')),
  status: z.nativeEnum(PurchaseStatus).default(PurchaseStatus.PURCHASED),
  purchasedAt: z.string().optional(),
  arrivedAt: z.string().optional(),
})

type Tx = Prisma.TransactionClient

const ORDER_NEEDS_SUPPLIER = 'A supplier is required to file the purchase under an order number'

/**
 * The `PurchaseOrder` a line belongs to under (supplier, order number) —
 * created on first use. Its tax/shipping header is settled by `syncOrderTotals`.
 */
async function findOrCreateOrder(
  tx: Tx,
  params: { supplier: string; orderNumber: string; purchasedAt: Date }
): Promise<string> {
  const order = await tx.purchaseOrder.upsert({
    where: {
      supplier_orderNumber: { supplier: params.supplier, orderNumber: params.orderNumber },
    },
    create: {
      supplier: params.supplier,
      orderNumber: params.orderNumber,
      purchasedAt: params.purchasedAt,
    },
    update: {},
  })
  return order.id
}

/**
 * Keeps an order's header equal to the sum of its lines' tax and shipping —
 * which is what an import writes — after a line joins, leaves or is repriced.
 * An order left with no lines is deleted.
 */
async function syncOrderTotals(tx: Tx, orderId: string | null) {
  if (!orderId) return
  const agg = await tx.purchase.aggregate({
    where: { orderId },
    _sum: { taxUsd: true, shippingUsd: true },
    _count: true,
  })
  if (agg._count === 0) {
    await tx.purchaseOrder.delete({ where: { id: orderId } })
    return
  }
  const round2 = (n: number) => Math.round(n * 100) / 100
  await tx.purchaseOrder.update({
    where: { id: orderId },
    data: {
      taxUsd: round2(agg._sum.taxUsd ?? 0),
      shippingUsd: round2(agg._sum.shippingUsd ?? 0),
    },
  })
}

function revalidatePurchases(params: {
  productIds?: Iterable<string>
  orderIds?: Iterable<string | null>
  shipmentIds?: Iterable<string | null>
}) {
  revalidatePath('/purchases')
  revalidatePath('/inventory')
  revalidatePath('/products')
  revalidatePath('/shipments')
  for (const id of new Set(params.productIds ?? [])) revalidatePath(`/products/${id}`)
  for (const id of new Set(params.orderIds ?? [])) if (id) revalidatePath(`/purchases/orders/${id}`)
  for (const id of new Set(params.shipmentIds ?? [])) if (id) revalidatePath(`/shipments/${id}`)
}

function parseDate(value: string | undefined | null): Date | null | 'invalid' {
  if (!value) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'invalid' : date
}

export async function registerPurchase(formData: FormData): Promise<ActionResult> {
  await requireUser()
  const parsed = purchaseSchema.safeParse({
    productId: formData.get('productId'),
    quantity: formData.get('quantity'),
    cost: formData.get('cost'),
    costMode: formData.get('costMode') ?? undefined,
    supplier: formData.get('supplier'),
    orderNumber: formData.get('orderNumber') ?? undefined,
    invoiceUrl: formData.get('invoiceUrl') ?? undefined,
    status: formData.get('status') ?? undefined,
    purchasedAt: formData.get('purchasedAt') ?? undefined,
    arrivedAt: formData.get('arrivedAt') || undefined,
  })
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
  }
  const { productId, quantity, cost, costMode, supplier, orderNumber, invoiceUrl } = parsed.data
  if (orderNumber && !supplier) return { ok: false, error: ORDER_NEEDS_SUPPLIER }
  const purchasedAt = parsed.data.purchasedAt ? new Date(parsed.data.purchasedAt) : new Date()
  if (Number.isNaN(purchasedAt.getTime())) return { ok: false, error: 'Invalid purchase date' }
  const arrivedAt = parsed.data.arrivedAt ? new Date(parsed.data.arrivedAt) : null
  if (arrivedAt && Number.isNaN(arrivedAt.getTime())) {
    return { ok: false, error: 'Invalid arrival date' }
  }
  // A one-off purchase is never in a shipment yet, so arriving marks it at the courier.
  const status = arrivedAt
    ? (statusOnArrival(parsed.data.status as unknown as BatchStatus, false) as unknown as PurchaseStatus)
    : parsed.data.status
  // Keep whichever figure was typed exact; the other is derived from it.
  const unitCostUsd = costMode === 'total' ? cost / quantity : cost
  const totalCostUsd = costMode === 'total' ? cost : quantity * cost

  const product = await prisma.product.findUnique({ where: { id: productId } })
  if (!product) return { ok: false, error: 'Product not found' }

  const orderId = await prisma.$transaction(async (tx) => {
    const orderId = orderNumber
      ? await findOrCreateOrder(tx, { supplier: supplier!, orderNumber, purchasedAt })
      : null
    const purchase = await tx.purchase.create({
      data: {
        productId,
        orderId,
        quantity,
        // A one-off purchase carries no order-level extras to allocate, so the
        // price paid is already the landed-in-the-USA cost.
        unitPriceUsd: unitCostUsd,
        unitCostUsd,
        totalCostUsd,
        supplier: supplier || null,
        invoiceUrl: invoiceUrl || null,
        status,
        purchasedAt,
        arrivedAt,
      },
    })
    await tx.inventoryBatch.create({
      data: {
        productId,
        purchaseId: purchase.id,
        quantity,
        remainingQuantity: quantity,
        // No import freight yet — a shipment folds that in when the box lands.
        goodsUnitCostUsd: unitCostUsd,
        unitCostUsd,
        status: status as unknown as BatchStatus,
        purchasedAt,
      },
    })
    await applyPurchase(tx, { productId, quantity, referenceId: purchase.id })
    await recomputeAverageCost(tx, productId)
    await syncOrderTotals(tx, orderId)
    return orderId
  })

  await sendTelegramMessage(
    purchaseRegisteredMessage({
      productName: product.name,
      quantity,
      unitCostUsd,
      totalCostUsd,
    })
  )

  revalidatePurchases({ productIds: [productId], orderIds: [orderId] })
  return { ok: true }
}

const editPurchaseSchema = z.object({
  purchaseId: z.string().min(1),
  quantity: z.coerce.number().int().positive('Quantity must be positive'),
  /** Supplier price for ONE unit, before tax and shipping. */
  unitPriceUsd: z.coerce.number().positive('Unit price must be positive'),
  /** This line's tax, for the whole line. */
  taxUsd: z.coerce.number().min(0, 'Tax cannot be negative').default(0),
  /** This line's supplier shipping, for the whole line. */
  shippingUsd: z.coerce.number().min(0, 'Shipping cannot be negative').default(0),
  supplier: z.string().trim().optional().or(z.literal('')),
  /** Empty takes the line out of any order. */
  orderNumber: z.string().trim().optional().or(z.literal('')),
  invoiceUrl: z.string().trim().url('Invalid invoice URL').optional().or(z.literal('')),
  /** `yyyy-MM-dd`. */
  purchasedAt: z.string().min(1, 'Purchase date is required'),
})

/**
 * Edits one purchase line. The billing side (quantity, price, tax, shipping)
 * goes through `revisePurchase`, which refuses once units were sold or sent to
 * Full; the rest — supplier, order number, invoice, date — can always change.
 *
 * The order number files the line under that supplier's `PurchaseOrder`
 * (created if new); clearing it makes the line an order of one again. Either
 * way both orders' headers are re-summed, and an order left empty goes away.
 * Product, status and arrival have their own controls.
 */
export async function updatePurchase(
  input: z.input<typeof editPurchaseSchema>
): Promise<ActionResult> {
  await requireUser()
  const parsed = editPurchaseSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
  }
  const { purchaseId, quantity, unitPriceUsd, taxUsd, shippingUsd, orderNumber, invoiceUrl } =
    parsed.data
  const supplier = parsed.data.supplier || null
  if (orderNumber && !supplier) return { ok: false, error: ORDER_NEEDS_SUPPLIER }
  const purchasedAt = parseDate(parsed.data.purchasedAt)
  if (!purchasedAt || purchasedAt === 'invalid') return { ok: false, error: 'Invalid purchase date' }

  const current = await prisma.purchase.findUnique({
    where: { id: purchaseId },
    include: { batches: { select: { shipmentId: true } } },
  })
  if (!current) return { ok: false, error: 'Purchase not found' }

  let orderId: string | null
  try {
    orderId = await prisma.$transaction(async (tx) => {
      await revisePurchase(tx, { purchaseId, quantity, unitPriceUsd, taxUsd, shippingUsd })

      const orderId = orderNumber
        ? await findOrCreateOrder(tx, { supplier: supplier!, orderNumber, purchasedAt })
        : null
      await tx.purchase.update({
        where: { id: purchaseId },
        data: { orderId, supplier, invoiceUrl: invoiceUrl || null, purchasedAt },
      })
      // FIFO reads the batch's date, so it follows the purchase's.
      await tx.inventoryBatch.updateMany({ where: { purchaseId }, data: { purchasedAt } })

      await syncOrderTotals(tx, orderId)
      if (current.orderId !== orderId) await syncOrderTotals(tx, current.orderId)
      return orderId
    })
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not update the purchase' }
  }

  await checkLowStock(current.productId)
  revalidatePurchases({
    productIds: [current.productId],
    orderIds: [current.orderId, orderId],
    shipmentIds: current.batches.map((b) => b.shipmentId),
  })
  return { ok: true }
}

/**
 * Deletes a purchase line and its batches — for one registered by mistake.
 * Refused once units were sold or sent to Full (see `removePurchase`).
 */
export async function deletePurchase(purchaseId: string): Promise<ActionResult> {
  await requireUser()
  let removed: Awaited<ReturnType<typeof removePurchase>>
  try {
    removed = await prisma.$transaction(async (tx) => {
      const removed = await removePurchase(tx, purchaseId)
      await syncOrderTotals(tx, removed.orderId)
      return removed
    })
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
      return { ok: false, error: 'Purchase not found' }
    }
    return { ok: false, error: err instanceof Error ? err.message : 'Could not delete the purchase' }
  }

  await checkLowStock(removed.productId)
  revalidatePurchases({
    productIds: [removed.productId],
    orderIds: [removed.orderId],
    shipmentIds: removed.shipmentIds,
  })
  return { ok: true }
}

const editOrderSchema = z.object({
  orderId: z.string().min(1),
  orderNumber: z.string().trim().min(1, 'Order number is required'),
  supplier: z.string().trim().min(1, 'Supplier is required'),
  /** `yyyy-MM-dd`. Applied to every line of the order. */
  purchasedAt: z.string().min(1, 'Purchase date is required'),
  /** Order-level tax; a change is re-split across the lines by value. */
  taxUsd: z.coerce.number().min(0, 'Tax cannot be negative'),
  /** Order-level supplier shipping; re-split like the tax. */
  shippingUsd: z.coerce.number().min(0, 'Shipping cannot be negative'),
})

/**
 * Edits a supplier order's header. Number, supplier and date carry onto every
 * line. A different tax or shipping total is re-allocated across the lines by
 * value — exactly as the import does — and each line repriced through
 * `revisePurchase`, so it is refused once any line was sold or sent to Full.
 */
export async function updatePurchaseOrder(
  input: z.input<typeof editOrderSchema>
): Promise<ActionResult> {
  await requireUser()
  const parsed = editOrderSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
  }
  const { orderId, orderNumber, supplier, taxUsd, shippingUsd } = parsed.data
  const purchasedAt = parseDate(parsed.data.purchasedAt)
  if (!purchasedAt || purchasedAt === 'invalid') return { ok: false, error: 'Invalid purchase date' }

  const order = await prisma.purchaseOrder.findUnique({
    where: { id: orderId },
    include: {
      purchases: {
        orderBy: { createdAt: 'asc' },
        include: { batches: { select: { shipmentId: true } } },
      },
    },
  })
  if (!order) return { ok: false, error: 'Order not found' }

  if (orderNumber !== order.orderNumber || supplier !== order.supplier) {
    const clash = await prisma.purchaseOrder.findUnique({
      where: { supplier_orderNumber: { supplier, orderNumber } },
    })
    if (clash && clash.id !== orderId) {
      return { ok: false, error: `${supplier} order ${orderNumber} already exists` }
    }
  }

  const round2 = (n: number) => Math.round(n * 100) / 100
  const extrasChanged =
    round2(taxUsd) !== round2(order.taxUsd) || round2(shippingUsd) !== round2(order.shippingUsd)

  try {
    await prisma.$transaction(async (tx) => {
      if (extrasChanged) {
        const allocated = allocateOrder(
          order.purchases.map((l) => ({ quantity: l.quantity, unitPrice: l.unitPriceUsd })),
          { tax: taxUsd, shipping: shippingUsd }
        )
        for (const [i, line] of order.purchases.entries()) {
          await revisePurchase(tx, {
            purchaseId: line.id,
            quantity: line.quantity,
            unitPriceUsd: line.unitPriceUsd,
            taxUsd: allocated[i].taxUsd,
            shippingUsd: allocated[i].shippingUsd,
          })
        }
      }
      await tx.purchaseOrder.update({
        where: { id: orderId },
        data: { orderNumber, supplier, purchasedAt },
      })
      await tx.purchase.updateMany({ where: { orderId }, data: { supplier, purchasedAt } })
      await tx.inventoryBatch.updateMany({
        where: { purchase: { orderId } },
        data: { purchasedAt },
      })
      await syncOrderTotals(tx, orderId)
    })
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not update the order' }
  }

  revalidatePurchases({
    productIds: order.purchases.map((l) => l.productId),
    orderIds: [orderId],
    shipmentIds: order.purchases.flatMap((l) => l.batches.map((b) => b.shipmentId)),
  })
  return { ok: true }
}

/**
 * Deletes a whole supplier order with every line and batch in it. All or
 * nothing: one line already sold or sent to Full blocks the lot.
 */
export async function deletePurchaseOrder(orderId: string): Promise<ActionResult> {
  await requireUser()
  const order = await prisma.purchaseOrder.findUnique({
    where: { id: orderId },
    select: { purchases: { select: { id: true } } },
  })
  if (!order) return { ok: false, error: 'Order not found' }

  const productIds: string[] = []
  const shipmentIds: string[] = []
  try {
    await prisma.$transaction(async (tx) => {
      for (const line of order.purchases) {
        const removed = await removePurchase(tx, line.id)
        productIds.push(removed.productId)
        shipmentIds.push(...removed.shipmentIds)
      }
      await tx.purchaseOrder.deleteMany({ where: { id: orderId } })
    })
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not delete the order' }
  }

  for (const productId of new Set(productIds)) await checkLowStock(productId)
  revalidatePurchases({ productIds, shipmentIds })
  return { ok: true }
}

export async function updatePurchaseStatus(
  purchaseId: string,
  status: PurchaseStatus
): Promise<ActionResult> {
  await requireUser()
  const purchase = await prisma.purchase.findUnique({ where: { id: purchaseId } })
  if (!purchase) return { ok: false, error: 'Purchase not found' }

  await prisma.$transaction(async (tx) => {
    await tx.purchase.update({ where: { id: purchaseId }, data: { status } })
    await tx.inventoryBatch.updateMany({
      where: { purchaseId },
      data: { status: status as unknown as BatchStatus },
    })
    // On-hand set may have changed → refresh average cost.
    await recomputeAverageCost(tx, purchase.productId)
  })

  revalidatePath('/purchases')
  if (purchase.orderId) revalidatePath(`/purchases/orders/${purchase.orderId}`)
  revalidatePath('/inventory')
  revalidatePath(`/products/${purchase.productId}`)
  return { ok: true }
}

/** Moves every line of an order together — the box travels as one. */
export async function updateOrderStatus(
  orderId: string,
  status: PurchaseStatus
): Promise<ActionResult> {
  await requireUser()
  const lines = await prisma.purchase.findMany({
    where: { orderId },
    select: { id: true, productId: true },
  })
  if (lines.length === 0) return { ok: false, error: 'Order not found' }

  await prisma.$transaction(async (tx) => {
    await tx.purchase.updateMany({ where: { orderId }, data: { status } })
    await tx.inventoryBatch.updateMany({
      where: { purchaseId: { in: lines.map((l) => l.id) } },
      data: { status: status as unknown as BatchStatus },
    })
    for (const productId of new Set(lines.map((l) => l.productId))) {
      await recomputeAverageCost(tx, productId)
    }
  })

  revalidatePath('/purchases')
  revalidatePath(`/purchases/orders/${orderId}`)
  revalidatePath('/inventory')
  for (const productId of new Set(lines.map((l) => l.productId))) {
    revalidatePath(`/products/${productId}`)
  }
  return { ok: true }
}

const relinkSchema = z.object({
  purchaseId: z.string().min(1),
  productId: z.string().min(1, 'Pick a product'),
  /** Archive the product the purchase leaves, if that leaves it with nothing at all. */
  archiveEmptied: z.boolean().default(true),
})

/**
 * Links a purchase to a different product, carrying its batches and stock with
 * it (see `movePurchaseToProduct`). The usual case is an import that created a
 * duplicate product: with `archiveEmptied` that duplicate is archived once no
 * purchase, batch, sale or listing references it any more.
 */
export async function relinkPurchase(input: z.input<typeof relinkSchema>): Promise<ActionResult> {
  await requireUser()
  const parsed = relinkSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
  }
  const { purchaseId, productId, archiveEmptied } = parsed.data

  const target = await prisma.product.findUnique({ where: { id: productId } })
  if (!target) return { ok: false, error: 'Product not found' }

  let fromProductId: string
  let archived = false
  try {
    ;({ fromProductId, archived } = await prisma.$transaction(async (tx) => {
      const moved = await movePurchaseToProduct(tx, { purchaseId, toProductId: productId })
      if (!archiveEmptied) return { ...moved, archived: false }

      const left = await tx.product.findUniqueOrThrow({
        where: { id: moved.fromProductId },
        select: {
          currentStock: true,
          _count: { select: { purchases: true, batches: true, sales: true, listings: true } },
        },
      })
      const { purchases, batches, sales, listings } = left._count
      const empty =
        left.currentStock === 0 && purchases + batches + sales + listings === 0
      if (empty) {
        await tx.product.update({ where: { id: moved.fromProductId }, data: { archived: true } })
      }
      return { ...moved, archived: empty }
    }))
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Could not move the purchase' }
  }

  await checkLowStock(productId)
  if (!archived) await checkLowStock(fromProductId)

  const purchase = await prisma.purchase.findUnique({
    where: { id: purchaseId },
    select: { orderId: true, batches: { select: { shipmentId: true } } },
  })
  revalidatePath('/purchases')
  if (purchase?.orderId) revalidatePath(`/purchases/orders/${purchase.orderId}`)
  for (const b of purchase?.batches ?? []) {
    if (b.shipmentId) revalidatePath(`/shipments/${b.shipmentId}`)
  }
  revalidatePath('/inventory')
  revalidatePath('/products')
  revalidatePath(`/products/${productId}`)
  revalidatePath(`/products/${fromProductId}`)
  return { ok: true }
}

const estimatedArrivalSchema = z.object({
  purchaseId: z.string().min(1),
  /** `yyyy-MM-dd`, or empty to clear the estimate. */
  estimatedArrivalAt: z.string(),
  /** Also move every other not-yet-arrived line of the same supplier order. */
  wholeOrder: z.boolean().default(false),
})

/**
 * Sets (or clears) when a purchase is expected at the courier. A revisable
 * guess, so it only touches the date: status, batches and stock are left to
 * `registerArrival` once the goods actually land.
 */
export async function updateEstimatedArrival(
  input: z.input<typeof estimatedArrivalSchema>
): Promise<ActionResult> {
  await requireUser()
  const parsed = estimatedArrivalSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
  }
  const { purchaseId, wholeOrder } = parsed.data
  const date = parsed.data.estimatedArrivalAt ? new Date(parsed.data.estimatedArrivalAt) : null
  if (date && Number.isNaN(date.getTime())) return { ok: false, error: 'Invalid date' }

  const purchase = await prisma.purchase.findUnique({ where: { id: purchaseId } })
  if (!purchase) return { ok: false, error: 'Purchase not found' }

  await prisma.purchase.updateMany({
    where:
      wholeOrder && purchase.orderId
        ? { orderId: purchase.orderId, arrivedAt: null }
        : { id: purchase.id },
    data: { estimatedArrivalAt: date },
  })

  revalidatePath('/purchases')
  if (purchase.orderId) revalidatePath(`/purchases/orders/${purchase.orderId}`)
  return { ok: true }
}

const arrivalSchema = z.object({
  purchaseId: z.string().min(1),
  arrivedAt: z.string().min(1, 'Arrival date is required'),
  quantity: z.coerce.number().int().positive('Quantity must be positive'),
})

/**
 * Records when a purchase's goods reached the courier in the USA. Arriving with
 * fewer units than the line holds splits it in two — the arrived units keep this
 * row and the date, the rest move to a new purchase (and batch) still waiting —
 * so every row has exactly one arrival date. See `splitPurchase`.
 *
 * Calling it again on an arrived purchase just changes the date.
 */
export async function registerArrival(
  input: z.input<typeof arrivalSchema>
): Promise<ActionResult> {
  await requireUser()
  const parsed = arrivalSchema.safeParse(input)
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid input' }
  }
  const { purchaseId, quantity } = parsed.data
  const arrivedAt = new Date(parsed.data.arrivedAt)
  if (Number.isNaN(arrivedAt.getTime())) return { ok: false, error: 'Invalid arrival date' }

  const purchase = await prisma.purchase.findUnique({
    where: { id: purchaseId },
    include: { batches: true },
  })
  if (!purchase) return { ok: false, error: 'Purchase not found' }
  if (quantity > purchase.quantity) {
    return { ok: false, error: `This purchase only has ${purchase.quantity} units` }
  }

  const splitting = quantity < purchase.quantity
  if (splitting) {
    if (purchase.arrivedAt) {
      return { ok: false, error: 'This purchase already arrived — only its date can change' }
    }
    const blocker = purchaseSplitBlocker(purchase)
    if (blocker) return { ok: false, error: blocker }
  }

  await prisma.$transaction(async (tx) => {
    if (splitting) await splitPurchase(tx, purchase, quantity)

    const inShipment = purchase.batches.some((b) => b.shipmentId)
    const status = statusOnArrival(purchase.status as unknown as BatchStatus, inShipment)
    await tx.purchase.update({
      where: { id: purchase.id },
      data: { arrivedAt, status: status as unknown as PurchaseStatus },
    })
    await tx.inventoryBatch.updateMany({
      where: { purchaseId: purchase.id, shipmentId: null },
      data: { status },
    })
  })

  revalidatePath('/purchases')
  if (purchase.orderId) revalidatePath(`/purchases/orders/${purchase.orderId}`)
  revalidatePath('/inventory')
  revalidatePath('/products')
  revalidatePath(`/products/${purchase.productId}`)
  return { ok: true }
}
