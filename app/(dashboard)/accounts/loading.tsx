import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { LoadingRegion, PageHeaderSkeleton } from '@/components/dashboard/skeletons'

/** One card per connected account: name, three figures, two actions. */
export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton />
      <div className="grid gap-4 md:grid-cols-2">
        {[0, 1].map((i) => (
          <Card key={i}>
            <CardHeader className="flex-row items-center justify-between">
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-5 w-24 rounded-full" />
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex gap-6">
                {[0, 1, 2].map((j) => (
                  <div key={j} className="space-y-2">
                    <Skeleton className="h-3 w-16" />
                    <Skeleton className="h-6 w-12" />
                  </div>
                ))}
              </div>
              <div className="flex gap-2">
                <Skeleton className="h-8 w-32" />
                <Skeleton className="h-8 w-28" />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>
    </LoadingRegion>
  )
}
