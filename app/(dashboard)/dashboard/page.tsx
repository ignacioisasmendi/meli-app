import { Suspense } from 'react'
import { getTranslations } from 'next-intl/server'
import { PageHeader } from '@/components/dashboard/page-header'
import { ChartCardSkeleton, ListCardSkeleton } from '@/components/dashboard/skeletons'
import {
  BOTTOM_GRID,
  IncomingCard,
  KpiRow,
  KpiRowSkeleton,
  LowStockCard,
  MIDDLE_GRID,
  ProfitTrendCard,
  RecentSalesCard,
  SalesByAccountCard,
  TopSellersCard,
} from '@/components/dashboard/dashboard-sections'

export const dynamic = 'force-dynamic'

/**
 * The header renders at once; every widget streams in on its own as its query
 * finishes, behind a placeholder of the same size.
 */
export default async function DashboardPage() {
  const t = await getTranslations('Dashboard')

  return (
    <div>
      <PageHeader title={t('title')} description={t('description')} />

      <Suspense fallback={<KpiRowSkeleton />}>
        <KpiRow />
      </Suspense>

      <div className={MIDDLE_GRID}>
        <Suspense fallback={<ChartCardSkeleton className="lg:col-span-2" />}>
          <ProfitTrendCard />
        </Suspense>
        <Suspense fallback={<ListCardSkeleton rows={3} />}>
          <SalesByAccountCard />
        </Suspense>
      </div>

      <div className={BOTTOM_GRID}>
        <Suspense fallback={<ListCardSkeleton />}>
          <RecentSalesCard />
        </Suspense>
        <Suspense fallback={<ListCardSkeleton />}>
          <LowStockCard />
        </Suspense>
        <Suspense fallback={<ListCardSkeleton />}>
          <IncomingCard />
        </Suspense>
        <Suspense fallback={<ListCardSkeleton />}>
          <TopSellersCard />
        </Suspense>
      </div>
    </div>
  )
}
