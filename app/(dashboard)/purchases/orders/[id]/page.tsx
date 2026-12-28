import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { ArrowLeft, Trash2 } from 'lucide-react'
import { ConfirmActionButton } from '@/components/dashboard/confirm-action-button'
import { PageHeader } from '@/components/dashboard/page-header'
import { ArrivalDialog } from '@/components/purchases/arrival-dialog'
import { EstimatedArrival } from '@/components/purchases/estimated-arrival'
import { RelinkPurchaseDialog } from '@/components/purchases/relink-purchase-dialog'
import { OrderEditDialog } from '@/components/purchases/order-edit-dialog'
import { OrderStatusSelect } from '@/components/purchases/order-status-select'
import { PurchaseRowActions } from '@/components/purchases/purchase-row-actions'
import { PurchaseStatusSelect } from '@/components/purchases/purchase-status-select'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { prisma } from '@/lib/prisma'
import { formatDate, formatUsd } from '@/lib/utils'
import {
  dateInputValue,
  editablePurchase,
  getPurchaseOrder,
  lineCosts,
  purchaseLocked,
  summarizeOrder,
} from '@/lib/purchases'
import { deletePurchaseOrder } from '@/actions/purchases'

export const dynamic = 'force-dynamic'

/** One term of the running sum across the top of the page. */
function Term({ label, value, muted }: { label: string; value: string; muted?: boolean }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`mt-1 text-xl font-semibold ${muted ? 'text-muted-foreground' : ''}`}>{value}</p>
    </div>
  )
}

function Operator({ children }: { children: React.ReactNode }) {
  return <span className="pb-0.5 self-end text-lg text-muted-foreground">{children}</span>
}

export default async function PurchaseOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const t = await getTranslations('PurchaseOrder')
  const tEdit = await getTranslations('OrderEdit')
  const { id } = await params
  const [order, products] = await Promise.all([
    getPurchaseOrder(id),
    prisma.product.findMany({
      where: { archived: false },
      select: { id: true, name: true, sku: true },
      orderBy: { name: 'asc' },
    }),
  ])
  if (!order) notFound()

  const summary = summarizeOrder(order.purchases)
  const anyLocked = order.purchases.some(purchaseLocked)
  // Freight columns only earn their space once a shipment has been costed.
  const hasFreight = summary.freightUsd > 0

  return (
    <div>
      <PageHeader
        title={order.orderNumber}
        description={`${order.supplier} · ${formatDate(order.purchasedAt)} · ${t('productCount', { count: summary.lineCount })}, ${t('unitCount', { count: summary.units })}`}
        action={
          <div className="flex gap-2">
            <Button asChild variant="outline">
              <Link href="/purchases">
                <ArrowLeft className="size-4" />
                {t('purchases')}
              </Link>
            </Button>
            <OrderStatusSelect
              orderId={order.id}
              status={summary.status}
              lineCount={summary.lineCount}
            />
            <OrderEditDialog
              locked={anyLocked}
              order={{
                id: order.id,
                orderNumber: order.orderNumber,
                supplier: order.supplier,
                purchasedAt: dateInputValue(order.purchasedAt),
                taxUsd: order.taxUsd,
                shippingUsd: order.shippingUsd,
              }}
            />
            <ConfirmActionButton
              title={tEdit('deleteTitle')}
              description={
                anyLocked
                  ? tEdit('deleteLocked')
                  : tEdit('deleteDescription', {
                      number: order.orderNumber,
                      count: summary.lineCount,
                    })
              }
              confirmLabel={tEdit('delete')}
              successMessage={tEdit('deleted')}
              action={deletePurchaseOrder.bind(null, order.id)}
              redirectTo="/purchases"
              trigger={
                <Button variant="outline" className="text-destructive hover:text-destructive">
                  <Trash2 className="size-4" />
                  {tEdit('delete')}
                </Button>
              }
            />
          </div>
        }
      />

      <Card className="mb-6">
        <CardContent className="flex flex-wrap items-start gap-x-6 gap-y-4">
          <Term label={t('products')} value={formatUsd(summary.goodsUsd)} />
          <Operator>+</Operator>
          <Term label={t('tax')} value={formatUsd(summary.taxUsd)} />
          <Operator>+</Operator>
          <Term label={t('shipping')} value={formatUsd(summary.shippingUsd)} />
          <Operator>=</Operator>
          <Term label={t('orderTotal')} value={formatUsd(summary.totalUsd)} />
          {hasFreight && (
            <>
              <Operator>+</Operator>
              <Term
                label={summary.freightIsEstimate ? t('importFreightEstimate') : t('importFreight')}
                value={formatUsd(summary.freightUsd)}
                muted
              />
              <Operator>=</Operator>
              <Term label={t('landed')} value={formatUsd(summary.landedUsd)} />
            </>
          )}
        </CardContent>
      </Card>

      <Card className="overflow-hidden p-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t('product')}</TableHead>
              <TableHead>{t('arrivedAt')}</TableHead>
              <TableHead className="text-right">{t('qty')}</TableHead>
              <TableHead className="text-right">{t('productPrice')}</TableHead>
              <TableHead className="text-right">{t('tax')}</TableHead>
              <TableHead className="text-right">{t('shipping')}</TableHead>
              <TableHead className="text-right">{t('total')}</TableHead>
              {hasFreight && <TableHead className="text-right">{t('importFreight')}</TableHead>}
              {hasFreight && <TableHead className="text-right">{t('landed')}</TableHead>}
              <TableHead>{t('shipment')}</TableHead>
              <TableHead>{t('status')}</TableHead>
              <TableHead className="w-20" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {order.purchases.map((line) => {
              const c = lineCosts(line)
              const shipment = line.batches.find((b) => b.shipment)?.shipment
              return (
                <TableRow key={line.id}>
                  <TableCell className="font-medium">
                    <Link
                      href={`/products/${line.product.id}`}
                      className="hover:underline underline-offset-2"
                    >
                      {line.product.name}
                    </Link>
                    <span className="ml-2 font-mono text-xs text-muted-foreground">
                      {line.product.sku}
                    </span>
                    <RelinkPurchaseDialog
                      purchaseId={line.id}
                      currentProduct={line.product}
                      quantity={line.quantity}
                      products={products}
                    />
                  </TableCell>
                  <TableCell>
                    <ArrivalDialog
                      purchaseId={line.id}
                      productName={line.product.name}
                      quantity={line.quantity}
                      arrivedAt={line.arrivedAt ? line.arrivedAt.toISOString().slice(0, 10) : null}
                      arrivedAtLabel={line.arrivedAt ? formatDate(line.arrivedAt) : null}
                    />
                    {!line.arrivedAt && (
                      <EstimatedArrival
                        purchaseId={line.id}
                        estimatedArrivalAt={
                          line.estimatedArrivalAt ? line.estimatedArrivalAt.toISOString().slice(0, 10) : null
                        }
                        estimatedArrivalLabel={
                          line.estimatedArrivalAt ? formatDate(line.estimatedArrivalAt) : null
                        }
                        inOrder={!!line.orderId}
                      />
                    )}
                  </TableCell>
                  <TableCell className="text-right">{line.quantity}</TableCell>
                  <TableCell className="text-right">
                    {formatUsd(c.goodsUsd)}
                    <span className="block text-xs text-muted-foreground">
                      {t('each', { value: formatUsd(line.unitPriceUsd) })}
                    </span>
                    {c.taxUsd > 0 && (
                      <span className="block text-xs text-muted-foreground">
                        {t('eachWithTax', { value: formatUsd(c.unitPriceWithTaxUsd) })}
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="text-right">
                    {c.taxUsd > 0 ? formatUsd(c.taxUsd) : '—'}
                  </TableCell>
                  <TableCell className="text-right">
                    {c.shippingUsd > 0 ? formatUsd(c.shippingUsd) : '—'}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {formatUsd(c.totalUsd)}
                    <span className="block text-xs font-normal text-muted-foreground">
                      {t('each', { value: formatUsd(c.unitCostUsd) })}
                    </span>
                  </TableCell>
                  {hasFreight && (
                    <TableCell className="text-right text-muted-foreground">
                      {c.freightUsd > 0
                        ? `${c.freightIsEstimate ? '~' : ''}${formatUsd(c.freightUsd)}`
                        : '—'}
                    </TableCell>
                  )}
                  {hasFreight && (
                    <TableCell className="text-right font-medium">
                      {formatUsd(c.landedUsd)}
                      <span className="block text-xs font-normal text-muted-foreground">
                        {t('each', { value: formatUsd(c.landedUnitUsd) })}
                      </span>
                    </TableCell>
                  )}
                  <TableCell>
                    {shipment ? (
                      <Link
                        href={`/shipments/${shipment.id}`}
                        className="text-sm hover:underline underline-offset-2"
                      >
                        {shipment.code}
                      </Link>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <PurchaseStatusSelect purchaseId={line.id} status={line.status} />
                  </TableCell>
                  <TableCell>
                    <PurchaseRowActions
                      purchase={editablePurchase({ ...line, order })}
                      locked={purchaseLocked(line)}
                    />
                  </TableCell>
                </TableRow>
              )
            })}
            <TableRow className="bg-muted/40 hover:bg-muted/40">
              <TableCell className="font-medium">{t('orderTotal')}</TableCell>
              <TableCell />
              <TableCell className="text-right font-medium">{summary.units}</TableCell>
              <TableCell className="text-right font-medium">
                {formatUsd(summary.goodsUsd)}
              </TableCell>
              <TableCell className="text-right font-medium">{formatUsd(summary.taxUsd)}</TableCell>
              <TableCell className="text-right font-medium">
                {formatUsd(summary.shippingUsd)}
              </TableCell>
              <TableCell className="text-right font-semibold">
                {formatUsd(summary.totalUsd)}
              </TableCell>
              {hasFreight && (
                <TableCell className="text-right font-medium text-muted-foreground">
                  {formatUsd(summary.freightUsd)}
                </TableCell>
              )}
              {hasFreight && (
                <TableCell className="text-right font-semibold">
                  {formatUsd(summary.landedUsd)}
                </TableCell>
              )}
              {/* Shipment + Status + actions */}
              <TableCell colSpan={3} />
            </TableRow>
          </TableBody>
        </Table>
      </Card>

      <p className="mt-4 text-sm text-muted-foreground">
        {summary.taxUsd + summary.shippingUsd > 0
          ? t('taxShippingSplitNote', {
              tax: formatUsd(order.taxUsd),
              shipping: formatUsd(order.shippingUsd),
            })
          : t('noTaxShippingNote')}{' '}
        {hasFreight ? t('landedFreightNote') : t('freightPendingNote')}
      </p>
    </div>
  )
}
