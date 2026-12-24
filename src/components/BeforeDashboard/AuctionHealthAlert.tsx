import config from '@payload-config'
import { Banner } from '@payloadcms/ui'
import { getPayload } from 'payload'
import type React from 'react'

import { parsePositiveInt } from '@/lib/rateLimit'

export async function AuctionHealthAlert(): Promise<React.JSX.Element | null> {
  try {
    const payload = await getPayload({ config })
    const delayThresholdMs = parsePositiveInt(process.env.AUCTION_SETTLEMENT_DELAY_ALERT_MS, 120_000)
    const delayedBefore = new Date(Date.now() - delayThresholdMs).toISOString()

    const [failedNotifications, delayedAuctions] = await Promise.all([
      payload.count({
        collection: 'auction-notifications',
        where: { status: { equals: 'failed' } },
        overrideAccess: true,
      }),
      payload.count({
        collection: 'auctions',
        where: {
          status: { equals: 'scheduled' },
          endsAt: { less_than_equal: delayedBefore },
        },
        overrideAccess: true,
      }),
    ])

    if (failedNotifications.totalDocs === 0 && delayedAuctions.totalDocs === 0) {
      return null
    }

    return (
      <Banner className="before-dashboard__auction-alert" type="error">
        <div>
          <strong>Atenção operacional (e-mails e leilões)</strong>
          <ul className="before-dashboard__auction-alert-list">
            {failedNotifications.totalDocs > 0 ? (
              <li>
                {failedNotifications.totalDocs}{' '}
                {failedNotifications.totalDocs === 1
                  ? 'notificação com falha definitiva.'
                  : 'notificações com falha definitiva.'}{' '}
                <a href="/admin/collections/auction-notifications?where%5Bstatus%5D%5Bequals%5D=failed">
                  Revisar e reenviar
                </a>
              </li>
            ) : null}
            {delayedAuctions.totalDocs > 0 ? (
              <li>
                {delayedAuctions.totalDocs}{' '}
                {delayedAuctions.totalDocs === 1
                  ? 'leilão com encerramento atrasado.'
                  : 'leilões com encerramento atrasado.'}{' '}
                <a href="/admin/collections/auctions?where%5Bstatus%5D%5Bequals%5D=scheduled">
                  Verificar leilões
                </a>
              </li>
            ) : null}
          </ul>
        </div>
      </Banner>
    )
  } catch {
    return null
  }
}
