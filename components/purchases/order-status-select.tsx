'use client'

import { useTranslations } from 'next-intl'
import { useOptimisticValue } from '@/lib/hooks/use-server-action'
import { PurchaseStatus } from '@prisma/client'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { PURCHASE_STATUS_VALUES } from '@/lib/statuses'
import { updateOrderStatus } from '@/actions/purchases'

/**
 * Status for a whole order. `status` is null when its lines disagree — picking
 * one then puts every line back in step.
 */
export function OrderStatusSelect({
  orderId,
  status,
  lineCount,
}: {
  orderId: string
  status: PurchaseStatus | null
  lineCount: number
}) {
  const t = useTranslations('Status')
  const tOrder = useTranslations('OrderStatusSelect')
  // Shows the picked status at once; falls back if the save fails.
  const { value, isPending, commit } = useOptimisticValue<string | null>(status)

  function onChange(next: string) {
    commit(
      next,
      () => updateOrderStatus(orderId, next as PurchaseStatus),
      tOrder('linesUpdated', { count: lineCount }),
    )
  }

  return (
    <Select value={value ?? undefined} onValueChange={onChange} disabled={isPending}>
      <SelectTrigger className="h-8 w-36" loading={isPending}>
        <SelectValue placeholder={tOrder('mixed')} />
      </SelectTrigger>
      <SelectContent>
        {PURCHASE_STATUS_VALUES.map((option) => (
          <SelectItem key={option} value={option}>
            {t(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
