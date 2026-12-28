'use client'

import { useTranslations } from 'next-intl'
import { useOptimisticValue } from '@/lib/hooks/use-server-action'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { linkListing } from '@/actions/accounts'

const UNLINKED = '__none__'

export function ListingLinkSelect({
  listingId,
  productId,
  products,
}: {
  listingId: string
  productId: string | null
  products: { id: string; name: string; sku: string }[]
}) {
  const t = useTranslations('ListingLinkSelect')
  // The chosen product shows at once; falls back if the link can't be saved.
  const { value, isPending, commit } = useOptimisticValue(productId ?? UNLINKED)

  function onChange(next: string) {
    commit(next, () => linkListing(listingId, next === UNLINKED ? null : next), t('listingUpdated'))
  }

  return (
    <Select
      value={value}
      onValueChange={onChange}
      disabled={isPending}
    >
      <SelectTrigger className="h-8 w-64" loading={isPending}>
        <SelectValue placeholder={t('notLinked')} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={UNLINKED}>{t('notLinked')}</SelectItem>
        {products.map((p) => (
          <SelectItem key={p.id} value={p.id}>
            {p.name} ({p.sku})
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
