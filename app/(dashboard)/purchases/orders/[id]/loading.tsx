import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton actions={2} />
      <Card className="mb-6">
        <CardContent className="flex flex-wrap gap-x-6 gap-y-4">
          {Array.from({ length: 5 }, (_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-5 w-24" />
            </div>
          ))}
        </CardContent>
      </Card>
      <TableSkeleton
        columns={['wide', 'text', 'num', 'num', 'num', 'num', 'num', 'text', 'control']}
        rows={5}
      />
    </LoadingRegion>
  )
}
