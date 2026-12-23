import { sql } from '@payloadcms/db-postgres'
import { APIError, type Payload } from 'payload'

import { normalizeBuyerPhone, phoneError } from '@/lib/buyerPhone'
import { sendServerAuctionWon } from '@/lib/ga4MeasurementProtocol'
import { sendOrderCreatedEmails } from '@/lib/orderNotifications'
import { parsePositiveInt } from '@/lib/rateLimit'
import type { Auction, AuctionBid, Order, User } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'
import { notifyAuctionEventInTx } from './notify'
import {
  auctionTransaction,
  databaseTime,
  lockAuction,
  relatedID,
  syncLatestProductVersion,
  transactionSession,
} from './transaction'

const extensionMs = 120_000
const brlFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })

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
  const [recentResult, bidCountResult, approval, orderDoc] = await Promise.all([
    payload.find({
      collection: 'auction-bids',
      where: { auction: { equals: auction.id } },
      sort: '-amount',
      limit: 5,
      depth: 0,
      select: { amount: true, buyer: true, createdAt: true },
    }),
    payload.count({
      collection: 'auction-bids',
      where: { auction: { equals: auction.id } },
    }),
    user ? buyerApproval(payload, user.id) : Promise.resolve(undefined),
    auction.status === 'sold' && auction.order
      ? payload.findByID({
          collection: 'orders',
          id: relatedID(auction.order),
          depth: 0,
          select: { status: true },
          disableErrors: true,
        })
      : Promise.resolve(null),
  ])

  const bid = recentResult.docs[0] as AuctionBid | undefined
  const now = Date.now()
  const status = auction.status ?? 'scheduled'
  const phase: 'upcoming' | 'open' | 'settling' | 'sold' | 'noBids' | 'cancelled' =
    status !== 'scheduled'
      ? status
      : now < Date.parse(auction.startsAt)
        ? 'upcoming'
        : now >= Date.parse(auction.endsAt)
          ? 'settling'
          : 'open'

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

  const orderCancelled = orderDoc?.status === 'cancelled' || orderDoc?.status === 'refunded'

  const recentBids = recentResult.docs.map((entry) => ({
    amount: entry.amount,
    createdAt: entry.createdAt,
    isOwn: Boolean(user && entry.buyer && relatedID(entry.buyer) === user.id),
  }))

  return {
    id: auction.id,
    phase,
    now,
    startsAt: auction.startsAt,
    endsAt: auction.endsAt,
    openingBid: auction.openingBid,
    increment: auction.increment,
    amount: bid?.amount ?? null,
    minimum: minimumBid(auction, bid),
    bidCount: bidCountResult.totalDocs,
    recentBids,
    approval: user
      ? user.emailVerified
        ? (approval?.status ?? 'unrequested')
        : 'unverified'
      : 'guest',
    leading,
    ownBid,
    cancelReason: auction.cancelReason,
    orderCancelled,
    order: leading && auction.order && !orderCancelled ? relatedID(auction.order) : null,
  }
}

export type AuctionSnapshot = Awaited<ReturnType<typeof auctionSnapshot>>

async function sendOutbidEmail(
  payload: Payload,
  params: { auctionId: number; previousLeaderId: number; productId: number | null; newAmount: number },
) {
  if (process.env.DISABLE_ORDER_EMAILS === 'true') return
  if (typeof payload?.sendEmail !== 'function') return
  try {
    const [leader, product] = await Promise.all([
      payload.findByID({
        collection: 'users',
        id: params.previousLeaderId,
        depth: 0,
        disableErrors: true,
      }),
      params.productId !== null
        ? payload.findByID({
            collection: 'products',
            id: params.productId,
            depth: 0,
            select: { title: true, slug: true },
            disableErrors: true,
          })
        : Promise.resolve(null),
    ])
    if (!leader?.email) return
    const lotUrl = product?.slug
      ? `${getServerSideURL().replace(/\/+$/, '')}/produtos/${product.slug}`
      : `${getServerSideURL().replace(/\/+$/, '')}/loja?auction=true`
    await payload.sendEmail({
      to: leader.email,
      subject: 'Seu lance foi superado — Fazenda Lermen',
      text: [
        `Olá, ${leader.name?.trim() || 'comprador'}!`,
        `Outro comprador cobriu o seu lance${product?.title ? ` em "${product.title}"` : ''}.`,
        `Novo maior lance: ${brlFormatter.format(params.newAmount / 100)}.`,
        `Acompanhe o leilão e envie um novo lance em: ${lotUrl}`,
      ].join('\n\n'),
    })
  } catch (error) {
    payload.logger.warn({
      event: 'auction.outbid_email_failed',
      auctionId: params.auctionId,
      err: error,
    })
  }
}

export async function placeBid(
  payload: Payload,
  auctionID: number,
  buyer: number,
  amount: number,
  nonce: string,
  gaClientId?: string,
) {
  const outcome = await auctionTransaction(payload, async (req) => {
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
      return null
    }
    const { rows: eligible } = await db.execute(sql`SELECT a.id FROM auction_approvals a
      JOIN users u ON u.id = a.buyer_id WHERE a.buyer_id = ${buyer}
      AND a.status = 'approved' AND u.email_verified = true
      AND u.phone IS NOT NULL AND btrim(u.phone) <> '' FOR UPDATE OF a, u`)
    if (!eligible.length)
      throw new APIError(
        'Sua conta precisa estar habilitada e com WhatsApp cadastrado para dar lances.',
        403,
      )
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
    if (highest && relatedID(highest.buyer) === buyer) {
      throw new APIError('Seu lance já é o maior.', 409)
    }
    const minimum = minimumBid(auction, highest)
    if (amount < minimum)
      throw new APIError('O lance mínimo mudou. Confira o valor atualizado.', 409)
    await payload.create({
      collection: 'auction-bids',
      req,
      data: {
        auction: auctionID,
        buyer,
        amount,
        requestKey,
        ...(gaClientId ? { gaClientId } : {}),
      },
    })
    if (Date.parse(auction.endsAt) - now < extensionMs) {
      await db.execute(sql`UPDATE auctions SET ends_at = ${new Date(now + extensionMs).toISOString()},
        updated_at = clock_timestamp() WHERE id = ${auctionID}`)
    }
    const productId = auction.product ? relatedID(auction.product) : null
    if (productId !== null) {
      await notifyAuctionEventInTx(db, { type: 'bid', productId, auctionId: auctionID })
    }
    return {
      previousLeaderId: highest ? relatedID(highest.buyer) : null,
      productId,
    }
  })

  if (outcome?.previousLeaderId && outcome.previousLeaderId !== buyer) {
    void sendOutbidEmail(payload, {
      auctionId: auctionID,
      previousLeaderId: outcome.previousLeaderId,
      productId: outcome.productId,
      newAmount: amount,
    })
  }
}

/**
 * Settles an ended auction.
 * Accepted bids remain binding even if a bidder's approval is later revoked;
 * if the farm cancels the transaction, cancel the generated winning order.
 */
export async function settleAuction(
  payload: Payload,
  id: number,
  options?: { sendEmails?: boolean },
): Promise<Order | null> {
  const settled = await auctionTransaction(payload, async (req) => {
    const { db, now } = await lockAuction(payload, req, id)
    const auction = await payload.findByID({ collection: 'auctions', id, depth: 0, req })
    if (auction.status !== 'scheduled' || Date.parse(auction.endsAt) > now.getTime()) return null
    const bid = await highestBid(payload, auction.id, req)
    const productId = auction.product ? relatedID(auction.product) : null
    if (!bid) {
      await payload.update({
        collection: 'auctions',
        id,
        req,
        context: { auctionSettlement: true },
        data: { status: 'noBids' },
      })
      if (productId !== null) {
        await notifyAuctionEventInTx(db, { type: 'settled', productId, auctionId: id })
      }
      return null
    }
    if (productId === null) throw new Error('Auction lot is missing')
    const product = productId
    const buyer = await payload.findByID({
      collection: 'users',
      id: relatedID(bid.buyer),
      depth: 0,
      req,
    })
    const ttlHours = parsePositiveInt(process.env.RESERVATION_TTL_HOURS, 48)
    const order = await payload.create({
      collection: 'orders',
      req,
      data: {
        checkoutKey: `auction/${id}`,
        customer: buyer.id,
        customerEmail: buyer.email,
        buyerName: buyer.name,
        buyerPhone: buyer.phone ?? undefined,
        items: [{ product, quantity: 1 }],
        amount: bid.amount,
        currency: 'BRL',
        status: 'pending',
        stockDeducted: true,
        reservationExpiresAt: new Date(now.getTime() + ttlHours * 3_600_000).toISOString(),
        ...(bid.gaClientId ? { gaClientId: bid.gaClientId } : {}),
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
    await syncLatestProductVersion(db, product, {
      auctionOnly: true,
      inventory: 0,
      availability: 'reserved',
    })
    await notifyAuctionEventInTx(db, { type: 'settled', productId: product, auctionId: id })
    return { order, productId: product }
  })
  if (settled) {
    void sendServerAuctionWon(payload, {
      auctionId: id,
      order: settled.order,
      productId: settled.productId,
    })
    if (options?.sendEmails !== false) {
      await sendOrderCreatedEmails(payload, settled.order, { auction: true })
    }
    return settled.order
  }
  return null
}

export async function settleDueAuctions(
  payload: Payload,
  options?: { skipIds?: ReadonlySet<number> },
): Promise<{ settledCount: number; settledIds: number[]; failedIds: number[] }> {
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
  const settledIds: number[] = []
  const failedIds: number[] = []
  const orders: Order[] = []

  for (const { id } of due.docs) {
    if (options?.skipIds?.has(id)) continue
    try {
      const order = await settleAuction(payload, id, { sendEmails: false })
      settledIds.push(id)
      if (order) orders.push(order)
    } catch (error) {
      failedIds.push(id)
      payload.logger.error({ event: 'auction.settlement_failed', auctionId: id, err: error })
    }
  }

  if (orders.length) {
    void Promise.allSettled(
      orders.map((order) => sendOrderCreatedEmails(payload, order, { auction: true })),
    )
  }

  return { settledCount: settledIds.length, settledIds, failedIds }
}

export async function requestApproval(
  payload: Payload,
  buyer: number,
  phone?: string | null,
): Promise<string> {
  const rawPhone = typeof phone === 'string' ? phone.trim() : ''
  const providedNormalized = rawPhone ? normalizeBuyerPhone(rawPhone) : null
  if (rawPhone && !providedNormalized) throw new APIError(phoneError, 400)

  return auctionTransaction(payload, async (req) => {
    const db = await transactionSession(payload, req.transactionID)
    const { rows } = await db.execute(
      sql`SELECT id, phone FROM users WHERE id = ${buyer} AND email_verified FOR UPDATE`,
    )
    if (!rows.length) throw new APIError('Confirme seu e-mail antes de solicitar habilitação.', 403)
    const existingPhone = normalizeBuyerPhone(String(rows[0].phone ?? ''))
    const effectivePhone = providedNormalized ?? existingPhone
    if (!effectivePhone) throw new APIError(phoneError, 400)

    const existing = (
      await payload.find({
        collection: 'auction-approvals',
        where: { buyer: { equals: buyer } },
        limit: 1,
        depth: 0,
        req,
      })
    ).docs[0]
    if (existing) {
      if (existing.status === 'pending') return effectivePhone
      if (existing.status === 'approved') {
        throw new APIError('Sua conta já está habilitada para dar lances.', 409)
      }
      if (existing.status === 'declined') {
        throw new APIError('Sua solicitação foi recusada. Fale com a Fazenda pelo WhatsApp.', 409)
      }
      throw new APIError('Sua habilitação foi revogada. Fale com a Fazenda pelo WhatsApp.', 409)
    }
    if (rows[0].phone !== effectivePhone) {
      await db.execute(
        sql`UPDATE users SET phone = ${effectivePhone}, updated_at = clock_timestamp() WHERE id = ${buyer}`,
      )
    }
    await payload.create({
      collection: 'auction-approvals',
      req,
      data: { buyer, status: 'pending' },
    })
    return effectivePhone
  })
}
