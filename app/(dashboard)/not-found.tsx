import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { SearchX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'

/** A record that doesn't exist (`notFound()` from a detail page), inside the app shell. */
export default function DashboardNotFound() {
  const t = useTranslations('Common')
  return (
    <Card className="mx-auto mt-10 max-w-lg">
      <CardContent className="flex flex-col items-center gap-4 py-10 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <SearchX className="size-6" />
        </div>
        <div className="space-y-1">
          <h1 className="text-lg font-semibold">{t('notFoundTitle')}</h1>
          <p className="text-sm text-muted-foreground">{t('notFoundDescription')}</p>
        </div>
        <Button asChild variant="outline">
          <Link href="/dashboard">{t('backToDashboard')}</Link>
        </Button>
      </CardContent>
    </Card>
  )
}
