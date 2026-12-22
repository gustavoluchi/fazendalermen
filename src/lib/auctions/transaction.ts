import { sql } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'

export const relatedID = (value: number | { id: number }) =>
  typeof value === 'number' ? value : value.id

export type TransactionDB = {
  execute: (query: ReturnType<typeof sql>) => Promise<{ rows: Record<string, unknown>[] }>
}

export async function transactionSession(payload: Payload, id: PayloadRequest['transactionID']) {
  const transactionID = await id
  const session = transactionID == null ? undefined : payload.db.sessions?.[transactionID]?.db
  if (!session) throw new Error('Auction writes require a Postgres transaction')
  return session as TransactionDB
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

export type ProductVersionPatch = {
  auctionOnly?: boolean
  inventory?: number
  availability?: 'available' | 'reserved' | 'sold'
  soldAt?: string | null
}

/**
 * Keeps the latest `_products_v` version row synchronized when raw SQL updates `products`,
 * so opening a product in Payload Admin does not revert live auction or stock state.
 */
export async function syncLatestProductVersion(
  db: TransactionDB,
  productId: number,
  patch: ProductVersionPatch,
) {
  const sets: ReturnType<typeof sql>[] = []
  if (patch.auctionOnly !== undefined) {
    sets.push(sql`version_auction_only = ${patch.auctionOnly}`)
  }
  if (patch.inventory !== undefined) {
    sets.push(sql`version_inventory = ${patch.inventory}`)
  }
  if (patch.availability !== undefined) {
    sets.push(
      sql`version_availability = ${patch.availability}::enum__products_v_version_availability`,
    )
  }
  if (patch.soldAt !== undefined) {
    sets.push(sql`version_sold_at = ${patch.soldAt}`)
  }
  if (!sets.length) return
  await db.execute(
    sql`UPDATE _products_v SET ${sql.join(sets, sql`, `)} WHERE parent_id = ${productId} AND latest = true`,
  )
}
