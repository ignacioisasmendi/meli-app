'use client'

import { useTranslations } from 'next-intl'
import { useOptimisticValue } from '@/lib/hooks/use-server-action'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { BATCH_LOCATION_VALUES, type BatchLocation } from '@/lib/statuses'
import { updateBatchStatus } from '@/actions/inventory'

/** Status picker for a batch loaded without a purchase — see `updateBatchStatus`. */
export function BatchStatusSelect({
  batchId,
  status,
}: {
  batchId: string
  status: BatchLocation
}) {
  const t = useTranslations('Status')
  const tCommon = useTranslations('Common')
  // Shows the picked status at once; falls back to the saved one if the save fails.
  const { value, isPending, commit } = useOptimisticValue<string>(status)

  function onChange(next: string) {
    commit(next, () => updateBatchStatus(batchId, next as BatchLocation), tCommon('statusUpdated'))
  }

  return (
    <Select value={value} onValueChange={onChange} disabled={isPending}>
      <SelectTrigger className="h-8 w-36" loading={isPending}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {BATCH_LOCATION_VALUES.map((option) => (
          <SelectItem key={option} value={option}>
            {t(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
