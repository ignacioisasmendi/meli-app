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
import { updatePurchaseStatus } from '@/actions/purchases'

export function PurchaseStatusSelect({
  purchaseId,
  status,
}: {
  purchaseId: string
  status: PurchaseStatus
}) {
  const t = useTranslations('Status')
  const tCommon = useTranslations('Common')
  // Shows the picked status at once; falls back to the saved one if the save fails.
  const { value, isPending, commit } = useOptimisticValue<string>(status)

  function onChange(next: string) {
    commit(next, () => updatePurchaseStatus(purchaseId, next as PurchaseStatus), tCommon('statusUpdated'))
  }

  return (
    <Select value={value} onValueChange={onChange} disabled={isPending}>
      <SelectTrigger className="h-8 w-36" loading={isPending}>
        <SelectValue />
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
