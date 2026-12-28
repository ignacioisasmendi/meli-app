import 'server-only'
import { prisma } from '@/lib/prisma'
import { BatchStatus, MovementType, Prisma } from '@prisma/client'

/** Batch statuses that represent goods not yet physically available. */
export const IN_TRANSIT_STATUSES: BatchStatus[] = [
  BatchStatus.PURCHASED,
  BatchStatus.IN_USA,
  BatchStatus.IN_TRANSIT,
  BatchStatus.CUSTOMS,
]

/** Batch statuses that represent goods on hand. */
export const ON_HAND_STATUSES: BatchStatus[] = [
  BatchStatus.WAREHOUSE,
  BatchStatus.AVAILABLE,
]

type Tx = Prisma.TransactionClient

/**
 * Where a batch goes once its goods are marked as arrived at the courier in the
 * USA. A batch already travelling in a shipment keeps following the shipment's
 * status. A loose one that was only ordered moves to IN_USA — still on the way,
 * never sellable: goods become received only when a shipment is costed.
 */
export function statusOnArrival(current: BatchStatus, inShipment: boolean): BatchStatus {
  if (inShipment || current !== BatchStatus.PURCHASED) return current
  return BatchStatus.IN_USA
}

export interface StockView {
  currentStock: number
  inTransit: number
  reserved: number
  available: number
  /** On hand at the local depot: `available` that has not gone to Full. */
  received: number
  /** On hand inside a Mercado Libre Full warehouse. */
  full: number
}

/**
 * Computes the inventory view for a product.
 *   currentStock = totalPurchased − totalSold + Σ adjustments (denormalized on Product)
 *   inTransit    = Σ remainingQuantity of in-transit batches
 *   available    = currentStock − inTransit − reserved
 *   full         = the part of `available` sitting in batches sent to Full
 *   received     = available − full
 *
 * `full` is an approximation: FIFO consumes the oldest batch whichever warehouse
 * the sale shipped from, so a sale fulfilled by Full may drain a depot batch.
 * Capping it at `available` keeps the three buckets adding up regardless.
 */
export function stockViewFrom(
  product: { currentStock: number; reservedStock: number },
  inTransit: number,
  inFull = 0
): StockView {
  const available = Math.max(0, product.currentStock - inTransit - product.reservedStock)
  const full = Math.min(Math.max(0, inFull), available)
  return {
    currentStock: product.currentStock,
    inTransit,
    reserved: product.reservedStock,
    available,
    received: available - full,
    full,
  }
}

/** Sum of remaining quantity across a product's in-transit batches. */
export async function getInTransit(productId: string, client: Tx | typeof prisma = prisma) {
  const agg = await client.inventoryBatch.aggregate({
    where: { productId, status: { in: IN_TRANSIT_STATUSES } },
    _sum: { remainingQuantity: true },
  })
  return agg._sum.remainingQuantity ?? 0
}

/** On-hand batches sent to a Full inbound, or placed in Full directly. */
const IN_FULL_WHERE = {
  status: { in: ON_HAND_STATUSES },
  OR: [{ fullShipmentId: { not: null } }, { placedInFull: true }],
} satisfies Prisma.InventoryBatchWhereInput

/** On-hand batches placed in Full by hand, with no Full box behind them. */
export const PLACED_IN_FULL_WHERE = {
  status: { in: ON_HAND_STATUSES },
  fullShipmentId: null,
  placedInFull: true,
} satisfies Prisma.InventoryBatchWhereInput

/** On-hand batches still at the local depot — what a Full box can take. */
export const AT_DEPOT_WHERE = {
  status: { in: ON_HAND_STATUSES },
  fullShipmentId: null,
  placedInFull: false,
} satisfies Prisma.InventoryBatchWhereInput

/** Sum of remaining quantity a product has sitting in Full. */
export async function getInFull(productId: string, client: Tx | typeof prisma = prisma) {
  const agg = await client.inventoryBatch.aggregate({
    where: { productId, ...IN_FULL_WHERE },
    _sum: { remainingQuantity: true },
  })
  return agg._sum.remainingQuantity ?? 0
}

/**
 * In-transit and in-Full units for many products in two queries, for the list
 * pages that would otherwise run two aggregates per row.
 */
export async function getBatchLocations(
  productIds: string[]
): Promise<Map<string, { inTransit: number; inFull: number }>> {
  const [transit, full] = await Promise.all([
    prisma.inventoryBatch.groupBy({
      by: ['productId'],
      where: { productId: { in: productIds }, status: { in: IN_TRANSIT_STATUSES } },
      _sum: { remainingQuantity: true },
    }),
    prisma.inventoryBatch.groupBy({
      by: ['productId'],
      where: { productId: { in: productIds }, ...IN_FULL_WHERE },
      _sum: { remainingQuantity: true },
    }),
  ])
  const out = new Map(productIds.map((id) => [id, { inTransit: 0, inFull: 0 }]))
  for (const row of transit) out.get(row.productId)!.inTransit = row._sum.remainingQuantity ?? 0
  for (const row of full) out.get(row.productId)!.inFull = row._sum.remainingQuantity ?? 0
  return out
}

export async function getStockView(productId: string): Promise<StockView> {
  const [product, inTransit, inFull] = await Promise.all([
    prisma.product.findUniqueOrThrow({
      where: { id: productId },
      select: { currentStock: true, reservedStock: true },
    }),
    getInTransit(productId),
    getInFull(productId),
  ])
  return stockViewFrom(product, inTransit, inFull)
}

/**
 * Recomputes a product's weighted-average unit cost (USD) from on-hand batches.
 * Falls back to keeping the last value when there are no on-hand units.
 */
export async function recomputeAverageCost(tx: Tx, productId: string): Promise<number> {
  const batches = await tx.inventoryBatch.findMany({
    where: { productId, status: { in: ON_HAND_STATUSES }, remainingQuantity: { gt: 0 } },
    select: { remainingQuantity: true, unitCostUsd: true },
  })
  const totalQty = batches.reduce((s, b) => s + b.remainingQuantity, 0)
  if (totalQty === 0) return 0
  const totalCost = batches.reduce((s, b) => s + b.remainingQuantity * b.unitCostUsd, 0)
  const avg = totalCost / totalQty
  await tx.product.update({ where: { id: productId }, data: { averageCostUsd: avg } })
  return avg
}

export async function recordMovement(
  tx: Tx,
  params: {
    productId: string
    type: MovementType
    quantity: number
    referenceType?: string
    referenceId?: string
    note?: string
  }
) {
  return tx.inventoryMovement.create({ data: params })
}

/**
 * Applies a purchase to inventory: bumps purchased + current counters and logs
 * a PURCHASE movement. The batch itself (in-transit) is created by the caller,
 * so `available` is unchanged until the batch lands.
 */
export async function applyPurchase(
  tx: Tx,
  params: { productId: string; quantity: number; referenceId: string }
) {
  await tx.product.update({
    where: { id: params.productId },
    data: {
      totalPurchased: { increment: params.quantity },
      currentStock: { increment: params.quantity },
    },
  })
  await recordMovement(tx, {
    productId: params.productId,
    type: MovementType.PURCHASE,
    quantity: params.quantity,
    referenceType: 'purchase',
    referenceId: params.referenceId,
  })
}

/**
 * One batch's contribution to a sale's cost of goods. A null `batchId` is the
 * average-cost fallback below — units that no batch could account for.
 */
export interface ConsumedLine {
  batchId: string | null
  quantity: number
  unitCostUsd: number
}

/**
 * Consumes `quantity` units FIFO from on-hand batches, returning the USD cost of
 * goods sold. Updates sold/current counters, logs a SALE movement, and
 * recomputes average cost. Falls back to averageCostUsd if batches are short.
 *
 * Also returns the per-batch split it used. Persist it with
 * `recordSaleConsumption` once the Sale row exists — `reverseSale` needs it to
 * put returned units back where they came from.
 */
export async function applySale(
  tx: Tx,
  params: { productId: string; quantity: number; referenceId: string }
): Promise<{ costUsd: number; consumption: ConsumedLine[] }> {
  const { productId, quantity } = params

  const batches = await tx.inventoryBatch.findMany({
    where: { productId, status: { in: ON_HAND_STATUSES }, remainingQuantity: { gt: 0 } },
    orderBy: { purchasedAt: 'asc' },
  })

  const consumption: ConsumedLine[] = []
  let remaining = quantity
  let costUsd = 0
  for (const batch of batches) {
    if (remaining <= 0) break
    const take = Math.min(remaining, batch.remainingQuantity)
    costUsd += take * batch.unitCostUsd
    remaining -= take
    consumption.push({ batchId: batch.id, quantity: take, unitCostUsd: batch.unitCostUsd })
    await tx.inventoryBatch.update({
      where: { id: batch.id },
      data: { remainingQuantity: { decrement: take } },
    })
  }

  // If we couldn't source the whole quantity from batches, value the rest at the
  // product's average cost so profit math still works.
  if (remaining > 0) {
    const product = await tx.product.findUniqueOrThrow({
      where: { id: productId },
      select: { averageCostUsd: true },
    })
    costUsd += remaining * product.averageCostUsd
    consumption.push({
      batchId: null,
      quantity: remaining,
      unitCostUsd: product.averageCostUsd,
    })
  }

  await tx.product.update({
    where: { id: productId },
    data: {
      totalSold: { increment: quantity },
      currentStock: { decrement: quantity },
    },
  })
  await recordMovement(tx, {
    productId,
    type: MovementType.SALE,
    quantity,
    referenceType: 'sale',
    referenceId: params.referenceId,
  })
  await recomputeAverageCost(tx, productId)

  return { costUsd, consumption }
}

/** Persists the batch split `applySale` returned, once the Sale row has an id. */
export async function recordSaleConsumption(
  tx: Tx,
  saleId: string,
  consumption: ConsumedLine[]
) {
  if (consumption.length === 0) return
  await tx.saleBatchConsumption.createMany({
    data: consumption.map((line) => ({
      saleId,
      batchId: line.batchId,
      quantity: line.quantity,
      unitCostUsd: line.unitCostUsd,
    })),
  })
}

/**
 * The inverse of `applySale`: puts `quantity` units of a sale back.
 *
 * Un-consumes in reverse-FIFO order — the batch the sale reached *last* is
 * credited *first* — so a partial reversal leaves batches in exactly the state
 * they'd be in had only the kept units ever sold. Returns the COGS being backed
 * out, valued at the cost the units actually left at (frozen on the consumption
 * row), not today's average.
 *
 * `restock: false` is for goods that came back unsellable. The units still stop
 * counting as sold, but they don't return to any batch — instead the reversal is
 * paired with a negative ADJUSTMENT, which is what keeps
 * `currentStock = totalPurchased − totalSold + Σ adjustments` true.
 */
export async function reverseSale(
  tx: Tx,
  params: {
    productId: string
    saleId: string
    quantity: number
    restock: boolean
    note?: string
  }
): Promise<{ reversedCostUsd: number; restockedQuantity: number }> {
  const { productId, saleId, quantity, restock } = params
  if (quantity <= 0) return { reversedCostUsd: 0, restockedQuantity: 0 }

  // Callers in `returns.ts` clamp to a sale's unreversed units; this catches a
  // caller that doesn't. Reversing more than a product ever sold is always a bug,
  // and letting it through would silently leave `totalSold` negative.
  const counters = await tx.product.findUniqueOrThrow({
    where: { id: productId },
    select: { totalSold: true },
  })
  if (quantity > counters.totalSold) {
    throw new Error(
      `Cannot reverse ${quantity} unit(s) of sale ${saleId}: product has only ${counters.totalSold} sold`
    )
  }

  const lines = await tx.saleBatchConsumption.findMany({
    where: { saleId },
    include: { batch: { select: { purchasedAt: true } } },
  })

  // Reverse-FIFO: average-cost fallback units were consumed after every batch
  // ran dry, so they unwind first; real batches then unwind newest-first.
  const ordered = [...lines].sort((a, b) => {
    if (!a.batch && !b.batch) return 0
    if (!a.batch) return -1
    if (!b.batch) return 1
    return b.batch.purchasedAt.getTime() - a.batch.purchasedAt.getTime()
  })

  let remaining = quantity
  let reversedCostUsd = 0
  for (const line of ordered) {
    if (remaining <= 0) break
    const restorable = line.quantity - line.restoredQuantity
    if (restorable <= 0) continue
    const give = Math.min(remaining, restorable)
    remaining -= give
    reversedCostUsd += give * line.unitCostUsd

    await tx.saleBatchConsumption.update({
      where: { id: line.id },
      data: { restoredQuantity: { increment: give } },
    })
    if (restock && line.batchId) {
      await tx.inventoryBatch.update({
        where: { id: line.batchId },
        data: { remainingQuantity: { increment: give } },
      })
    }
  }

  // Sales recorded before consumption tracking existed (or whose batches were
  // deleted) have nothing to credit — value those at the product's average cost,
  // the same fallback `applySale` uses when batches run short.
  if (remaining > 0) {
    const product = await tx.product.findUniqueOrThrow({
      where: { id: productId },
      select: { averageCostUsd: true },
    })
    reversedCostUsd += remaining * product.averageCostUsd
  }

  await tx.product.update({
    where: { id: productId },
    data: {
      totalSold: { decrement: quantity },
      ...(restock ? { currentStock: { increment: quantity } } : {}),
    },
  })
  await recordMovement(tx, {
    productId,
    type: MovementType.RETURN,
    quantity,
    referenceType: 'sale',
    referenceId: saleId,
    note: params.note,
  })

  if (!restock) {
    // Units are back off the books but never reached the shelf. Without this the
    // stock identity would drift by `quantity`.
    await recordMovement(tx, {
      productId,
      type: MovementType.ADJUSTMENT,
      quantity: -quantity,
      referenceType: 'sale',
      referenceId: saleId,
      note: params.note ? `Return written off: ${params.note}` : 'Return written off',
    })
  }

  await recomputeAverageCost(tx, productId)

  return { reversedCostUsd, restockedQuantity: restock ? quantity : 0 }
}

/** Applies a signed manual stock adjustment and logs an ADJUSTMENT movement. */
export async function applyAdjustment(
  tx: Tx,
  params: { productId: string; delta: number; note?: string }
) {
  await tx.product.update({
    where: { id: params.productId },
    data: { currentStock: { increment: params.delta } },
  })
  await recordMovement(tx, {
    productId: params.productId,
    type: MovementType.ADJUSTMENT,
    quantity: params.delta,
    referenceType: 'adjustment',
    note: params.note,
  })
}

/**
 * Brings units that are already on hand into inventory at a known cost, without
 * a purchase behind them (stock that predates the app, a gift, a found box).
 * Creates a batch so FIFO and profit have a real cost to consume — sellable if
 * it starts on hand, in transit otherwise — and counts it as an adjustment:
 * `totalPurchased` only tracks actual purchases.
 */
export async function applyStockWithCost(
  tx: Tx,
  params: {
    productId: string
    quantity: number
    unitCostUsd: number
    status: BatchStatus
    /** Already in a Full warehouse — only meaningful for an on-hand status. */
    placedInFull?: boolean
    receivedAt: Date
    note?: string
  }
) {
  const batch = await tx.inventoryBatch.create({
    data: {
      productId: params.productId,
      quantity: params.quantity,
      remainingQuantity: params.quantity,
      goodsUnitCostUsd: params.unitCostUsd,
      unitCostUsd: params.unitCostUsd,
      status: params.status,
      placedInFull: params.placedInFull ?? false,
      purchasedAt: params.receivedAt,
    },
  })
  await tx.product.update({
    where: { id: params.productId },
    data: { currentStock: { increment: params.quantity } },
  })
  await recordMovement(tx, {
    productId: params.productId,
    type: MovementType.ADJUSTMENT,
    quantity: params.quantity,
    referenceType: 'batch',
    referenceId: batch.id,
    note: params.note,
  })
  await recomputeAverageCost(tx, params.productId)
  return batch
}

/**
 * Re-points a purchase — and every batch it produced — at another product, for
 * a line that was imported onto the wrong one (typically a duplicate created
 * because the name didn't match). Counters end up exactly as if the
 * import had been mapped right the first time; the movement log keeps the
 * original entry and records the move as a −/+ PURCHASE pair, so the history
 * stays honest and a purchase already split by a partial arrival moves just
 * its own units.
 *
 * Only while none of its units have left their batches: once FIFO consumed one,
 * a sale of the old product is costed from it and moving the batch would leave
 * that sale pointing at another product's stock. Batches in a Full box are
 * refused too — the box was declared to ML against the old product's listing.
 */
export async function movePurchaseToProduct(
  tx: Tx,
  params: { purchaseId: string; toProductId: string }
): Promise<{ fromProductId: string; quantity: number }> {
  const purchase = await tx.purchase.findUniqueOrThrow({
    where: { id: params.purchaseId },
    include: { batches: { include: { _count: { select: { saleConsumptions: true } } } } },
  })
  const fromProductId = purchase.productId
  if (fromProductId === params.toProductId) {
    throw new Error('The purchase is already linked to that product')
  }
  for (const batch of purchase.batches) {
    if (batch.remainingQuantity !== batch.quantity || batch._count.saleConsumptions > 0) {
      throw new Error('Units of this purchase were already sold — it can no longer be moved')
    }
    if (batch.fullShipmentId) {
      throw new Error('Units of this purchase were sent to Full — it can no longer be moved')
    }
  }

  const quantity = purchase.quantity
  await tx.purchase.update({
    where: { id: purchase.id },
    data: { productId: params.toProductId },
  })
  await tx.inventoryBatch.updateMany({
    where: { purchaseId: purchase.id },
    data: { productId: params.toProductId },
  })
  await tx.product.update({
    where: { id: fromProductId },
    data: {
      totalPurchased: { decrement: quantity },
      currentStock: { decrement: quantity },
    },
  })
  await tx.product.update({
    where: { id: params.toProductId },
    data: {
      totalPurchased: { increment: quantity },
      currentStock: { increment: quantity },
    },
  })
  const note = 'Purchase relinked to another product'
  await recordMovement(tx, {
    productId: fromProductId,
    type: MovementType.PURCHASE,
    quantity: -quantity,
    referenceType: 'purchase',
    referenceId: purchase.id,
    note,
  })
  await recordMovement(tx, {
    productId: params.toProductId,
    type: MovementType.PURCHASE,
    quantity,
    referenceType: 'purchase',
    referenceId: purchase.id,
    note,
  })
  await recomputeAverageCost(tx, fromProductId)
  await recomputeAverageCost(tx, params.toProductId)

  return { fromProductId, quantity }
}

const round2 = (n: number) => Math.round(n * 100) / 100

type PurchaseForEdit = Prisma.PurchaseGetPayload<{
  include: { batches: { include: { _count: { select: { saleConsumptions: true } } } } }
}>

function loadPurchaseForEdit(tx: Tx, purchaseId: string): Promise<PurchaseForEdit> {
  return tx.purchase.findUniqueOrThrow({
    where: { id: purchaseId },
    include: { batches: { include: { _count: { select: { saleConsumptions: true } } } } },
  })
}

/**
 * Why a purchase's quantity or cost can no longer change, or null when it can.
 * Same rule as `movePurchaseToProduct`: once FIFO consumed a unit, a sale was
 * costed from it, and once a unit went to Full it was declared to ML.
 */
export function purchaseEditBlocker(
  purchase: PurchaseForEdit,
  action: 'edit' | 'delete' = 'edit'
): string | null {
  const consequence =
    action === 'edit' ? 'its quantity and cost can no longer change' : 'it can no longer be deleted'
  for (const batch of purchase.batches) {
    if (batch.remainingQuantity !== batch.quantity || batch._count.saleConsumptions > 0) {
      return `Units of this purchase were already sold — ${consequence}`
    }
    if (batch.fullShipmentId || batch.placedInFull) {
      return `Units of this purchase were sent to Full — ${consequence}`
    }
  }
  return null
}

/**
 * Corrects what a purchase line was billed — quantity, unit price, and its
 * share of the supplier's tax and shipping — and carries it into the batch and
 * the stock counters, as if it had been entered right the first time.
 *
 * Import freight already folded in by a shipment stays per unit; re-cost the
 * shipment if the change should move how its bill is split. A quantity change
 * is logged as a PURCHASE movement for the difference, so the history keeps the
 * original entry.
 */
export async function revisePurchase(
  tx: Tx,
  params: {
    purchaseId: string
    quantity: number
    unitPriceUsd: number
    taxUsd: number
    shippingUsd: number
  }
): Promise<{ productId: string; changed: boolean }> {
  const purchase = await loadPurchaseForEdit(tx, params.purchaseId)
  const { quantity, unitPriceUsd, taxUsd, shippingUsd } = params
  const quantityChanged = quantity !== purchase.quantity
  const costChanged =
    unitPriceUsd !== purchase.unitPriceUsd ||
    taxUsd !== purchase.taxUsd ||
    shippingUsd !== purchase.shippingUsd
  if (!quantityChanged && !costChanged) return { productId: purchase.productId, changed: false }

  const blocker = purchaseEditBlocker(purchase)
  if (blocker) throw new Error(blocker)
  if (
    quantityChanged &&
    (purchase.batches.length !== 1 || purchase.batches[0].quantity !== purchase.quantity)
  ) {
    throw new Error('This purchase is spread across several batches — its quantity cannot change')
  }

  // Same rounding as the import: the billed total is exact, the unit is derived.
  const billedUsd = round2(unitPriceUsd * quantity + taxUsd + shippingUsd)
  const goodsUnitCostUsd = round2(billedUsd / quantity)

  let landedTotalUsd = 0
  for (const batch of purchase.batches) {
    const unitCostUsd = round2(goodsUnitCostUsd + batch.freightUnitCostUsd)
    const batchQuantity = quantityChanged ? quantity : batch.quantity
    landedTotalUsd += unitCostUsd * batchQuantity
    await tx.inventoryBatch.update({
      where: { id: batch.id },
      data: {
        goodsUnitCostUsd,
        unitCostUsd,
        ...(quantityChanged ? { quantity, remainingQuantity: quantity } : {}),
      },
    })
  }
  const hasFreight = purchase.batches.some((b) => b.freightUnitCostUsd > 0)

  await tx.purchase.update({
    where: { id: purchase.id },
    data: {
      quantity,
      unitPriceUsd,
      taxUsd,
      shippingUsd,
      // Freight-inclusive once a shipment costed it, like `applyShipmentCosting` writes.
      unitCostUsd: hasFreight ? round2(landedTotalUsd / quantity) : goodsUnitCostUsd,
      totalCostUsd: hasFreight ? round2(landedTotalUsd) : billedUsd,
    },
  })

  if (quantityChanged) {
    const delta = quantity - purchase.quantity
    await tx.product.update({
      where: { id: purchase.productId },
      data: {
        totalPurchased: { increment: delta },
        currentStock: { increment: delta },
      },
    })
    await recordMovement(tx, {
      productId: purchase.productId,
      type: MovementType.PURCHASE,
      quantity: delta,
      referenceType: 'purchase',
      referenceId: purchase.id,
      note: 'Purchase quantity corrected',
    })
  }
  await recomputeAverageCost(tx, purchase.productId)

  return { productId: purchase.productId, changed: true }
}

/**
 * Deletes a purchase and the batches it produced, taking its units back out of
 * the counters. Only while nothing has consumed or moved them (see
 * `purchaseEditBlocker`); the movement log keeps the original entry and records
 * the removal as a negative PURCHASE.
 */
export async function removePurchase(
  tx: Tx,
  purchaseId: string
): Promise<{ productId: string; orderId: string | null; shipmentIds: string[] }> {
  const purchase = await loadPurchaseForEdit(tx, purchaseId)
  const blocker = purchaseEditBlocker(purchase, 'delete')
  if (blocker) throw new Error(blocker)

  // What `applyPurchase` counted in, whatever batches it has since been split into.
  const units = purchase.quantity
  await tx.inventoryBatch.deleteMany({ where: { purchaseId: purchase.id } })
  await tx.purchase.delete({ where: { id: purchase.id } })
  await tx.product.update({
    where: { id: purchase.productId },
    data: {
      totalPurchased: { decrement: units },
      currentStock: { decrement: units },
    },
  })
  await recordMovement(tx, {
    productId: purchase.productId,
    type: MovementType.PURCHASE,
    quantity: -units,
    referenceType: 'purchase',
    referenceId: purchase.id,
    note: 'Purchase deleted',
  })
  await recomputeAverageCost(tx, purchase.productId)

  return {
    productId: purchase.productId,
    orderId: purchase.orderId,
    shipmentIds: [...new Set(purchase.batches.flatMap((b) => (b.shipmentId ? [b.shipmentId] : [])))],
  }
}
