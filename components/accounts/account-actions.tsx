'use client'

import { RefreshCw, Unplug } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { ConfirmActionButton } from '@/components/dashboard/confirm-action-button'
import { Button } from '@/components/ui/button'
import { useServerAction } from '@/lib/hooks/use-server-action'
import { disconnectAccount, syncListings } from '@/actions/accounts'

export function AccountActions({ accountId }: { accountId: string }) {
  const t = useTranslations('AccountActions')
  const sync = useServerAction()

  function onSync() {
    sync.run(() => syncListings(accountId), {
      success: (result) => t('syncedListings', { count: (result as { count?: number }).count ?? 0 }),
    })
  }

  return (
    <div className="flex gap-2">
      <Button variant="outline" size="sm" onClick={onSync} loading={sync.isPending}>
        <RefreshCw />
        {sync.isPending ? t('syncing') : t('syncListings')}
      </Button>
      {/* One click used to disconnect outright; it now asks first. */}
      <ConfirmActionButton
        trigger={
          <Button variant="ghost" size="sm" disabled={sync.isPending}>
            <Unplug />
            {t('disconnect')}
          </Button>
        }
        title={t('disconnectTitle')}
        description={t('disconnectDescription')}
        confirmLabel={t('disconnect')}
        successMessage={t('accountDisconnected')}
        action={() => disconnectAccount(accountId)}
      />
    </div>
  )
}
