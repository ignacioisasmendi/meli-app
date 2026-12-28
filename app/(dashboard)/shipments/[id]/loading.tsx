import {
  LoadingRegion,
  PageHeaderSkeleton,
  StatGridSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton actions={3} />
      <StatGridSkeleton count={5} className="lg:grid-cols-5" />
      <TableSkeleton columns={['wide', 'num', 'num', 'num', 'num', 'num', 'badge']} rows={6} />
    </LoadingRegion>
  )
}
