import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

export async function transactionSession(payload: Payload, id: PayloadRequest['transactionID']) {
  const transactionID = await id
  const session = transactionID == null ? undefined : payload.db.sessions?.[transactionID]?.db
  if (!session) throw new Error('Auction writes require a Postgres transaction')
  return session as {
    execute: (query: ReturnType<typeof sql>) => Promise<{ rows: Record<string, unknown>[] }>
  }
}

export async function auctionTransaction<T>(
  payload: Payload,
  operation: (req: { transactionID: string | number }) => Promise<T>,
) {
  const transactionID = await payload.db.beginTransaction()
  if (transactionID == null) throw new Error('Could not start auction transaction')
  try {
    const result = await operation({ transactionID })
    await payload.db.commitTransaction(transactionID)
    return result
  } catch (error) {
    await payload.db.rollbackTransaction(transactionID)
    throw error
  }
}

export async function lockAuction(
  payload: Payload,
  req: Pick<PayloadRequest, 'transactionID'>,
  id: number,
) {
  const db = await transactionSession(payload, req.transactionID)
  await db.execute(sql`SELECT id FROM auctions WHERE id = ${id} FOR UPDATE`)
  const { rows } = await db.execute(sql`SELECT clock_timestamp() AS now`)
  return { db, now: databaseTime(rows[0].now) }
}

export function databaseTime(value: unknown) {
  return value instanceof Date ? value : new Date(String(value))
}
