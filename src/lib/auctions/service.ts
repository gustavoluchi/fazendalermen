import { sql } from '@payloadcms/db-postgres'
import { APIError, type Payload } from 'payload'

import { normalizeBuyerPhone, phoneError } from '@/lib/buyerPhone'
import { sendServerAuctionWon } from '@/lib/ga4MeasurementProtocol'
import { parsePositiveInt } from '@/lib/rateLimit'
import type { Auction, AuctionBid, Order, User } from '@/payload-types'
import {
  buildOutbidNotification,
  buildWinningOrderBuyerNotification,
  buildWinningOrderFarmNotification,
  drainAuctionNotifications,
  enqueueAuctionNotification,
  type ProcessNotificationsResult,
  processPendingAuctionNotifications,
} from './notifications'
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

export type AuctionPhase = 'upcoming' | 'open' | 'settling' | 'sold' | 'noBids' | 'cancelled'

export type AuctionCardSummary = {
  id: number
  phase: AuctionPhase
  openingBid: number
  amount: number | null
  bidCount: number
  startsAt: string
  endsAt: string
}

export type BuyerAuctionActivityItem = {
  auctionId: number
  productId: number | null
  productTitle: string
  productSlug: string | null
  phase: AuctionPhase
  startsAt: string
  endsAt: string
  openingBid: number
  currentAmount: number | null
  userHighestBid: number
  leading: boolean
  orderId: number | null
  orderCancelled: boolean
}

export type BuyerAuctionActivity = {
  approvalStatus: 'unverified' | 'unrequested' | 'pending' | 'approved' | 'declined' | 'revoked'
  items: BuyerAuctionActivityItem[]
}

function computeAuctionPhase(auction: Auction, nowMs: number): AuctionPhase {
  const status = auction.status ?? 'scheduled'
  if (status !== 'scheduled') return status
  if (nowMs < Date.parse(auction.startsAt)) return 'upcoming'
  if (nowMs >= Date.parse(auction.endsAt)) return 'settling'
  return 'open'
}

export async function latestAuctionSummaries(
  payload: Payload,
  productIds: number[],
): Promise<Map<number, AuctionCardSummary>> {
  const map = new Map<number, AuctionCardSummary>()
  const uniqueProductIds = Array.from(
    new Set(productIds.filter((id) => Number.isFinite(id) && id > 0)),
  )
  if (uniqueProductIds.length === 0) return map

  const auctionsResult = await payload.find({
    collection: 'auctions',
    where: { product: { in: uniqueProductIds } },
    sort: '-id',
    pagination: false,
    depth: 0,
    overrideAccess: true,
  })

  const latestByProduct = new Map<number, Auction>()
  for (const auction of auctionsResult.docs) {
    if (!auction.product) continue
    const pid = relatedID(auction.product)
    if (!latestByProduct.has(pid)) {
      latestByProduct.set(pid, auction)
    }
  }

  const auctionIds = Array.from(latestByProduct.values()).map((a) => a.id)
  const bidStats = new Map<number, { maxAmount: number; count: number }>()

  if (auctionIds.length > 0) {
    const bidsResult = await payload.find({
      collection: 'auction-bids',
      where: { auction: { in: auctionIds } },
      pagination: false,
      depth: 0,
      select: { auction: true, amount: true },
      overrideAccess: true,
    })

    for (const bid of bidsResult.docs) {
      if (!bid.auction) continue
      const aid = relatedID(bid.auction)
      const prev = bidStats.get(aid)
      if (!prev) {
        bidStats.set(aid, { maxAmount: bid.amount, count: 1 })
      } else {
        bidStats.set(aid, {
          maxAmount: Math.max(prev.maxAmount, bid.amount),
          count: prev.count + 1,
        })
      }
    }
  }

  const now = Date.now()
  for (const [productId, auction] of latestByProduct.entries()) {
    const stats = bidStats.get(auction.id)
    map.set(productId, {
      id: auction.id,
      phase: computeAuctionPhase(auction, now),
      openingBid: auction.openingBid,
      amount: stats ? stats.maxAmount : null,
      bidCount: stats ? stats.count : 0,
      startsAt: auction.startsAt,
      endsAt: auction.endsAt,
    })
  }

  return map
}

export async function buyerAuctionActivity(
  payload: Payload,
  user: User,
): Promise<BuyerAuctionActivity> {
  const [approval, userBidsResult] = await Promise.all([
    buyerApproval(payload, user.id),
    payload.find({
      collection: 'auction-bids',
      where: { buyer: { equals: user.id } },
      sort: '-amount',
      pagination: false,
      depth: 0,
      select: { auction: true, amount: true, createdAt: true },
      overrideAccess: true,
    }),
  ])

  const approvalStatus: BuyerAuctionActivity['approvalStatus'] = user.emailVerified
    ? (approval?.status ?? 'unrequested')
    : 'unverified'

  const userHighestByAuction = new Map<number, number>()
  for (const bid of userBidsResult.docs) {
    if (!bid.auction) continue
    const aid = relatedID(bid.auction)
    const prev = userHighestByAuction.get(aid)
    if (prev === undefined || bid.amount > prev) {
      userHighestByAuction.set(aid, bid.amount)
    }
  }

  const auctionIds = Array.from(userHighestByAuction.keys())
  if (auctionIds.length === 0) {
    return { approvalStatus, items: [] }
  }

  const [auctionsResult, allBidsResult] = await Promise.all([
    payload.find({
      collection: 'auctions',
      where: { id: { in: auctionIds } },
      pagination: false,
      depth: 1,
      overrideAccess: true,
    }),
    payload.find({
      collection: 'auction-bids',
      where: { auction: { in: auctionIds } },
      sort: '-amount',
      pagination: false,
      depth: 0,
      select: { auction: true, buyer: true, amount: true },
      overrideAccess: true,
    }),
  ])

  const leaderByAuction = new Map<number, { buyerId: number; amount: number }>()
  for (const bid of allBidsResult.docs) {
    if (!bid.auction || !bid.buyer) continue
    const aid = relatedID(bid.auction)
    const prev = leaderByAuction.get(aid)
    if (!prev || bid.amount > prev.amount) {
      leaderByAuction.set(aid, { buyerId: relatedID(bid.buyer), amount: bid.amount })
    }
  }

  const now = Date.now()
  const activePhases = new Set<AuctionPhase>(['open', 'upcoming', 'settling'])
  const items: BuyerAuctionActivityItem[] = auctionsResult.docs.map((auction) => {
    const productObj =
      auction.product && typeof auction.product === 'object' ? auction.product : null
    const orderObj = auction.order && typeof auction.order === 'object' ? auction.order : null
    const orderId = auction.order ? relatedID(auction.order) : null
    const orderCancelled = orderObj?.status === 'cancelled' || orderObj?.status === 'refunded'
    const leader = leaderByAuction.get(auction.id)
    const leading = Boolean(leader && leader.buyerId === user.id)

    return {
      auctionId: auction.id,
      productId: auction.product ? relatedID(auction.product) : null,
      productTitle: productObj?.title ?? `Leilão #${auction.id}`,
      productSlug: productObj?.slug ?? null,
      phase: computeAuctionPhase(auction, now),
      startsAt: auction.startsAt,
      endsAt: auction.endsAt,
      openingBid: auction.openingBid,
      currentAmount: leader?.amount ?? null,
      userHighestBid: userHighestByAuction.get(auction.id) ?? 0,
      leading,
      orderId: leading && orderId && !orderCancelled ? orderId : null,
      orderCancelled,
    }
  })

  items.sort((a, b) => {
    const aActive = activePhases.has(a.phase) ? 0 : 1
    const bActive = activePhases.has(b.phase) ? 0 : 1
    if (aActive !== bActive) return aActive - bActive
    return Date.parse(b.endsAt) - Date.parse(a.endsAt)
  })

  return { approvalStatus, items }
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
    const createdBid = await payload.create({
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

    let notificationId: number | null = null
    const previousLeaderId = highest ? relatedID(highest.buyer) : null
    if (previousLeaderId && previousLeaderId !== buyer) {
      const [leader, product] = await Promise.all([
        payload.findByID({
          collection: 'users',
          id: previousLeaderId,
          depth: 0,
          disableErrors: true,
          req,
        }),
        productId !== null
          ? payload.findByID({
              collection: 'products',
              id: productId,
              depth: 0,
              select: { title: true, slug: true },
              disableErrors: true,
              req,
            })
          : Promise.resolve(null),
      ])
      if (leader?.email) {
        notificationId = await enqueueAuctionNotification(
          payload,
          buildOutbidNotification({
            auctionId: auctionID,
            bidId: createdBid.id,
            recipientEmail: leader.email,
            recipientName: leader.name,
            buyerId: leader.id,
            productTitle: product?.title,
            productSlug: product?.slug,
            newAmount: amount,
          }),
          req,
        )
      }
    }

    return { notificationId }
  })

  if (outcome?.notificationId) {
    // Fast-path delivery after commit; the auction worker retries if this fails or process restarts.
    void processPendingAuctionNotifications(payload, { ids: [outcome.notificationId] }).catch(
      () => undefined,
    )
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
    await enqueueAuctionNotification(payload, buildWinningOrderFarmNotification(id, order), req)
    const buyerNotification = buildWinningOrderBuyerNotification(id, order)
    if (buyerNotification) {
      await enqueueAuctionNotification(payload, buyerNotification, req)
    }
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
      await processPendingAuctionNotifications(payload, { auctionId: id })
    }
    return settled.order
  }
  return null
}

export type SettleDueAuctionsResult = {
  settledCount: number
  settledIds: number[]
  failedIds: number[]
  delayedCount: number
  oldestDelaySeconds: number
  notifications: ProcessNotificationsResult
}

export async function settleDueAuctions(
  payload: Payload,
  options?: {
    skipIds?: ReadonlySet<number>
    batchSize?: number
    maxBatches?: number
    delayedThresholdMs?: number
    processNotifications?: boolean
  },
): Promise<SettleDueAuctionsResult> {
  const batchSize = Math.max(1, Math.min(200, options?.batchSize ?? 100))
  const maxBatches = Math.max(1, Math.min(200, options?.maxBatches ?? 50))
  const excluded = new Set<number>(options?.skipIds ?? [])
  const settledIds: number[] = []
  const failedIds: number[] = []
  const nowIso = new Date().toISOString()
  let hadDueDocs = false

  for (let batch = 0; batch < maxBatches; batch += 1) {
    const due = await payload.find({
      collection: 'auctions',
      sort: 'endsAt',
      limit: batchSize,
      depth: 0,
      where: {
        status: { equals: 'scheduled' },
        endsAt: { less_than_equal: nowIso },
        ...(excluded.size > 0 ? { id: { not_in: [...excluded] } } : {}),
      },
    })

    if (due.docs.length === 0) break
    hadDueDocs = true

    for (const { id } of due.docs) {
      excluded.add(id)
      try {
        await settleAuction(payload, id, { sendEmails: false })
        settledIds.push(id)
      } catch (error) {
        failedIds.push(id)
        payload.logger.error({ event: 'auction.settlement_failed', auctionId: id, err: error })
      }
    }

    if (due.docs.length < batchSize) break
  }

  const delayThresholdMs =
    options?.delayedThresholdMs ??
    parsePositiveInt(process.env.AUCTION_SETTLEMENT_DELAY_ALERT_MS, 120_000)
  const delayedBefore = new Date(Date.now() - delayThresholdMs).toISOString()
  // When no auctions were excluded and none were due at `nowIso`, none can be delayed either.
  const delayed =
    hadDueDocs || excluded.size > 0
      ? await payload.find({
          collection: 'auctions',
          sort: 'endsAt',
          limit: 20,
          depth: 0,
          select: { endsAt: true, label: true },
          where: {
            status: { equals: 'scheduled' },
            endsAt: { less_than_equal: delayedBefore },
          },
        })
      : { totalDocs: 0, docs: [] as Array<{ id: number; endsAt: string }> }

  let oldestDelaySeconds = 0
  if (delayed.totalDocs > 0) {
    const oldest = delayed.docs[0]
    oldestDelaySeconds = Math.max(0, Math.round((Date.now() - Date.parse(oldest.endsAt)) / 1000))
    payload.logger.error(
      {
        event: 'auction.settlement_delayed',
        delayedCount: delayed.totalDocs,
        oldestAuctionId: oldest.id,
        oldestDelaySeconds,
        sampleAuctionIds: delayed.docs.map((doc) => doc.id),
      },
      'One or more due auctions have delayed settlement',
    )
  }

  const notifications =
    options?.processNotifications === false
      ? { claimed: 0, sent: 0, retried: 0, failed: 0 }
      : await drainAuctionNotifications(payload)

  return {
    settledCount: settledIds.length,
    settledIds,
    failedIds,
    delayedCount: delayed.totalDocs,
    oldestDelaySeconds,
    notifications,
  }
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
