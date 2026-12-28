import {
  FormCardSkeleton,
  LoadingRegion,
  PageHeaderSkeleton,
} from '@/components/dashboard/skeletons'

/** Covers both the single-order and the bulk import screens: a header and a form. */
export default function Loading() {
  return (
    <LoadingRegion className="space-y-6">
      <PageHeaderSkeleton actions={0} />
      <FormCardSkeleton fields={4} />
    </LoadingRegion>
  )
}
