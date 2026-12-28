'use client'

import { useState } from 'react'
import { Download } from 'lucide-react'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'

/** The file name from `Content-Disposition`, else a sensible default. */
function fileNameOf(response: Response, fallback: string) {
  const header = response.headers.get('content-disposition') ?? ''
  return /filename="?([^";]+)"?/i.exec(header)?.[1] ?? fallback
}

/**
 * Downloads a report as CSV. A plain link gave no sign of life while the
 * server built the file; fetching it here lets the button spin until the file
 * is ready, and say so if it couldn't be built.
 */
export function ExportButton({ type }: { type: string }) {
  const t = useTranslations('Reports')
  const tCommon = useTranslations('Common')
  const [downloading, setDownloading] = useState(false)

  async function onClick() {
    setDownloading(true)
    try {
      const response = await fetch(`/api/reports/${type}`)
      if (!response.ok) throw new Error(response.statusText)
      const url = URL.createObjectURL(await response.blob())
      const link = document.createElement('a')
      link.href = url
      link.download = fileNameOf(response, `${type}-report.csv`)
      link.click()
      URL.revokeObjectURL(url)
    } catch {
      toast.error(tCommon('couldNotDownload'))
    } finally {
      setDownloading(false)
    }
  }

  return (
    <Button variant="outline" size="sm" onClick={onClick} loading={downloading}>
      <Download />
      {downloading ? tCommon('downloading') : t('exportCsv')}
    </Button>
  )
}
