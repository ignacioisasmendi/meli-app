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
import { formatUsd } from '@/lib/utils'
import { updatePurchase } from '@/actions/purchases'

export interface EditablePurchase {
  id: string
  productName: string
  quantity: number
  unitPriceUsd: number
  taxUsd: number
  shippingUsd: number
  supplier: string | null
  orderNumber: string | null
  invoiceUrl: string | null
  /** `yyyy-MM-dd`. */
  purchasedAt: string
}

/**
 * Edits one purchase line: what was billed (quantity, price, tax, shipping —
 * frozen once units were sold or sent to Full) and its paperwork (supplier,
 * order number, invoice, date). Product, status and arrival keep their own
 * controls on the row.
 */
export function PurchaseEditDialog({
  purchase,
  locked,
}: {
  purchase: EditablePurchase
  /** Quantity and cost can no longer change. */
  locked: boolean
}) {
  const t = useTranslations('PurchaseEdit')
  const tCommon = useTranslations('Common')
  const [open, setOpen] = useState(false)
  const [quantity, setQuantity] = useState(String(purchase.quantity))
  const [unitPrice, setUnitPrice] = useState(String(purchase.unitPriceUsd))
  const [tax, setTax] = useState(String(purchase.taxUsd))
  const [shipping, setShipping] = useState(String(purchase.shippingUsd))
  const [isPending, startTransition] = useTransition()

  function onOpenChange(next: boolean) {
    if (next) {
      setQuantity(String(purchase.quantity))
      setUnitPrice(String(purchase.unitPriceUsd))
      setTax(String(purchase.taxUsd))
      setShipping(String(purchase.shippingUsd))
    }
    setOpen(next)
  }

  const total =
    Number(unitPrice) * Number(quantity) + (Number(tax) || 0) + (Number(shipping) || 0)

  function onSubmit(formData: FormData) {
    startTransition(async () => {
      try {
        const result = await updatePurchase({
          purchaseId: purchase.id,
          quantity: Number(quantity),
          unitPriceUsd: Number(unitPrice),
          taxUsd: Number(tax) || 0,
          shippingUsd: Number(shipping) || 0,
          supplier: String(formData.get('supplier') ?? ''),
          orderNumber: String(formData.get('orderNumber') ?? ''),
          invoiceUrl: String(formData.get('invoiceUrl') ?? ''),
          purchasedAt: String(formData.get('purchasedAt') ?? ''),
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" className="size-7 text-muted-foreground" title={t('trigger')}>
          <Pencil className="size-3.5" />
          <span className="sr-only">{t('trigger')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form action={onSubmit}>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>{purchase.productName}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor={`qty-${purchase.id}`}>{t('quantity')}</Label>
                <Input
                  id={`qty-${purchase.id}`}
                  type="number"
                  min={1}
                  value={quantity}
                  onChange={(e) => setQuantity(e.target.value)}
                  disabled={locked}
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`price-${purchase.id}`}>{t('unitPrice')}</Label>
                <Input
                  id={`price-${purchase.id}`}
                  type="number"
                  step="0.01"
                  min={0}
                  value={unitPrice}
                  onChange={(e) => setUnitPrice(e.target.value)}
                  disabled={locked}
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`tax-${purchase.id}`}>{t('tax')}</Label>
                <Input
                  id={`tax-${purchase.id}`}
                  type="number"
                  step="0.01"
                  min={0}
                  value={tax}
                  onChange={(e) => setTax(e.target.value)}
                  disabled={locked}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`shipping-${purchase.id}`}>{t('shipping')}</Label>
                <Input
                  id={`shipping-${purchase.id}`}
                  type="number"
                  step="0.01"
                  min={0}
                  value={shipping}
                  onChange={(e) => setShipping(e.target.value)}
                  disabled={locked}
                />
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              {locked
                ? t('lockedHint')
                : Number.isFinite(total) && total > 0
                  ? t('lineTotal', { value: formatUsd(total) })
                  : t('lineHint')}
            </p>

            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor={`supplier-${purchase.id}`}>{t('supplier')}</Label>
                <Input
                  id={`supplier-${purchase.id}`}
                  name="supplier"
                  defaultValue={purchase.supplier ?? ''}
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`order-${purchase.id}`}>{t('orderNumber')}</Label>
                <Input
                  id={`order-${purchase.id}`}
                  name="orderNumber"
                  defaultValue={purchase.orderNumber ?? ''}
                  className="font-mono"
                />
              </div>
            </div>
            <p className="-mt-2 text-xs text-muted-foreground">{t('orderHint')}</p>

            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label htmlFor={`date-${purchase.id}`}>{t('purchasedAt')}</Label>
                <Input
                  id={`date-${purchase.id}`}
                  name="purchasedAt"
                  type="date"
                  defaultValue={purchase.purchasedAt}
                  required
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor={`invoice-${purchase.id}`}>{t('invoiceUrl')}</Label>
                <Input
                  id={`invoice-${purchase.id}`}
                  name="invoiceUrl"
                  type="url"
                  placeholder="https://"
                  defaultValue={purchase.invoiceUrl ?? ''}
                />
              </div>
            </div>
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
