import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'
import { Skeleton } from '@/components/ui/skeleton'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton />
      <div className="mb-4 flex items-center gap-3">
        <Skeleton className="h-9 w-full max-w-xs" />
        <Skeleton className="ml-auto h-9 w-36" />
      </div>
      <TableSkeleton
        columns={['thumb', 'text', 'wide', 'text', 'num', 'num', 'num', 'num', 'num', 'num', 'icon']}
        rows={10}
      />
    </LoadingRegion>
  )
}
