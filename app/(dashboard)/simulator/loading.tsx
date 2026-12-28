import {
  FormCardSkeleton,
  LoadingRegion,
  PageHeaderSkeleton,
  TableSkeleton,
} from '@/components/dashboard/skeletons'

export default function Loading() {
  return (
    <LoadingRegion>
      <PageHeaderSkeleton actions={0} />
      <div className="space-y-6">
        <FormCardSkeleton fields={3} />
        <TableSkeleton
          title
          columns={['text', 'text', 'wide', 'num', 'num', 'text', 'badge', 'badge', 'icon']}
          rows={5}
        />
      </div>
    </LoadingRegion>
  )
}
