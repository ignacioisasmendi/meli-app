import { Skeleton } from '@/components/ui/skeleton'
import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton actions={0} />
      <Skeleton className="h-9 w-96 max-w-full" />
      <div className="mt-4 space-y-3">
        <div className="flex justify-end">
          <Skeleton className="h-8 w-28" />
        </div>
        <TableSkeleton columns={['text', 'wide', 'num', 'num', 'num', 'num']} rows={10} />
      </div>
    </LoadingRegion>
  )
}
