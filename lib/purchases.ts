/**
 * Read side of purchases, grouped the way they were actually paid: one supplier
 * order holding the per-product lines it was split into, and every line split
 * again into the price of the goods, the tax, and the shipping that add up to it.
 *
 * Those three are read straight off the record, never re-derived from
 * `unitCostUsd`/`totalCostUsd` — `costShipment` rewrites those two with import
 * freight folded in, so the gap between them and the goods price stops being
 * "tax" the moment a shipment lands.
 */

import { Prisma, PurchaseStatus } from '@prisma/client'
import { prisma } from '@/lib/prisma'

const round2 = (n: number) => Math.round(n * 100) / 100

export const purchaseOrderWithLines = {
  purchases: {
    include: {
      product: { select: { id: true, name: true, sku: true, imageUrl: true } },
      batches: {
        select: {
          id: true,
          quantity: true,
          freightUnitCostUsd: true,
          unitCostUsd: true,
          freightIsEstimate: true,
          remainingQuantity: true,
          fullShipmentId: true,
          placedInFull: true,
          shipment: { select: { id: true, code: true } },
        },
      },
    },
    orderBy: { totalCostUsd: 'desc' },
  },
} satisfies Prisma.PurchaseOrderInclude

export type PurchaseOrderWithLines = Prisma.PurchaseOrderGetPayload<{
  include: typeof purchaseOrderWithLines
}>

export type PurchaseOrderLine = PurchaseOrderWithLines['purchases'][number]

/**
 * One unit at the supplier's price with its share of the tax folded in — the
 * "unit price" as it was actually paid, before the supplier's shipping.
 */
export function unitPriceWithTaxUsd(line: {
  unitPriceUsd: number
  taxUsd: number
  quantity: number
}): number {
  return round2(line.unitPriceUsd + line.taxUsd / Math.max(1, line.quantity))
}

export interface LineCosts {
  /** Goods at the supplier's list price, before anything is added. */
  goodsUsd: number
  /** One unit, price + its share of tax. */
  unitPriceWithTaxUsd: number
  taxUsd: number
  shippingUsd: number
  /** goods + tax + shipping — what the supplier billed for this line. */
  totalUsd: number
  /** One unit with tax & shipping in it. */
  unitCostUsd: number
  /** USA → Argentina freight folded in by shipment costing, 0 until then. */
  freightUsd: number
  freightPerUnitUsd: number
  /** True while that freight is a shipment estimate, not the courier's bill. */
  freightIsEstimate: boolean
  /** totalUsd + freightUsd — the goods standing in Argentina. */
  landedUsd: number
  landedUnitUsd: number
}

/**
 * What one line cost, broken into its parts. Freight comes off the line's
 * batches — normally one, but a line split across boxes is summed so the row
 * still reads per line.
 */
export function lineCosts(line: {
  unitPriceUsd: number
  taxUsd: number
  shippingUsd: number
  quantity: number
  batches: { quantity: number; freightUnitCostUsd: number; freightIsEstimate: boolean }[]
}): LineCosts {
  const goodsUsd = round2(line.unitPriceUsd * line.quantity)
  const totalUsd = round2(goodsUsd + line.taxUsd + line.shippingUsd)
  const freightUsd = round2(
    line.batches.reduce((sum, b) => sum + b.freightUnitCostUsd * b.quantity, 0)
  )
  const units = Math.max(1, line.quantity)

  return {
    goodsUsd,
    unitPriceWithTaxUsd: unitPriceWithTaxUsd(line),
    taxUsd: line.taxUsd,
    shippingUsd: line.shippingUsd,
    totalUsd,
    unitCostUsd: round2(totalUsd / units),
    freightUsd,
    freightPerUnitUsd: round2(freightUsd / units),
    freightIsEstimate: line.batches.some((b) => b.freightUnitCostUsd > 0 && b.freightIsEstimate),
    landedUsd: round2(totalUsd + freightUsd),
    landedUnitUsd: round2((totalUsd + freightUsd) / units),
  }
}

export interface OrderSummary {
  lineCount: number
  units: number
  goodsUsd: number
  taxUsd: number
  shippingUsd: number
  /** goods + tax + shipping — the supplier's invoice total. */
  totalUsd: number
  freightUsd: number
  freightIsEstimate: boolean
  /** totalUsd + freightUsd. */
  landedUsd: number
  /** A single status when every line agrees, else null ("Mixed"). */
  status: PurchaseStatus | null
  shipments: { id: string; code: string }[]
}

/** Rolls a set of order lines up into the figures both purchase views show. */
export function summarizeOrder(lines: PurchaseOrderLine[]): OrderSummary {
  const shipments = new Map<string, { id: string; code: string }>()
  const totals = { units: 0, goodsUsd: 0, taxUsd: 0, shippingUsd: 0, totalUsd: 0, freightUsd: 0 }
  let freightIsEstimate = false

  for (const line of lines) {
    const costs = lineCosts(line)
    totals.units += line.quantity
    totals.goodsUsd += costs.goodsUsd
    totals.taxUsd += costs.taxUsd
    totals.shippingUsd += costs.shippingUsd
    totals.totalUsd += costs.totalUsd
    totals.freightUsd += costs.freightUsd
    if (costs.freightIsEstimate) freightIsEstimate = true
    for (const batch of line.batches) {
      if (batch.shipment) shipments.set(batch.shipment.id, batch.shipment)
    }
  }

  const statuses = new Set(lines.map((l) => l.status))

  return {
    lineCount: lines.length,
    units: totals.units,
    goodsUsd: round2(totals.goodsUsd),
    taxUsd: round2(totals.taxUsd),
    shippingUsd: round2(totals.shippingUsd),
    totalUsd: round2(totals.totalUsd),
    freightUsd: round2(totals.freightUsd),
    freightIsEstimate,
    landedUsd: round2(totals.totalUsd + totals.freightUsd),
    status: statuses.size === 1 ? [...statuses][0] : null,
    shipments: [...shipments.values()],
  }
}

/**
 * True once a line's quantity and cost are frozen: some unit was sold (FIFO
 * costed a sale from it) or went to Full. Mirrors `purchaseEditBlocker` in
 * `lib/inventory/stock.ts`, which is what actually enforces it — this is only so
 * the UI can say so up front.
 */
export function purchaseLocked(line: {
  batches: {
    quantity: number
    remainingQuantity: number
    fullShipmentId: string | null
    placedInFull: boolean
  }[]
}): boolean {
  return line.batches.some(
    (b) => b.remainingQuantity !== b.quantity || !!b.fullShipmentId || b.placedInFull
  )
}

/** `yyyy-MM-dd` for a date input. */
export function dateInputValue(date: Date | null | undefined): string {
  return date ? date.toISOString().slice(0, 10) : ''
}

/** What the edit dialog needs from a purchase line, as plain props. */
export function editablePurchase(line: {
  id: string
  quantity: number
  unitPriceUsd: number
  taxUsd: number
  shippingUsd: number
  supplier: string | null
  invoiceUrl: string | null
  purchasedAt: Date
  product: { name: string }
  order?: { orderNumber: string; supplier: string } | null
}) {
  return {
    id: line.id,
    productName: line.product.name,
    quantity: line.quantity,
    unitPriceUsd: line.unitPriceUsd,
    taxUsd: line.taxUsd,
    shippingUsd: line.shippingUsd,
    supplier: line.order?.supplier ?? line.supplier,
    orderNumber: line.order?.orderNumber ?? null,
    invoiceUrl: line.invoiceUrl,
    purchasedAt: dateInputValue(line.purchasedAt),
  }
}

export function getPurchaseOrder(id: string) {
  return prisma.purchaseOrder.findUnique({ where: { id }, include: purchaseOrderWithLines })
}

/**
 * Every purchase line, newest first, whether or not it belongs to an order. A
 * line that arrived in parts was split on arrival, so each row here carries
 * exactly one arrival date.
 */
export function listPurchaseLines(take = 300) {
  return prisma.purchase.findMany({
    include: {
      product: { select: { id: true, name: true, sku: true, imageUrl: true } },
      order: { select: { id: true, orderNumber: true, supplier: true } },
      batches: {
        select: {
          quantity: true,
          freightUnitCostUsd: true,
          freightIsEstimate: true,
          remainingQuantity: true,
          fullShipmentId: true,
          placedInFull: true,
          shipment: { select: { id: true, code: true } },
        },
      },
    },
    orderBy: [{ purchasedAt: 'desc' }, { createdAt: 'asc' }],
    take,
  })
}

export type PurchaseLineRow = Awaited<ReturnType<typeof listPurchaseLines>>[number]
