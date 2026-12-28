import { Skeleton } from '@/components/ui/skeleton'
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
      <Skeleton className="mb-2 h-4 w-32" />
      <TableSkeleton columns={['wide', 'text', 'text', 'num', 'icon']} rows={5} />
    </LoadingRegion>
  )
}
