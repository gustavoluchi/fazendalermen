import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

import { type TransactionDB, transactionSession } from './transaction'

export const AUCTION_EVENTS_CHANNEL = 'auction_events'

export type AuctionNotifyPayload =
  | { type: 'bid' | 'settled' | 'auction'; productId: number; auctionId: number }
  | { type: 'approval'; buyerId: number }

type PgQueryable = {
  query: (text: string, values?: unknown[]) => Promise<unknown>
}

export function getPayloadPgPool(payload: Payload): PgQueryable | undefined {
  return (payload?.db as unknown as { pool?: PgQueryable } | undefined)?.pool
}

/**
 * Emits a PostgreSQL NOTIFY inside an active transaction.
 * Postgres delivers it atomically only after the transaction commits.
 */
export async function notifyAuctionEventInTx(
  db: TransactionDB,
  event: AuctionNotifyPayload,
): Promise<void> {
  await db.execute(sql`SELECT pg_notify(${AUCTION_EVENTS_CHANNEL}, ${JSON.stringify(event)})`)
}

/**
 * Best-effort PostgreSQL NOTIFY emitter for collection hooks and non-transactional callers.
 * Never throws so realtime signaling cannot break core writes.
 */
export async function notifyAuctionEvent(
  payload: Payload,
  event: AuctionNotifyPayload,
  req?: Pick<PayloadRequest, 'transactionID'>,
): Promise<void> {
  try {
    if (req?.transactionID != null) {
      const db = await transactionSession(payload, req.transactionID)
      await notifyAuctionEventInTx(db, event)
      return
    }
    const pool = getPayloadPgPool(payload)
    if (!pool) return
    await pool.query('SELECT pg_notify($1, $2)', [AUCTION_EVENTS_CHANNEL, JSON.stringify(event)])
  } catch (error) {
    payload.logger.warn({
      event: 'auction.notify_failed',
      channel: AUCTION_EVENTS_CHANNEL,
      notifyType: event.type,
      err: error,
    })
  }
}
