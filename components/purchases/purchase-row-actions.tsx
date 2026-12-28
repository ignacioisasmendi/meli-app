'use client'

import { Trash2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { ConfirmActionButton } from '@/components/dashboard/confirm-action-button'
import {
  PurchaseEditDialog,
  type EditablePurchase,
} from '@/components/purchases/purchase-edit-dialog'
import { Button } from '@/components/ui/button'
import { deletePurchase } from '@/actions/purchases'

/** Edit + delete for one purchase line, on the purchases list and the order page. */
export function PurchaseRowActions({
  purchase,
  locked,
}: {
  purchase: EditablePurchase
  /** Units were sold or sent to Full: quantity/cost are frozen and it can't be deleted. */
  locked: boolean
}) {
  const t = useTranslations('PurchaseEdit')
  return (
    <div className="flex items-center justify-end">
      <PurchaseEditDialog purchase={purchase} locked={locked} />
      <ConfirmActionButton
        title={t('deleteTitle')}
        description={
          locked
            ? t('deleteLocked')
            : t('deleteDescription', { name: purchase.productName, count: purchase.quantity })
        }
        confirmLabel={t('delete')}
        successMessage={t('deleted')}
        action={() => deletePurchase(purchase.id)}
        trigger={
          <Button
            variant="ghost"
            size="icon"
            className="size-7 text-muted-foreground hover:text-destructive"
            title={t('delete')}
          >
            <Trash2 className="size-3.5" />
            <span className="sr-only">{t('delete')}</span>
          </Button>
        }
      />
    </div>
  )
}
