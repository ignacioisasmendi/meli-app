import {
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton actions={0} />
      <TableSkeleton
        columns={['text', 'text', 'wide', 'text', 'badge', 'num', 'num', 'num', 'num', 'icon']}
        rows={12}
      />
    </LoadingRegion>
  )
}
