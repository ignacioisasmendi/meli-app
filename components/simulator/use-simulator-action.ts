'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import type { SimulatorResult } from '@/actions/simulator'

/**
 * Runs a simulator action and, since the webhook only queues the work and
 * answers right away, refreshes again shortly after so the outcome shows up.
 */
export function useSimulatorAction() {
  const router = useRouter()
  const tCommon = useTranslations('Common')
  const [isPending, startTransition] = useTransition()

  function run(action: () => Promise<SimulatorResult>, successMessage: (orderId: string) => string) {
    startTransition(async () => {
      try {
        const result = await action()
        if (!result.ok) {
          toast.error(result.error)
          return
        }
        toast.success(successMessage(result.orderId))
        router.refresh()
        setTimeout(() => router.refresh(), 2500)
      } catch {
        toast.error(tCommon('somethingWentWrong'))
      }
    })
  }

  return { run, isPending }
}
