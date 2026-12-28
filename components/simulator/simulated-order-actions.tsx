'use client'

import { useState } from 'react'
import { BadgeDollarSign, Ban, Send } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import {
  approveSimulatedOrderPayment,
  cancelSimulatedOrderAction,
  resendSimulatedNotification,
} from '@/actions/simulator'
import { useSimulatorAction } from '@/components/simulator/use-simulator-action'

/** Later state changes of a simulated order, each re-notifying the webhook. */
export function SimulatedOrderActions({
  orderId,
  orderStatus,
}: {
  orderId: string
  orderStatus: string
}) {
  const t = useTranslations('Simulator')
  const { run, isPending } = useSimulatorAction()
  /** The button pressed last, so only it spins while all three stay locked. */
  const [running, setRunning] = useState<'approve' | 'cancel' | 'resend' | null>(null)
  const busy = (what: typeof running) => isPending && running === what

  return (
    <div className="flex flex-col items-stretch gap-1">
      {orderStatus === 'payment_required' && (
        <Button
          size="sm"
          variant="outline"
          disabled={isPending}
          loading={busy('approve')}
          onClick={() => {
            setRunning('approve')
            run(() => approveSimulatedOrderPayment(orderId), () => t('paymentApproved'))
          }}
        >
          <BadgeDollarSign className="size-4" />
          {t('approvePayment')}
        </Button>
      )}
      {orderStatus !== 'cancelled' && (
        <Button
          size="sm"
          variant="outline"
          disabled={isPending}
          loading={busy('cancel')}
          onClick={() => {
            setRunning('cancel')
            run(() => cancelSimulatedOrderAction(orderId), () => t('orderCancelled'))
          }}
        >
          <Ban className="size-4" />
          {t('cancelOrder')}
        </Button>
      )}
      <Button
        size="sm"
        variant="ghost"
        disabled={isPending}
        loading={busy('resend')}
        onClick={() => {
          setRunning('resend')
          run(() => resendSimulatedNotification(orderId), () => t('notificationSent'))
        }}
      >
        <Send className="size-4" />
        {t('resend')}
      </Button>
    </div>
  )
}
