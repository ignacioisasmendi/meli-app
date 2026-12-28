'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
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
import type { ActionResult } from '@/actions/products'

/**
 * A trigger that asks before running a server action — for deletes and other
 * one-way changes. Toasts the action's error; on success toasts `successMessage`
 * and, given `redirectTo`, leaves the page (the record it showed may be gone).
 */
export function ConfirmActionButton({
  trigger,
  title,
  description,
  confirmLabel,
  successMessage,
  action,
  redirectTo,
  destructive = true,
}: {
  trigger: React.ReactNode
  title: string
  description: React.ReactNode
  confirmLabel: string
  successMessage: string
  action: () => Promise<ActionResult>
  redirectTo?: string
  destructive?: boolean
}) {
  const tCommon = useTranslations('Common')
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [isPending, startTransition] = useTransition()

  function onConfirm() {
    startTransition(async () => {
      try {
        const result = await action()
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        toast.success(successMessage)
        setOpen(false)
        if (redirectTo) router.push(redirectTo)
        else router.refresh()
      } catch {
        toast.error(tCommon('somethingWentWrong'))
      }
    })
  }

  return (
    // Stays open while the action runs, so its outcome is seen where it was asked for.
    <Dialog open={open} onOpenChange={(next) => !isPending && setOpen(next)}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={isPending}>
            {tCommon('cancel')}
          </Button>
          <Button
            variant={destructive ? 'destructive' : 'default'}
            onClick={onConfirm}
            loading={isPending}
          >
            {isPending ? tCommon('saving') : confirmLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
