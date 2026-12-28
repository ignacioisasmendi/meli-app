'use client'

import { useState } from 'react'
import { ShoppingBag } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { simulateOrder } from '@/actions/simulator'
import { useSimulatorAction } from '@/components/simulator/use-simulator-action'
import { formatArs } from '@/lib/utils'

interface ListingOption {
  id: string
  mlItemId: string
  title: string
  account: string
  product: { name: string; sku: string; currentStock: number } | null
}

export function SimulateOrderForm({ listings }: { listings: ListingOption[] }) {
  const t = useTranslations('Simulator')
  const { run, isPending } = useSimulatorAction()
  const [listingId, setListingId] = useState('')
  const [paymentStatus, setPaymentStatus] = useState<'approved' | 'pending'>('approved')
  const [unitPrice, setUnitPrice] = useState(50000)
  const [quantity, setQuantity] = useState(1)
  const [feePercent, setFeePercent] = useState(15.5)
  const [shippingArs, setShippingArs] = useState(0)
  const [taxPercent, setTaxPercent] = useState(5)

  const listing = listings.find((l) => l.id === listingId)
  const gross = unitPrice * quantity
  const net = gross - gross * (feePercent / 100) - gross * (taxPercent / 100) - shippingArs

  function onSubmit(formData: FormData) {
    run(() => simulateOrder(formData), (orderId) => t('orderSent', { orderId }))
  }

  if (listings.length === 0) {
    return <p className="text-sm text-muted-foreground">{t('noListings')}</p>
  }

  return (
    <form action={onSubmit} className="space-y-4">
      <input type="hidden" name="listingId" value={listingId} />
      <input type="hidden" name="paymentStatus" value={paymentStatus} />

      <div className="grid gap-2">
        <Label>{t('listing')}</Label>
        <Select value={listingId} onValueChange={setListingId}>
          <SelectTrigger className="w-full">
            <SelectValue placeholder={t('pickListing')} />
          </SelectTrigger>
          <SelectContent>
            {listings.map((l) => (
              <SelectItem key={l.id} value={l.id}>
                {l.account} · {l.title}
                {!l.product && ` (${t('unlinked')})`}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {listing && (
          <p className="text-xs text-muted-foreground">
            <span className="font-mono">{listing.mlItemId}</span> ·{' '}
            {listing.product
              ? t('linkedTo', {
                  name: listing.product.name,
                  sku: listing.product.sku,
                  stock: listing.product.currentStock,
                })
              : t('unlinkedHint')}
          </p>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label htmlFor="quantity">{t('quantity')}</Label>
          <Input
            id="quantity"
            name="quantity"
            type="number"
            min={1}
            step={1}
            value={quantity}
            onChange={(e) => setQuantity(Number(e.target.value))}
            required
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="unitPriceArs">{t('unitPrice')}</Label>
          <Input
            id="unitPriceArs"
            name="unitPriceArs"
            type="number"
            min={0}
            step="0.01"
            value={unitPrice}
            onChange={(e) => setUnitPrice(Number(e.target.value))}
            required
          />
        </div>
        <div className="grid gap-2">
          <Label>{t('payment')}</Label>
          <Select
            value={paymentStatus}
            onValueChange={(v) => setPaymentStatus(v as 'approved' | 'pending')}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="approved">{t('paymentApprovedOption')}</SelectItem>
              <SelectItem value="pending">{t('paymentPendingOption')}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor="feePercent">{t('feePercent')}</Label>
          <Input
            id="feePercent"
            name="feePercent"
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={feePercent}
            onChange={(e) => setFeePercent(Number(e.target.value))}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="shippingArs">{t('shippingArs')}</Label>
          <Input
            id="shippingArs"
            name="shippingArs"
            type="number"
            min={0}
            step="0.01"
            value={shippingArs}
            onChange={(e) => setShippingArs(Number(e.target.value))}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="taxPercent">{t('taxPercent')}</Label>
          <Input
            id="taxPercent"
            name="taxPercent"
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={taxPercent}
            onChange={(e) => setTaxPercent(Number(e.target.value))}
          />
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border p-4">
        <div className="text-sm">
          <span className="text-muted-foreground">{t('buyerPays')}</span>{' '}
          <span className="font-medium">{formatArs(gross)}</span>
          <span className="mx-2 text-muted-foreground">→</span>
          <span className="text-muted-foreground">{t('youReceive')}</span>{' '}
          <span className="font-medium">{formatArs(net)}</span>
        </div>
        <Button type="submit" loading={isPending} disabled={!listingId}>
          <ShoppingBag className="size-4" />
          {isPending ? t('sending') : t('simulate')}
        </Button>
      </div>

      <p className="text-xs text-muted-foreground">{t('warning')}</p>
    </form>
  )
}
