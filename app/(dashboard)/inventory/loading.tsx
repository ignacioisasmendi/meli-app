import { Skeleton } from '@/components/ui/skeleton'
import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton />
      <Skeleton className="h-9 w-72" />
      <TableSkeleton className="mt-4" columns={['wide', 'text', 'num', 'num', 'icon']} rows={10} />
    </LoadingRegion>
  )
}
