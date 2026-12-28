'use client'

import { useState, useTransition } from 'react'
import { Pencil } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { updatePurchaseOrder } from '@/actions/purchases'

/**
 * Edits a supplier order's header. Number, supplier and date apply to every
 * line; a new tax or shipping total is re-split across the lines by value.
 */
export function OrderEditDialog({
  order,
  locked,
}: {
  order: {
    id: string
    orderNumber: string
    supplier: string
    /** `yyyy-MM-dd`. */
    purchasedAt: string
    taxUsd: number
    shippingUsd: number
  }
  /** Some line was sold or sent to Full, so the totals can no longer be re-split. */
  locked: boolean
}) {
  const t = useTranslations('OrderEdit')
  const tCommon = useTranslations('Common')
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      try {
        const result = await updatePurchaseOrder({
          orderId: order.id,
          orderNumber: String(formData.get('orderNumber') ?? ''),
          supplier: String(formData.get('supplier') ?? ''),
          purchasedAt: String(formData.get('purchasedAt') ?? ''),
          // Disabled inputs aren't submitted: fall back to the stored totals.
          taxUsd: Number(formData.get('taxUsd') ?? order.taxUsd) || 0,
          shippingUsd: Number(formData.get('shippingUsd') ?? order.shippingUsd) || 0,
        })
        if (result.ok) {
          toast.success(t('updated'))
          setOpen(false)
        } else {
          toast.error(result.error)
        }
      } catch {
        toast.error(tCommon('somethingWentWrong'))
      }
    })
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Pencil className="size-4" />
          {t('trigger')}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={onSubmit}>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{t('description')}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="orderNumber">{t('orderNumber')}</Label>
                <Input
                  id="orderNumber"
                  name="orderNumber"
                  defaultValue={order.orderNumber}
                  className="font-mono"
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="supplier">{t('supplier')}</Label>
                <Input id="supplier" name="supplier" defaultValue={order.supplier} required />
              </div>
            </div>
            <div className="grid gap-2">
              <Label htmlFor="purchasedAt">{t('purchasedAt')}</Label>
              <Input
                id="purchasedAt"
                name="purchasedAt"
                type="date"
                defaultValue={order.purchasedAt}
                required
              />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor="taxUsd">{t('tax')}</Label>
                <Input
                  id="taxUsd"
                  name="taxUsd"
                  type="number"
                  step="0.01"
                  min={0}
                  defaultValue={order.taxUsd}
                  disabled={locked}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="shippingUsd">{t('shipping')}</Label>
                <Input
                  id="shippingUsd"
                  name="shippingUsd"
                  type="number"
                  step="0.01"
                  min={0}
                  defaultValue={order.shippingUsd}
                  disabled={locked}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {locked ? t('lockedHint') : t('resplitHint')}
            </p>
          </div>

          <DialogFooter>
            <Button type="submit" loading={isPending}>
              {isPending ? tCommon('saving') : tCommon('saveChanges')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
