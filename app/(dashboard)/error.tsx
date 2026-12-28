'use client'

import { useEffect, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { AlertTriangle, RotateCw } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

/**
 * A page that failed to render. The sidebar and topbar stay put (this sits
 * inside the dashboard layout), so the user can retry or simply go elsewhere.
 */
export default function DashboardError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  const t = useTranslations('Common')
  const router = useRouter()
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    console.error(error)
  }, [error])

  function retry() {
    // The failure happened on the server: re-fetch the page, then clear the
    // boundary in the same transition so the old error stays until it lands.
    startTransition(() => {
      router.refresh()
      reset()
    })
  }

  return (
    <Card className="mx-auto mt-10 max-w-lg animate-in fade-in duration-300">
      <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">{t('errorTitle')}</h1>
          <p className="text-sm text-muted-foreground">{t('errorDescription')}</p>
          {error.digest && (
            <p className="font-mono text-xs text-muted-foreground">#{error.digest}</p>
          )}
        </div>
        <Button onClick={retry} loading={isPending}>
          <RotateCw />
          {t('retry')}
        </Button>
      </CardContent>
    </Card>
  )
}
