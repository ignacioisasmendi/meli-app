'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { PackagePlus } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { addPurchasesToShipment } from '@/actions/shipments'
import { BatchPicker, useBatchSelection } from '@/components/shipments/batch-picker'

/** Puts already-registered purchases into this box, whole or in part. */
export function AssignBatchesDialog({ shipmentId }: { shipmentId: string }) {
  const t = useTranslations('AssignBatches')
  const tCommon = useTranslations('Common')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()
  const picker = useBatchSelection()
  const { lines, linesValid, units } = picker

  function onOpenChange(next: boolean) {
    setOpen(next)
    if (next) picker.load(() => setOpen(false))
  }

  function onAssign() {
    startTransition(async () => {
      try {
        const res = await addPurchasesToShipment({ shipmentId, lines })
        if (res.ok) {
          toast.success(t('addedPurchases', { count: lines.length }))
          setOpen(false)
          router.refresh()
        } else {
          toast.error(res.error)
        }
      } catch {
        toast.error(tCommon('somethingWentWrong'))
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <PackagePlus className="size-4" />
          {t('addPurchases')}
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{t('addPurchasesToShipment')}</DialogTitle>
          <DialogDescription>{t('unassignedExplainer')}</DialogDescription>
        </DialogHeader>

        <BatchPicker {...picker} />

        <DialogFooter>
          <Button onClick={onAssign} loading={pending} disabled={lines.length === 0 || !linesValid}>
            {pending ? t('addingEllipsis') : t('addUnits', { count: units })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
