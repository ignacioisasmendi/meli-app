import 'server-only'
import { prisma } from '@/lib/prisma'
import { getBatchLocations, stockViewFrom } from '@/lib/inventory/stock'
import { netProfitUsd, netRevenueArs } from '@/lib/inventory/returns'
import { getUsdArsRate } from '@/lib/settings'

export interface InventoryReportRow {
  sku: string
  name: string
  available: number
  inTransit: number
  reserved: number
  valueUsd: number
}

export async function getInventoryReport(): Promise<InventoryReportRow[]> {
  const products = await prisma.product.findMany({
    where: { archived: false },
    orderBy: { name: 'asc' },
  })
  // Two grouped queries for the whole catalog rather than one per product.
  const locations = await getBatchLocations(products.map((p) => p.id))
  return products.map((p) => {
    const view = stockViewFrom(p, locations.get(p.id)!.inTransit)
    return {
      sku: p.sku,
      name: p.name,
      available: view.available,
      inTransit: view.inTransit,
      reserved: view.reserved,
      valueUsd: view.available * p.averageCostUsd,
    }
  })
}

export interface SalesReportRow {
  date: Date
  product: string
  account: string
  quantity: number
  revenueArs: number
  profitUsd: number
  status: string
  returnedQuantity: number
  refundedArs: number
}

export async function getSalesReport(range?: {
  from?: Date
  to?: Date
}): Promise<SalesReportRow[]> {
  const sales = await prisma.sale.findMany({
    where: {
      ...(range?.from || range?.to
        ? { soldAt: { ...(range.from ? { gte: range.from } : {}), ...(range.to ? { lte: range.to } : {}) } }
        : {}),
    },
    include: {
      product: { select: { name: true } },
      account: { select: { nickname: true } },
    },
    orderBy: { soldAt: 'desc' },
  })
  // Revenue and profit are reported NET of refunds, with the gross reversal
  // alongside them so a cancelled order is visible rather than just absent.
  return sales.map((s) => ({
    date: s.soldAt,
    product: s.product.name,
    account: s.account.nickname,
    quantity: s.quantity - s.returnedQuantity,
    revenueArs: netRevenueArs(s),
    profitUsd: netProfitUsd(s),
    status: s.status,
    returnedQuantity: s.returnedQuantity,
    refundedArs: s.refundedArs,
  }))
}

export interface PurchaseReportRow {
  date: Date
  product: string
  quantity: number
  totalCostUsd: number
  status: string
}

export async function getPurchaseReport(): Promise<PurchaseReportRow[]> {
  const purchases = await prisma.purchase.findMany({
    include: { product: { select: { name: true } } },
    orderBy: { purchasedAt: 'desc' },
  })
  return purchases.map((p) => ({
    date: p.purchasedAt,
    product: p.product.name,
    quantity: p.quantity,
    totalCostUsd: p.totalCostUsd,
    status: p.status,
  }))
}

export interface ProfitabilityReportRow {
  product: string
  units: number
  revenueUsd: number
  costUsd: number
  profitUsd: number
  marginPct: number
}

export async function getProfitabilityReport(): Promise<ProfitabilityReportRow[]> {
  const rate = await getUsdArsRate()
  const grouped = await prisma.sale.groupBy({
    by: ['productId'],
    _sum: {
      netReceivedArs: true,
      profitUsd: true,
      quantity: true,
      refundedArs: true,
      reversedProfitUsd: true,
      returnedQuantity: true,
    },
  })
  const products = await prisma.product.findMany({
    where: { id: { in: grouped.map((g) => g.productId) } },
    select: { id: true, name: true },
  })
  const nameById = new Map(products.map((p) => [p.id, p.name]))

  return grouped
    .map((g) => {
      // Refunds come off the payout; fees, shipping and taxes are not added back
      // because ML does not reliably return them on a cancellation.
      const netArs = (g._sum.netReceivedArs ?? 0) - (g._sum.refundedArs ?? 0)
      const revenueUsd = netArs / rate
      const profitUsd = (g._sum.profitUsd ?? 0) - (g._sum.reversedProfitUsd ?? 0)
      const costUsd = revenueUsd - profitUsd
      const marginPct = revenueUsd > 0 ? (profitUsd / revenueUsd) * 100 : 0
      return {
        product: nameById.get(g.productId) ?? g.productId,
        units: (g._sum.quantity ?? 0) - (g._sum.returnedQuantity ?? 0),
        revenueUsd,
        costUsd,
        profitUsd,
        marginPct,
      }
    })
    .sort((a, b) => b.profitUsd - a.profitUsd)
}
