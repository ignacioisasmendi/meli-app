import { useTranslations } from 'next-intl'
import { Badge } from '@/components/ui/badge'
import { cn } from '@/lib/utils'

/** Visual style per purchase/batch/sale status. */
const STATUS_STYLES: Record<string, string> = {
  PURCHASED: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  IN_USA: 'bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300',
  IN_TRANSIT: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  CUSTOMS: 'bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300',
  WAREHOUSE: 'bg-cyan-100 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-300',
  AVAILABLE: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  // A batch on hand inside a Full warehouse.
  FULL: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-950 dark:text-yellow-300',
  // Sale statuses.
  CONFIRMED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  CANCELLED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  RETURN_PENDING: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  RETURNED: 'bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300',
  REFUNDED: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
  // Full shipment statuses.
  SENT: 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300',
  RECEIVED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  // Webhook event statuses (RECEIVED shared above).
  PROCESSED: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300',
  SKIPPED: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  FAILED: 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300',
}

export function StatusBadge({ status }: { status: string }) {
  const t = useTranslations('Status')
  return (
    <Badge
      variant="secondary"
      className={cn('border-transparent font-medium', STATUS_STYLES[status])}
    >
      {t.has(status) ? t(status) : status}
    </Badge>
  )
}
