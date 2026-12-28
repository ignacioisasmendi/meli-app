'use client'

import { useTranslations } from 'next-intl'
import { useOptimisticValue } from '@/lib/hooks/use-server-action'
import { ShipmentStatus } from '@prisma/client'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { SHIPMENT_STATUS_VALUES } from '@/lib/statuses'
import { updateShipmentStatus } from '@/actions/shipments'

/**
 * Moves a shipment along its journey. Costed shipments are read-only here —
 * they leave that state only by being reopened.
 */
export function ShipmentStatusSelect({
  shipmentId,
  status,
}: {
  shipmentId: string
  status: ShipmentStatus
}) {
  const t = useTranslations('Status')
  const tShipment = useTranslations('Shipments')
  // Shows the picked status at once; falls back to the saved one if the save fails.
  const { value, isPending, commit } = useOptimisticValue<string>(status)

  function onChange(next: string) {
    commit(next, () => updateShipmentStatus(shipmentId, next as ShipmentStatus), tShipment('shipmentUpdated'))
  }

  return (
    <Select
      value={value}
      onValueChange={onChange}
      disabled={isPending || status === ShipmentStatus.COSTED}
    >
      <SelectTrigger className="h-8 w-36" loading={isPending}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {SHIPMENT_STATUS_VALUES.map((option) => (
          <SelectItem key={option} value={option}>
            {t(option)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
