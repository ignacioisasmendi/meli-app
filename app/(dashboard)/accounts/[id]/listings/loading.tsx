import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton actions={0} />
      <TableSkeleton columns={['wide', 'text', 'control']} rows={10} />
    </LoadingRegion>
  )
}
