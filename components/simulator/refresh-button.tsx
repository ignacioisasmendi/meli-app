'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { RefreshCw } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'

/** The webhook processes after it answers, so outcomes land a moment later. */
export function RefreshButton() {
  const t = useTranslations('Simulator')
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => startTransition(() => router.refresh())}
      loading={isPending}
    >
      <RefreshCw className="size-4" />
      {t('refresh')}
    </Button>
  )
}
