import {
  FormCardSkeleton,
  LoadingRegion,
  PageHeaderSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton actions={0} />
      <div className="space-y-6">
        <FormCardSkeleton fields={1} className="max-w-xl" />
        <FormCardSkeleton fields={2} className="max-w-xl" />
      </div>
    </LoadingRegion>
  )
}
