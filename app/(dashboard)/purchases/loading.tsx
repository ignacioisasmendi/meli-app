import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton actions={2} />
      <TableSkeleton columns={['text', 'text', 'text', 'wide', 'num', 'num', 'control']} rows={10} />
    </LoadingRegion>
  )
}
