import Link from 'next/link'
import { getTranslations } from 'next-intl/server'
import { Pencil } from 'lucide-react'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { PageHeader } from '@/components/dashboard/page-header'
import { SearchInput } from '@/components/dashboard/search-input'
import { PendingContent, PendingScope, ScopedLink } from '@/components/dashboard/pending-scope'
import { ProductFormDialog } from '@/components/products/product-form-dialog'
import { ProductThumb } from '@/components/products/product-thumb'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { formatUsd } from '@/lib/utils'
import { getBatchLocations, stockViewFrom } from '@/lib/inventory/stock'

export const dynamic = 'force-dynamic'

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; archived?: string }>
}) {
  const t = await getTranslations('Products')
  const { q, archived: archivedParam } = await searchParams
  const showArchived = archivedParam === '1'
  const where: Prisma.ProductWhereInput = {
    archived: showArchived,
    ...(q
      ? {
          OR: [
            { name: { contains: q, mode: 'insensitive' } },
            { sku: { contains: q, mode: 'insensitive' } },
            { brand: { contains: q, mode: 'insensitive' } },
          ],
        }
      : {}),
  }

  const products = await prisma.product.findMany({ where, orderBy: { name: 'asc' } })
  const locations = await getBatchLocations(products.map((p) => p.id))
  const views = products.map((p) => {
    const { inTransit, inFull } = locations.get(p.id)!
    return stockViewFrom(p, inTransit, inFull)
  })

  return (
    <div>
      <PageHeader
        title={t('title')}
        description={t('description')}
        action={<ProductFormDialog />}
      />

      <PendingScope>
        <div className="mb-4 flex items-center gap-3">
          <div className="flex-1">
            <SearchInput placeholder={t('searchPlaceholder')} />
          </div>
          <Button asChild variant="outline">
            <ScopedLink href={showArchived ? '/products' : '/products?archived=1'}>
              {showArchived ? t('showActive') : t('showArchived')}
            </ScopedLink>
          </Button>
        </div>

        <PendingContent>
          <Card className="overflow-hidden p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead className="w-14">
                    <span className="sr-only">{t('image')}</span>
                  </TableHead>
                  <TableHead>{t('sku')}</TableHead>
                  <TableHead>{t('name')}</TableHead>
                  <TableHead>{t('brand')}</TableHead>
                  <TableHead className="text-right">{t('weight')}</TableHead>
                  <TableHead className="text-right">{t('inTransit')}</TableHead>
                  <TableHead className="text-right">{t('received')}</TableHead>
                  <TableHead className="text-right">{t('full')}</TableHead>
                  <TableHead className="text-right">{t('reserved')}</TableHead>
                  <TableHead className="text-right">{t('avgCost')}</TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">{t('actions')}</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {products.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={11} className="py-10 text-center text-muted-foreground">
                      {t('noProductsYet')}
                    </TableCell>
                  </TableRow>
                )}
                {products.map((p, i) => {
                  const v = views[i]
                  const low = v.available <= p.minStock
                  return (
                    <TableRow key={p.id} className="cursor-default">
                      <TableCell>
                        <ProductThumb src={p.imageUrl} alt="" />
                      </TableCell>
                      <TableCell className="font-mono text-xs">{p.sku}</TableCell>
                      <TableCell className="font-medium">
                        <Link href={`/products/${p.id}`} className="hover:underline">
                          {p.name}
                        </Link>
                        {low && (
                          <Badge variant="destructive" className="ml-2">
                            {t('low')}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-muted-foreground">{p.brand ?? '—'}</TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {p.weightGrams != null ? t('grams', { value: p.weightGrams }) : '—'}
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {v.inTransit}
                      </TableCell>
                      <TableCell className="text-right">
                        <span className={low ? 'font-semibold text-destructive' : ''}>
                          {v.received}
                        </span>
                      </TableCell>
                      <TableCell className="text-right">
                        <span className={low ? 'font-semibold text-destructive' : ''}>{v.full}</span>
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground">
                        {v.reserved}
                      </TableCell>
                      <TableCell className="text-right">{formatUsd(p.averageCostUsd)}</TableCell>
                      <TableCell className="text-right">
                        <ProductFormDialog
                          product={{
                            id: p.id,
                            sku: p.sku,
                            name: p.name,
                            brand: p.brand,
                            minStock: p.minStock,
                            weightGrams: p.weightGrams,
                          }}
                          trigger={
                            <Button variant="ghost" size="icon-sm">
                              <Pencil className="size-4" />
                              <span className="sr-only">{t('editProduct', { name: p.name })}</span>
                            </Button>
                          }
                        />
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </Card>
        </PendingContent>
      </PendingScope>
    </div>
  )
}
