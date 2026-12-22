import { sql } from '@payloadcms/db-postgres'
import { APIError, type Payload } from 'payload'

import { sendOrderCreatedEmails } from '@/lib/orderNotifications'
import { parsePositiveInt } from '@/lib/rateLimit'
import type { Auction, AuctionBid, User } from '@/payload-types'
import { auctionTransaction, databaseTime, lockAuction, transactionSession } from './transaction'

const relatedID = (value: number | { id: number }) => (typeof value === 'number' ? value : value.id)
const extensionMs = 120_000

export async function latestAuction(payload: Payload, product: number) {
  return (
    await payload.find({
      collection: 'auctions',
      where: { product: { equals: product } },
      sort: '-id',
      limit: 1,
      depth: 0,
    })
  ).docs[0]
}

async function highestBid(
  payload: Payload,
  auction: number,
  req?: { transactionID: string | number },
) {
  return (
    await payload.find({
      collection: 'auction-bids',
      where: { auction: { equals: auction } },
      sort: '-amount',
      limit: 1,
      depth: 0,
      req,
    })
  ).docs[0]
}

const minimumBid = (auction: Auction, bid?: AuctionBid) =>
  bid ? bid.amount + auction.increment : auction.openingBid

export async function buyerApproval(payload: Payload, buyer: number) {
  return (
    await payload.find({
      collection: 'auction-approvals',
      where: { buyer: { equals: buyer } },
      limit: 1,
      depth: 0,
    })
  ).docs[0]
}

export async function auctionSnapshot(payload: Payload, auction: Auction, user: User | null) {
  const bid = await highestBid(payload, auction.id)
  const now = Date.now()
  const phase: Auction['status'] | 'upcoming' | 'settling' | 'open' =
    auction.status !== 'scheduled'
      ? auction.status
      : now < Date.parse(auction.startsAt)
        ? 'upcoming'
        : now >= Date.parse(auction.endsAt)
          ? 'settling'
          : 'open'
  const approval = user ? await buyerApproval(payload, user.id) : undefined
  const leading = Boolean(user && bid && relatedID(bid.buyer) === user.id)
  const ownBid =
    user && !leading
      ? (
          await payload.find({
            collection: 'auction-bids',
            where: { auction: { equals: auction.id }, buyer: { equals: user.id } },
            limit: 1,
            depth: 0,
            select: {},
          })
        ).docs.length > 0
      : leading
  return {
    id: auction.id,
    phase,
    now,
    startsAt: auction.startsAt,
    endsAt: auction.endsAt,
    openingBid: auction.openingBid,
    amount: bid?.amount ?? null,
    minimum: minimumBid(auction, bid),
    approval: user
      ? user.emailVerified
        ? (approval?.status ?? 'unrequested')
        : 'unverified'
      : 'guest',
    leading,
    ownBid,
    cancelReason: auction.cancelReason,
    order: leading && auction.order ? relatedID(auction.order) : null,
  }
}

export type AuctionSnapshot = Awaited<ReturnType<typeof auctionSnapshot>>

export async function placeBid(
  payload: Payload,
  auctionID: number,
  buyer: number,
  amount: number,
  nonce: string,
) {
  return auctionTransaction(payload, async (req) => {
    const { db } = await lockAuction(payload, req, auctionID)
    const requestKey = `${auctionID}/${buyer}/${nonce}`
    const existing = (
      await payload.find({
        collection: 'auction-bids',
        where: { requestKey: { equals: requestKey } },
        limit: 1,
        depth: 0,
        req,
      })
    ).docs[0]
    if (existing) {
      if (existing.amount !== amount)
        throw new APIError('Este envio já foi usado com outro valor.', 409)
      return
    }
    const { rows: eligible } = await db.execute(sql`SELECT a.id FROM auction_approvals a
      JOIN users u ON u.id = a.buyer_id WHERE a.buyer_id = ${buyer}
      AND a.status = 'approved' AND u.email_verified = true FOR UPDATE OF a, u`)
    if (!eligible.length)
      throw new APIError('Sua conta precisa estar habilitada para dar lances.', 403)
    const auction = await payload.findByID({ collection: 'auctions', id: auctionID, depth: 0, req })
    const { rows } = await db.execute(sql`SELECT clock_timestamp() AS now`)
    const now = databaseTime(rows[0].now).getTime()
    if (
      auction.status !== 'scheduled' ||
      now < Date.parse(auction.startsAt) ||
      now >= Date.parse(auction.endsAt)
    ) {
      throw new APIError('Este leilão não está aberto para lances.', 409)
    }
    const highest = await highestBid(payload, auction.id, req)
    const minimum = minimumBid(auction, highest)
    if (amount < minimum)
      throw new APIError('O lance mínimo mudou. Confira o valor atualizado.', 409)
    await payload.create({
      collection: 'auction-bids',
      req,
      data: { auction: auctionID, buyer, amount, requestKey },
    })
    if (Date.parse(auction.endsAt) - now < extensionMs) {
      await db.execute(sql`UPDATE auctions SET ends_at = ${new Date(now + extensionMs).toISOString()},
        updated_at = clock_timestamp() WHERE id = ${auctionID}`)
    }
  })
}

export async function settleAuction(payload: Payload, id: number) {
  const order = await auctionTransaction(payload, async (req) => {
    const { db, now } = await lockAuction(payload, req, id)
    const auction = await payload.findByID({ collection: 'auctions', id, depth: 0, req })
    if (auction.status !== 'scheduled' || Date.parse(auction.endsAt) > now.getTime()) return null
    const bid = await highestBid(payload, auction.id, req)
    if (!bid) {
      await payload.update({
        collection: 'auctions',
        id,
        req,
        context: { auctionSettlement: true },
        data: { status: 'noBids' },
      })
      return null
    }
    if (!auction.product) throw new Error('Auction lot is missing')
    const product = relatedID(auction.product)
    const buyer = await payload.findByID({
      collection: 'users',
      id: relatedID(bid.buyer),
      depth: 0,
      req,
    })
    const approval = (
      await payload.find({
        collection: 'auction-approvals',
        where: { buyer: { equals: buyer.id } },
        limit: 1,
        depth: 0,
        req,
      })
    ).docs[0]
    const ttlHours = parsePositiveInt(process.env.RESERVATION_TTL_HOURS, 48)
    const order = await payload.create({
      collection: 'orders',
      req,
      data: {
        checkoutKey: `auction/${id}`,
        customer: buyer.id,
        customerEmail: buyer.email,
        buyerName: buyer.name,
        buyerPhone: approval?.phone,
        items: [{ product, quantity: 1 }],
        amount: bid.amount,
        currency: 'BRL',
        status: 'pending',
        stockDeducted: true,
        reservationExpiresAt: new Date(now.getTime() + ttlHours * 3_600_000).toISOString(),
      },
    })
    await payload.update({
      collection: 'auctions',
      id,
      req,
      context: { auctionSettlement: true },
      data: { status: 'sold', order: order.id },
    })
    const reserved =
      await db.execute(sql`UPDATE products SET inventory = 0, availability = 'reserved'
      WHERE id = ${product} AND auction_only AND inventory = 1
      AND COALESCE(availability, 'available') = 'available' RETURNING id`)
    if (!reserved.rows.length) throw new Error('Cannot reserve the auction lot')
    return order
  })
  if (order) await sendOrderCreatedEmails(payload, order, { auction: true })
}

export async function settleDueAuctions(payload: Payload) {
  const due = await payload.find({
    collection: 'auctions',
    sort: 'endsAt',
    limit: 100,
    depth: 0,
    where: {
      status: { equals: 'scheduled' },
      endsAt: { less_than_equal: new Date().toISOString() },
    },
  })
  for (const { id } of due.docs) {
    try {
      await settleAuction(payload, id)
    } catch (error) {
      payload.logger.error({ event: 'auction.settlement_failed', auctionId: id, err: error })
    }
  }
}

export async function requestApproval(payload: Payload, buyer: number, phone: string) {
  await auctionTransaction(payload, async (req) => {
    const db = await transactionSession(payload, req.transactionID)
    const { rows } = await db.execute(
      sql`SELECT id FROM users WHERE id = ${buyer} AND email_verified FOR UPDATE`,
    )
    if (!rows.length) throw new APIError('Confirme seu e-mail antes de solicitar habilitação.', 403)
    const existing = await payload.find({
      collection: 'auction-approvals',
      where: { buyer: { equals: buyer } },
      limit: 1,
      depth: 0,
      req,
    })
    if (!existing.docs.length) {
      await payload.create({
        collection: 'auction-approvals',
        req,
        data: { buyer, phone, status: 'pending' },
      })
    }
  })
}
