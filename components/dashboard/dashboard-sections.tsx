import { cache } from 'react'
import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { AlertTriangle, Boxes, DollarSign, TrendingUp, Truck, Wallet } from 'lucide-react'
import { KpiCard } from '@/components/dashboard/kpi-card'
import { ProfitTrendChart } from '@/components/dashboard/profit-trend-chart'
import {
  ChartCardSkeleton,
  KpiCardSkeleton,
  ListCardSkeleton,
  LoadingRegion,
  PageHeaderSkeleton,
} from '@/components/dashboard/skeletons'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  getDashboardMetrics,
  getIncomingInventory,
  getLowStockProducts,
  getProfitTrend,
  getRecentSales,
  getTopSellers,
} from '@/lib/metrics'
import { formatArs, formatDateTime, formatNumber, formatUsd } from '@/lib/utils'

/*
 * The dashboard, one async component per widget. The page wraps each in its
 * own <Suspense>, so a widget shows the moment its own query is done instead
 * of every widget waiting for the slowest one.
 */

/** The KPI row and "sales by account" read the same aggregate: run it once. */
const metrics = cache(getDashboardMetrics)

export const KPI_GRID = 'grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6'
export const MIDDLE_GRID = 'mt-6 grid gap-6 lg:grid-cols-3'
export const BOTTOM_GRID = 'mt-6 grid gap-6 lg:grid-cols-2 xl:grid-cols-4'

export async function KpiRow() {
  const [t, m] = await Promise.all([getTranslations('Dashboard'), metrics()])
  return (
    <div className={KPI_GRID}>
      <KpiCard label={t('revenueToday')} value={formatArs(m.revenueTodayArs)} icon={DollarSign} />
      <KpiCard label={t('revenueMonth')} value={formatArs(m.revenueMonthArs)} icon={DollarSign} />
      <KpiCard label={t('profitToday')} value={formatUsd(m.profitTodayUsd)} icon={TrendingUp} />
      <KpiCard label={t('profitMonth')} value={formatUsd(m.profitMonthUsd)} icon={TrendingUp} />
      <KpiCard label={t('inventoryValue')} value={formatUsd(m.inventoryValueUsd)} icon={Wallet} />
      <KpiCard
        label={t('lowOnStock')}
        value={m.lowStockCount}
        icon={AlertTriangle}
        hint={t('unitsInTransit', { count: m.inTransitUnits })}
      />
    </div>
  )
}

export function KpiRowSkeleton() {
  return (
    <div className={KPI_GRID}>
      {Array.from({ length: 6 }, (_, i) => (
        <KpiCardSkeleton key={i} hint={i === 5} />
      ))}
    </div>
  )
}

export async function ProfitTrendCard() {
  const [t, trend] = await Promise.all([getTranslations('Dashboard'), getProfitTrend(14)])
  return (
    <Card className="lg:col-span-2">
      <CardHeader>
        <CardTitle>{t('profitTrend')}</CardTitle>
      </CardHeader>
      <CardContent>
        <ProfitTrendChart data={trend} />
      </CardContent>
    </Card>
  )
}

export async function SalesByAccountCard() {
  const [t, m] = await Promise.all([getTranslations('Dashboard'), metrics()])
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Boxes className="size-4" /> {t('salesByAccount')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {m.salesByAccount.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('noSalesThisMonth')}</p>
        )}
        {m.salesByAccount.map((a) => (
          <div key={a.nickname} className="flex items-center justify-between text-sm">
            <span className="font-medium">{a.nickname}</span>
            <span className="text-muted-foreground">
              {a.count} · {formatArs(a.revenueArs)}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export async function RecentSalesCard() {
  const [t, recentSales] = await Promise.all([getTranslations('Dashboard'), getRecentSales()])
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('recentSales')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {recentSales.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('noSalesYet')}</p>
        )}
        {recentSales.map((s) => (
          <div key={s.id} className="text-sm">
            <div className="flex justify-between gap-2">
              <span className="truncate font-medium">{s.product.name}</span>
              <span className="shrink-0 text-emerald-600 dark:text-emerald-400">
                {formatUsd(s.profitUsd)}
              </span>
            </div>
            <p className="text-xs text-muted-foreground">
              {s.account.nickname} · {formatDateTime(s.soldAt)}
            </p>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export async function LowStockCard() {
  const [t, lowStock] = await Promise.all([getTranslations('Dashboard'), getLowStockProducts()])
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <AlertTriangle className="size-4" /> {t('lowStockAlerts')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {lowStock.length === 0 && <p className="text-sm text-muted-foreground">{t('allGood')}</p>}
        {lowStock.map((p) => (
          <div key={p.id} className="flex items-center justify-between text-sm">
            <Link href={`/products/${p.id}`} className="truncate font-medium hover:underline">
              {p.name}
            </Link>
            <Badge variant="destructive">
              {p.available}/{p.minStock}
            </Badge>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export async function IncomingCard() {
  const [t, incoming] = await Promise.all([getTranslations('Dashboard'), getIncomingInventory()])
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Truck className="size-4" /> {t('incomingInventory')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {incoming.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('nothingInTransit')}</p>
        )}
        {incoming.map((b) => (
          <div key={b.id} className="flex items-center justify-between text-sm">
            <span className="truncate font-medium">{b.product.name}</span>
            <span className="text-muted-foreground">
              {t('unitsCount', { count: b.remainingQuantity })}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export async function TopSellersCard() {
  const [t, topSellers] = await Promise.all([getTranslations('Dashboard'), getTopSellers()])
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <TrendingUp className="size-4" /> {t('topSellers')}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {topSellers.length === 0 && (
          <p className="text-sm text-muted-foreground">{t('noSalesYet')}</p>
        )}
        {topSellers.map((seller) => (
          <div key={seller.name} className="flex items-center justify-between text-sm">
            <span className="truncate font-medium">{seller.name}</span>
            <span className="text-muted-foreground">
              {t('unitsSold', { count: formatNumber(seller.units) })}
            </span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/** The whole dashboard as placeholders — the route's loading state. */
export function DashboardSkeleton() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton actions={0} />
      <KpiRowSkeleton />
      <div className={MIDDLE_GRID}>
        <ChartCardSkeleton className="lg:col-span-2" />
        <ListCardSkeleton rows={3} />
      </div>
      <div className={BOTTOM_GRID}>
        {[0, 1, 2, 3].map((i) => (
          <ListCardSkeleton key={i} />
        ))}
      </div>
    </LoadingRegion>
  )
}
