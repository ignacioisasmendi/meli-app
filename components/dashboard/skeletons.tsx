import { useTranslations } from 'next-intl'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'

/*
 * Placeholders shaped like the content they stand in for. They are built from
 * the same Card / Table pieces as the real pages so nothing jumps when the data
 * lands, and they only cover what is actually loading: titles and controls
 * that don't depend on data render for real wherever a page can manage it.
 */

/** Bar widths cycled through so a column of placeholders doesn't look stamped. */
const WIDTHS = ['w-24', 'w-32', 'w-20', 'w-28', 'w-36', 'w-16']

/**
 * Announces "loading" to assistive tech once, around a whole skeleton, and
 * fades it in so a quick swap doesn't strobe.
 */
export function LoadingRegion({
  children,
  className,
}: {
  children: React.ReactNode
  className?: string
}) {
  const t = useTranslations('Common')
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy
      className={cn('animate-in fade-in duration-300', className)}
    >
      <span className="sr-only">{t('loading')}</span>
      {children}
    </div>
  )
}

export function PageHeaderSkeleton({
  actions = 1,
  description = true,
  leading = false,
}: {
  /** How many action buttons sit on the right. */
  actions?: number
  description?: boolean
  /** A thumbnail before the title, as on the product page. */
  leading?: boolean
}) {
  return (
    <div className="mb-6 flex items-start justify-between gap-4">
      <div className="flex items-center gap-3">
        {leading && <Skeleton className="size-12 rounded-md" />}
        <div>
          <Skeleton className="h-8 w-48" />
          {description && <Skeleton className="mt-2 h-4 w-72 max-w-[60vw]" />}
        </div>
      </div>
      {actions > 0 && (
        <div className="flex shrink-0 gap-2">
          {Array.from({ length: actions }, (_, i) => (
            <Skeleton key={i} className="h-9 w-32" />
          ))}
        </div>
      )}
    </div>
  )
}

/** One column of a table placeholder. `num` aligns right, like money and counts. */
export type SkeletonColumn = 'text' | 'wide' | 'num' | 'badge' | 'control' | 'icon' | 'thumb'

function cellFor(kind: SkeletonColumn, row: number, col: number) {
  const width = WIDTHS[(row + col) % WIDTHS.length]
  switch (kind) {
    case 'wide':
      return (
        <div className="space-y-1.5">
          <Skeleton className={cn('h-4', row % 2 ? 'w-52' : 'w-44')} />
          <Skeleton className="h-3 w-20" />
        </div>
      )
    case 'num':
      return <Skeleton className="ml-auto h-4 w-14" />
    case 'badge':
      return <Skeleton className="h-5 w-20 rounded-full" />
    case 'control':
      return <Skeleton className="h-8 w-36" />
    case 'icon':
      return <Skeleton className="ml-auto size-8" />
    case 'thumb':
      return <Skeleton className="size-10 rounded-md" />
    default:
      return <Skeleton className={cn('h-4', width)} />
  }
}

export function TableSkeleton({
  columns,
  rows = 8,
  className,
  title = false,
}: {
  columns: SkeletonColumn[]
  rows?: number
  className?: string
  /** A titled card (title bar above the table), as on the sales returns card. */
  title?: boolean
}) {
  return (
    <Card className={cn('overflow-hidden p-0', className)}>
      {title && (
        <div className="space-y-2 border-b px-6 py-4">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
      )}
      <TableRows columns={columns} rows={rows} />
    </Card>
  )
}

/** The bare table, for cards that bring their own header (detail pages, dialogs). */
export function TableRows({ columns, rows = 8 }: { columns: SkeletonColumn[]; rows?: number }) {
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          {columns.map((kind, i) => (
            <TableHead key={i}>
              <Skeleton className={cn('h-3', kind === 'num' ? 'ml-auto w-12' : 'w-16')} />
            </TableHead>
          ))}
        </TableRow>
      </TableHeader>
      <TableBody>
        {Array.from({ length: rows }, (_, r) => (
          <TableRow key={r} className="hover:bg-transparent">
            {columns.map((kind, c) => (
              <TableCell key={c} className="h-12">
                {cellFor(kind, r, c)}
              </TableCell>
            ))}
          </TableRow>
        ))}
      </TableBody>
    </Table>
  )
}

/** Same frame as `KpiCard`: label, big figure, icon tile. */
export function KpiCardSkeleton({ hint = false }: { hint?: boolean }) {
  return (
    <Card>
      <CardContent className="flex items-start justify-between gap-3 pt-6">
        <div className="min-w-0 flex-1">
          <Skeleton className="h-3 w-20" />
          <Skeleton className="mt-2 h-7 w-28" />
          {hint && <Skeleton className="mt-2 h-3 w-24" />}
        </div>
        <Skeleton className="size-9 shrink-0" />
      </CardContent>
    </Card>
  )
}

/** The label/value tiles at the top of the detail pages. */
export function StatGridSkeleton({ count, className }: { count: number; className?: string }) {
  return (
    <div className={cn('mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3', className)}>
      {Array.from({ length: count }, (_, i) => (
        <Card key={i}>
          <CardContent className="pt-6">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="mt-2 h-6 w-16" />
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

/** A titled card holding a short list, like the dashboard widgets. */
export function ListCardSkeleton({ rows = 5, className }: { rows?: number; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <Skeleton className="h-4 w-32" />
      </CardHeader>
      <CardContent className="space-y-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center justify-between gap-4">
            <Skeleton className={cn('h-4', WIDTHS[i % WIDTHS.length])} />
            <Skeleton className="h-4 w-14" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/** A titled card holding a chart of `height` pixels. */
export function ChartCardSkeleton({ className, height = 240 }: { className?: string; height?: number }) {
  return (
    <Card className={className}>
      <CardHeader>
        <Skeleton className="h-4 w-32" />
      </CardHeader>
      <CardContent>
        <Skeleton className="w-full" style={{ height }} />
      </CardContent>
    </Card>
  )
}

/** A titled card with a block of form fields. */
export function FormCardSkeleton({ fields = 3, className }: { fields?: number; className?: string }) {
  return (
    <Card className={className}>
      <CardHeader>
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </CardHeader>
      <CardContent className="grid gap-4">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="grid gap-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-9 w-full" />
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
