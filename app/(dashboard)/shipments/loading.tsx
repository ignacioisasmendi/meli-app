import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton />
      <TableSkeleton columns={['text', 'text', 'num', 'num', 'num', 'text', 'control']} rows={8} />
    </LoadingRegion>
  )
}
