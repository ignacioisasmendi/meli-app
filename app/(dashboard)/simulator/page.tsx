import { getTranslations } from 'next-intl/server'
import { prisma } from '@/lib/prisma'
import { PageHeader } from '@/components/dashboard/page-header'
import { StatusBadge } from '@/components/dashboard/status-badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { SimulateOrderForm } from '@/components/simulator/simulate-order-form'
import { SimulatedOrderActions } from '@/components/simulator/simulated-order-actions'
import { RefreshButton } from '@/components/simulator/refresh-button'
import { readSimulatedOrder } from '@/lib/mercadolibre/simulator'
import { formatArs, formatDateTime } from '@/lib/utils'

export const dynamic = 'force-dynamic'

export default async function SimulatorPage() {
  const t = await getTranslations('Simulator')

  const [listings, rows] = await Promise.all([
    prisma.mlListing.findMany({
      where: { account: { isActive: true } },
      include: {
        account: { select: { nickname: true } },
        product: { select: { name: true, sku: true, currentStock: true } },
      },
      orderBy: [{ account: { nickname: 'asc' } }, { title: 'asc' }],
    }),
    prisma.mlSimulatedOrder.findMany({
      include: { account: { select: { nickname: true } } },
      orderBy: { createdAt: 'desc' },
      take: 30,
    }),
  ])

  const resources = rows.map((r) => `/orders/${r.id}`)
  const [events, sales] = await Promise.all([
    prisma.webhookEvent.findMany({
      where: { resource: { in: resources } },
      orderBy: { receivedAt: 'desc' },
    }),
    prisma.sale.findMany({
      where: { mlOrderId: { in: rows.map((r) => r.id) } },
      select: { mlOrderId: true, status: true },
    }),
  ])

  const orders = rows.map((row) => {
    const { order } = readSimulatedOrder(row)
    const line = order.order_items[0]
    const rowEvents = events.filter((e) => e.resource === `/orders/${row.id}`)
    return {
      id: row.id,
      createdAt: row.createdAt,
      account: row.account.nickname,
      title: line?.item.title ?? '—',
      quantity: line?.quantity ?? 0,
      total: order.total_amount,
      orderStatus: order.status,
      events: rowEvents,
      sale: sales.find((s) => s.mlOrderId === row.id) ?? null,
      orderJson: JSON.stringify(row.order, null, 2),
      paymentsJson: JSON.stringify(row.payments, null, 2),
    }
  })

  return (
    <div>
      <PageHeader title={t('title')} description={t('description')} />

      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>{t('newOrder')}</CardTitle>
            <CardDescription>{t('newOrderDescription')}</CardDescription>
          </CardHeader>
          <CardContent>
            <SimulateOrderForm
              listings={listings.map((l) => ({
                id: l.id,
                mlItemId: l.mlItemId,
                title: l.title ?? l.mlItemId,
                account: l.account.nickname,
                product: l.product,
              }))}
            />
          </CardContent>
        </Card>

        <Card className="overflow-hidden p-0">
          <div className="flex items-center justify-between gap-4 border-b px-6 py-4">
            <div>
              <h2 className="font-semibold">{t('history')}</h2>
              <p className="text-sm text-muted-foreground">{t('historyDescription')}</p>
            </div>
            <RefreshButton />
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t('date')}</TableHead>
                <TableHead>{t('orderId')}</TableHead>
                <TableHead>{t('item')}</TableHead>
                <TableHead className="text-right">{t('qty')}</TableHead>
                <TableHead className="text-right">{t('total')}</TableHead>
                <TableHead>{t('orderStatus')}</TableHead>
                <TableHead>{t('webhook')}</TableHead>
                <TableHead>{t('sale')}</TableHead>
                <TableHead className="w-px" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.length === 0 && (
                <TableRow>
                  <TableCell colSpan={9} className="py-10 text-center text-muted-foreground">
                    {t('noOrdersYet')}
                  </TableCell>
                </TableRow>
              )}
              {orders.map((o) => {
                const latest = o.events[0]
                return (
                  <TableRow key={o.id} className="align-top">
                    <TableCell className="text-muted-foreground">
                      {formatDateTime(o.createdAt)}
                    </TableCell>
                    <TableCell className="font-mono text-xs">
                      {o.id}
                      <div className="font-sans text-muted-foreground">{o.account}</div>
                    </TableCell>
                    <TableCell className="max-w-64">
                      <div className="truncate font-medium">{o.title}</div>
                      <details className="mt-1 text-xs">
                        <summary className="cursor-pointer text-muted-foreground">
                          {t('payloads', { count: o.events.length })}
                        </summary>
                        <div className="mt-2 space-y-2">
                          {o.events.map((e) => (
                            <div key={e.id}>
                              <p className="text-muted-foreground">
                                {t('notificationAt', { date: formatDateTime(e.receivedAt) })} ·{' '}
                                {e.status}
                              </p>
                              <pre className="max-h-48 overflow-auto rounded bg-muted p-2">
                                {JSON.stringify(e.payload, null, 2)}
                              </pre>
                            </div>
                          ))}
                          <p className="text-muted-foreground">{t('orderResponse')}</p>
                          <pre className="max-h-48 overflow-auto rounded bg-muted p-2">
                            {o.orderJson}
                          </pre>
                          <p className="text-muted-foreground">{t('paymentResponse')}</p>
                          <pre className="max-h-48 overflow-auto rounded bg-muted p-2">
                            {o.paymentsJson}
                          </pre>
                        </div>
                      </details>
                    </TableCell>
                    <TableCell className="text-right">{o.quantity}</TableCell>
                    <TableCell className="text-right">{formatArs(o.total)}</TableCell>
                    <TableCell className="font-mono text-xs">{o.orderStatus}</TableCell>
                    <TableCell>
                      {latest ? (
                        <>
                          <StatusBadge status={latest.status} />
                          {latest.error && (
                            <p className="mt-1 max-w-48 text-xs text-destructive">{latest.error}</p>
                          )}
                        </>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {o.sale ? (
                        <StatusBadge status={o.sale.status} />
                      ) : (
                        <span className="text-xs text-muted-foreground">{t('notBooked')}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <SimulatedOrderActions orderId={o.id} orderStatus={o.orderStatus} />
                    </TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </Card>
      </div>
    </div>
  )
}
