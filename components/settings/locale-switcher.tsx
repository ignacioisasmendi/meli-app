'use client'

import { useLocale, useTranslations } from 'next-intl'
import { useOptimisticValue } from '@/lib/hooks/use-server-action'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { setLocale } from '@/actions/settings'
import type { Locale } from '@/i18n/request'

export function LocaleSwitcher() {
  const locale = useLocale()
  const t = useTranslations('Settings')
  // The new language shows as picked while the whole app re-renders in it.
  const { value, isPending, commit } = useOptimisticValue<string>(locale)

  function onChange(next: string) {
    commit(next, () => setLocale(next as Locale))
  }

  return (
    <Select value={value} onValueChange={onChange} disabled={isPending}>
      <SelectTrigger className="w-48" loading={isPending}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="en">{t('english')}</SelectItem>
        <SelectItem value="es">{t('spanish')}</SelectItem>
      </SelectContent>
    </Select>
  )
}
