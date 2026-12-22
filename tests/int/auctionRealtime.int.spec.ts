import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { getAuctionEventHub } from '@/lib/auctions/realtime'
import { placeBid, requestApproval, settleAuction } from '@/lib/auctions/service'
import { auctionTransaction, transactionSession } from '@/lib/auctions/transaction'
import config from '@/payload.config'

let payload: Payload
const productIds: number[] = []
const userIds: number[] = []
const auctionIds: number[] = []
const orderIds: number[] = []

async function execSQL(query: ReturnType<typeof sql>) {
  await auctionTransaction(payload, async (req) => {
    const db = await transactionSession(payload, req.transactionID)
    await db.execute(query)
  })
}

async function waitFor<T>(fn: () => T | undefined, timeoutMs = 5_000): Promise<T> {
  const started = Date.now()
  while (Date.now() - started < timeoutMs) {
    const result = fn()
    if (result !== undefined) return result
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 25)
    })
  }
  throw new Error('Timed out waiting for realtime event')
}

describe('Auction realtime Postgres LISTEN/NOTIFY', () => {
  beforeAll(async () => {
    process.env.DISABLE_ORDER_EMAILS = 'true'
    payload = await getPayload({ config })
  })

  afterAll(async () => {
    await getAuctionEventHub().shutdown({ clearSubscribers: true })
    for (const id of auctionIds) {
      await execSQL(sql`DELETE FROM auction_bids WHERE auction_id = ${id}`).catch(() => {})
      await execSQL(sql`DELETE FROM auctions WHERE id = ${id}`).catch(() => {})
    }
    for (const id of orderIds) {
      await payload.delete({ collection: 'orders', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of productIds) {
      await execSQL(sql`DELETE FROM auctions WHERE product_id = ${id}`).catch(() => {})
      await execSQL(sql`UPDATE products SET auction_only = false WHERE id = ${id}`).catch(() => {})
      await payload.delete({ collection: 'products', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of userIds) {
      await execSQL(sql`DELETE FROM auction_bids WHERE buyer_id = ${id}`).catch(() => {})
      await execSQL(sql`DELETE FROM auction_approvals WHERE buyer_id = ${id}`).catch(() => {})
      await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => {})
    }
  })

  it('broadcasts bid, approval (buyer-scoped), and settled events over LISTEN/NOTIFY', async () => {
    const product = await payload.create({
      collection: 'products',
      data: {
        title: 'Lote Realtime',
        slug: `lote-realtime-${crypto.randomUUID()}`,
        _status: 'published',
        inventory: 1,
        availability: 'available',
        priceInBRLEnabled: true,
        priceInBRL: 90_000,
      },
      overrideAccess: true,
    })
    productIds.push(product.id)

    const buyer = await payload.create({
      collection: 'users',
      data: {
        email: `rt-${crypto.randomUUID()}@example.com`,
        name: 'Comprador RT',
        roles: ['customer'],
      },
      overrideAccess: true,
    })
    userIds.push(buyer.id)
    await execSQL(sql`UPDATE users SET email_verified = true WHERE id = ${buyer.id}`)

    const auction = await payload.create({
      collection: 'auctions',
      data: {
        product: product.id,
        status: 'scheduled',
        startsAt: new Date(Date.now() - 10_000).toISOString(),
        endsAt: new Date(Date.now() + 300_000).toISOString(),
        openingBid: 100_000,
        increment: 5_000,
      },
      overrideAccess: true,
    })
    auctionIds.push(auction.id)

    const buyerEvents: Array<{ event: string; data: Record<string, unknown> }> = []
    const guestEvents: Array<{ event: string; data: Record<string, unknown> }> = []
    const hub = getAuctionEventHub()

    const unsubBuyer = await hub.subscribe(payload, {
      productId: product.id,
      userId: buyer.id,
      send: (event, data) => buyerEvents.push({ event, data: data as Record<string, unknown> }),
    })
    const unsubGuest = await hub.subscribe(payload, {
      productId: product.id,
      userId: null,
      send: (event, data) => guestEvents.push({ event, data: data as Record<string, unknown> }),
    })

    try {
      await requestApproval(payload, buyer.id, '(51) 99999-1234')
      const approval = (
        await payload.find({
          collection: 'auction-approvals',
          where: { buyer: { equals: buyer.id } },
          limit: 1,
          overrideAccess: true,
        })
      ).docs[0]
      await payload.update({
        collection: 'auction-approvals',
        id: approval.id,
        data: { status: 'approved' },
        overrideAccess: true,
      })

      await waitFor(() => buyerEvents.find((e) => e.event === 'approval'))
      expect(guestEvents.some((e) => e.event === 'approval')).toBe(false)

      await placeBid(payload, auction.id, buyer.id, 100_000, crypto.randomUUID())

      const bidEvent = await waitFor(() =>
        guestEvents.find((e) => e.event === 'update' && e.data.type === 'bid'),
      )
      expect(bidEvent.data.snapshot).toMatchObject({
        amount: 100_000,
        bidCount: 1,
        phase: 'open',
      })

      await execSQL(
        sql`UPDATE auctions SET ends_at = ${new Date(Date.now() - 1000).toISOString()} WHERE id = ${auction.id}`,
      )
      const order = await settleAuction(payload, auction.id)
      if (order) orderIds.push(order.id)

      const settledEvent = await waitFor(() =>
        guestEvents.find((e) => e.event === 'update' && e.data.type === 'settled'),
      )
      expect(settledEvent.data.snapshot).toMatchObject({
        phase: 'sold',
        amount: 100_000,
      })
    } finally {
      unsubBuyer()
      unsubGuest()
    }
  })
})
