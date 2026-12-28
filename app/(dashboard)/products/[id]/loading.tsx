import { Card, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  LoadingRegion,
  PageHeaderSkeleton,
  StatGridSkeleton,
  TableRows,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton leading />
      <StatGridSkeleton count={8} className="lg:grid-cols-4" />
      <div className="grid gap-6 lg:grid-cols-2">
        {[['text', 'text', 'num', 'text', 'control'] as const, ['text', 'badge', 'num'] as const].map(
          (columns, i) => (
            <Card key={i}>
              <CardHeader>
                <Skeleton className="h-4 w-36" />
              </CardHeader>
              <div className="px-0">
                <TableRows columns={[...columns]} rows={6} />
              </div>
            </Card>
          ),
        )}
      </div>
    </LoadingRegion>
  )
}
