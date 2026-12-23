import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import {
  processAuctionNotificationsEndpoint,
  retryAuctionNotificationsEndpoint,
  settleDueAuctionsEndpoint,
} from '@/endpoints/auction'
import { productToGAItem } from '@/lib/analytics'
import { formatAuctionCountdown, parseBRLInput } from '@/lib/auctions/format'
import {
  processPendingAuctionNotifications,
  requeueFailedAuctionNotifications,
} from '@/lib/auctions/notifications'
import {
  auctionSnapshot,
  placeBid,
  requestApproval,
  settleAuction,
  settleDueAuctions,
} from '@/lib/auctions/service'
import { auctionTransaction, transactionSession } from '@/lib/auctions/transaction'
import { createAuctionWorkerCycle } from '@/lib/auctions/worker'
import { checkSharedRateLimit, createRateLimiter, resetSharedRateLimit } from '@/lib/rateLimit'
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

async function createTestUser(label: string, roles: ('admin' | 'customer')[] = ['customer']) {
  const email = `auction-int-${label}-${crypto.randomUUID()}@example.com`
  const user = await payload.create({
    collection: 'users',
    data: {
      email,
      name: `Teste ${label}`,
      roles,
    },
    overrideAccess: true,
  })
  if (roles.includes('admin')) {
    await payload.update({
      collection: 'users',
      id: user.id,
      data: { roles },
      overrideAccess: true,
    })
  }
  await execSQL(sql`UPDATE users SET email_verified = true WHERE id = ${user.id}`)
  userIds.push(user.id)
  return payload.findByID({ collection: 'users', id: user.id, overrideAccess: true })
}

async function createTestProduct(slugPrefix: string) {
  const slug = `${slugPrefix}-${crypto.randomUUID()}`
  const product = await payload.create({
    collection: 'products',
    data: {
      title: `Lote Int ${slugPrefix}`,
      slug,
      _status: 'published',
      inventory: 1,
      availability: 'available',
      priceInBRLEnabled: true,
      priceInBRL: 90_000,
    },
    overrideAccess: true,
  })
  productIds.push(product.id)
  return product
}

async function createApprovedBuyer(label: string) {
  const buyer = await createTestUser(label)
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
  return { buyer, approval }
}

describe('parseBRLInput', () => {
  it('parses pt-BR and plain decimal values into centavos', () => {
    expect(parseBRLInput('1000')).toBe(100_000)
    expect(parseBRLInput('1.000')).toBe(100_000)
    expect(parseBRLInput('1.200,50')).toBe(120_050)
    expect(parseBRLInput('1200,50')).toBe(120_050)
    expect(parseBRLInput('1200.50')).toBe(120_050)
    expect(parseBRLInput('R$ 1.200,50')).toBe(120_050)
    expect(parseBRLInput('R$15.000')).toBe(1_500_000)
    expect(parseBRLInput('0')).toBeNull()
    expect(parseBRLInput('-100')).toBeNull()
    expect(parseBRLInput('abc')).toBeNull()
    expect(parseBRLInput('1.2345')).toBeNull()
  })
})

describe('formatAuctionCountdown', () => {
  it('formats durations as long Brazilian Portuguese text', () => {
    expect(formatAuctionCountdown(0)).toBe('0 segundos')
    expect(formatAuctionCountdown(-5)).toBe('0 segundos')
    expect(formatAuctionCountdown(1)).toBe('1 segundo')
    expect(formatAuctionCountdown(45)).toBe('45 segundos')
    expect(formatAuctionCountdown(60)).toBe('1 minuto')
    expect(formatAuctionCountdown(61)).toBe('1 minuto e 1 segundo')
    expect(formatAuctionCountdown(3_665)).toBe('1 hora, 1 minuto e 5 segundos')
    expect(formatAuctionCountdown(90_061)).toBe('1 dia, 1 hora, 1 minuto e 1 segundo')
    expect(formatAuctionCountdown(2 * 86_400 + 3 * 3_600 + 15 * 60 + 4)).toBe(
      '2 dias, 3 horas, 15 minutos e 4 segundos',
    )
  })
})

describe('Online auctions integration', () => {
  beforeAll(async () => {
    process.env.DISABLE_ORDER_EMAILS = 'true'
    payload = await getPayload({ config })
  })

  afterAll(async () => {
    for (const id of auctionIds) {
      await execSQL(sql`DELETE FROM auction_notifications WHERE auction_id = ${id}`).catch(() => {})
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

  it('omits catalog price from GA4 analytics for auctionOnly products', () => {
    const item = productToGAItem({
      id: 1,
      title: 'Touro Leilão',
      slug: 'touro-leilao',
      auctionOnly: true,
      priceInBRL: 90_000,
    })
    expect(item.price).toBeUndefined()
  })

  it('validates Auctions.beforeChange, populates labels, syncs _products_v, and protects history', async () => {
    const product = await createTestProduct('validation')

    await expect(
      payload.create({
        collection: 'auctions',
        data: {
          product: product.id,
          status: 'scheduled',
          startsAt: new Date(Date.now() + 60_000).toISOString(),
          endsAt: new Date(Date.now() + 30_000).toISOString(),
          openingBid: 100_000,
          increment: 5_000,
        },
        overrideAccess: true,
      }),
    ).rejects.toThrow()

    await expect(
      payload.create({
        collection: 'auctions',
        data: {
          product: product.id,
          status: 'scheduled',
          startsAt: new Date(Date.now() + 60_000).toISOString(),
          endsAt: new Date(Date.now() + 120_000).toISOString(),
          openingBid: 0,
          increment: 5_000,
        },
        overrideAccess: true,
      }),
    ).rejects.toThrow()

    const auction = await payload.create({
      collection: 'auctions',
      data: {
        product: { id: product.id } as unknown as number,
        status: 'scheduled',
        startsAt: new Date(Date.now() - 10_000).toISOString(),
        endsAt: new Date(Date.now() + 300_000).toISOString(),
        openingBid: 100_000,
        increment: 5_000,
      },
      overrideAccess: true,
    })
    auctionIds.push(auction.id)
    expect(auction.label).toContain(product.title)

    // Latest draft version must have auctionOnly=true synced
    const draftProduct = await payload.findByID({
      collection: 'products',
      id: product.id,
      draft: true,
      overrideAccess: true,
    })
    expect(draftProduct.auctionOnly).toBe(true)

    // Duplicate scheduled auction rejected
    await expect(
      payload.create({
        collection: 'auctions',
        data: {
          product: product.id,
          status: 'scheduled',
          startsAt: new Date(Date.now() + 60_000).toISOString(),
          endsAt: new Date(Date.now() + 120_000).toISOString(),
          openingBid: 100_000,
          increment: 5_000,
        },
        overrideAccess: true,
      }),
    ).rejects.toThrow('aguardando encerramento')

    // Post-start edit rejected
    await expect(
      payload.update({
        collection: 'auctions',
        id: auction.id,
        data: { openingBid: 200_000 },
        overrideAccess: true,
      }),
    ).rejects.toThrow('somente o cancelamento')

    // Reverting auctionOnly blocked while scheduled
    await expect(
      payload.update({
        collection: 'products',
        id: product.id,
        data: { auctionOnly: false },
        overrideAccess: true,
      }),
    ).rejects.toThrow('Cancele o leilão')

    // Cancel auction
    const cancelled = await payload.update({
      collection: 'auctions',
      id: auction.id,
      data: { cancelReason: 'Cancelamento de teste' },
      overrideAccess: true,
    })
    expect(cancelled.status).toBe('cancelled')

    // Now admin can revert auctionOnly to false
    const reverted = await payload.update({
      collection: 'products',
      id: product.id,
      data: { auctionOnly: false },
      overrideAccess: true,
    })
    expect(reverted.auctionOnly).toBe(false)

    // Deletion is still blocked because auction history exists
    await expect(
      payload.delete({ collection: 'products', id: product.id, overrideAccess: true }),
    ).rejects.toThrow('histórico do leilão')
  })

  it('prevents self-outbidding, supports competition, syncs _products_v on settlement, handles cancelled orders, and guards user deletion', async () => {
    const product = await createTestProduct('bidding')
    const { buyer: buyerA, approval: approvalA } = await createApprovedBuyer('a')
    const { buyer: buyerB } = await createApprovedBuyer('b')

    expect(approvalA.label).toContain(buyerA.name ?? '')

    // requestApproval is idempotent on pending and 409 on approved
    await expect(requestApproval(payload, buyerA.id, '(51) 99999-1234')).rejects.toThrow(
      'já está habilitada',
    )

    // User deletion blocked when approval/bid history exists
    await expect(
      payload.delete({ collection: 'users', id: buyerA.id, overrideAccess: true }),
    ).rejects.toThrow('histórico de leilões')

    const auction = await payload.create({
      collection: 'auctions',
      data: {
        product: product.id,
        status: 'scheduled',
        startsAt: new Date(Date.now() - 10_000).toISOString(),
        endsAt: new Date(Date.now() + 60_000).toISOString(),
        openingBid: 100_000,
        increment: 5_000,
      },
      overrideAccess: true,
    })
    auctionIds.push(auction.id)

    const nonceA = crypto.randomUUID()
    await placeBid(payload, auction.id, buyerA.id, 100_000, nonceA)
    // Idempotent retry works
    await placeBid(payload, auction.id, buyerA.id, 100_000, nonceA)
    // Self-outbid rejected
    await expect(
      placeBid(payload, auction.id, buyerA.id, 105_000, crypto.randomUUID()),
    ).rejects.toThrow('Seu lance já é o maior')

    // Second bidder outbids and extends anti-sniping timer
    await placeBid(payload, auction.id, buyerB.id, 105_000, crypto.randomUUID())

    const updatedAuction = await payload.findByID({
      collection: 'auctions',
      id: auction.id,
      overrideAccess: true,
    })
    expect(Date.parse(updatedAuction.endsAt) - Date.now()).toBeGreaterThan(100_000)

    const snapshot = await auctionSnapshot(payload, updatedAuction, buyerB)
    expect(snapshot.increment).toBe(5_000)
    expect(snapshot.bidCount).toBe(2)
    expect(snapshot.leading).toBe(true)
    expect(snapshot.recentBids).toHaveLength(2)
    expect(snapshot.recentBids[0]).toMatchObject({ amount: 105_000, isOwn: true })
    expect(snapshot.recentBids[1]).toMatchObject({ amount: 100_000, isOwn: false })
    expect('buyer' in snapshot.recentBids[0]).toBe(false)

    // Move deadline to past and settle
    await execSQL(
      sql`UPDATE auctions SET ends_at = ${new Date(Date.now() - 1000).toISOString()} WHERE id = ${auction.id}`,
    )
    const order = await settleAuction(payload, auction.id)
    expect(order).toBeTruthy()
    if (!order) throw new Error('Expected winning order')
    orderIds.push(order.id)

    // _products_v must be synced to inventory=0, availability=reserved
    const draftAfterSettle = await payload.findByID({
      collection: 'products',
      id: product.id,
      draft: true,
      overrideAccess: true,
    })
    expect(draftAfterSettle.inventory).toBe(0)
    expect(draftAfterSettle.availability).toBe('reserved')

    // Reverting auctionOnly blocked while winning order is active
    await expect(
      payload.update({
        collection: 'products',
        id: product.id,
        data: { auctionOnly: false },
        overrideAccess: true,
      }),
    ).rejects.toThrow('Cancele o pedido do leilão')

    // Unrelated edit + publish must NOT overwrite reserved inventory
    await payload.update({
      collection: 'products',
      id: product.id,
      data: { title: `${product.title} Editado` },
      overrideAccess: true,
    })
    const liveAfterEdit = await payload.findByID({
      collection: 'products',
      id: product.id,
      overrideAccess: true,
    })
    expect(liveAfterEdit.inventory).toBe(0)
    expect(liveAfterEdit.availability).toBe('reserved')

    // Cancel winning order -> snapshot hides winning order and reports orderCancelled
    await payload.update({
      collection: 'orders',
      id: order.id,
      data: { status: 'cancelled' },
      overrideAccess: true,
    })
    const settledAuction = await payload.findByID({
      collection: 'auctions',
      id: auction.id,
      overrideAccess: true,
    })
    const cancelledSnap = await auctionSnapshot(payload, settledAuction, buyerB)
    expect(cancelledSnap.order).toBeNull()
    expect(cancelledSnap.orderCancelled).toBe(true)

    // Now reverting auctionOnly is allowed
    const reverted = await payload.update({
      collection: 'products',
      id: product.id,
      data: { auctionOnly: false },
      overrideAccess: true,
    })
    expect(reverted.auctionOnly).toBe(false)
  })

  it('rejects declined/revoked re-applications and restricts settle-due endpoint to admins', async () => {
    const buyer = await createTestUser('declined')
    await requestApproval(payload, buyer.id, '(51) 98888-7777')
    // Pending retry is idempotent
    await requestApproval(payload, buyer.id, '(51) 98888-7777')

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
      data: { status: 'declined' },
      overrideAccess: true,
    })
    await expect(requestApproval(payload, buyer.id, '(51) 98888-7777')).rejects.toThrow('recusada')

    const nonAdminRes = await settleDueAuctionsEndpoint.handler({
      user: buyer,
      payload,
    } as unknown as Parameters<typeof settleDueAuctionsEndpoint.handler>[0])
    expect(nonAdminRes.status).toBe(403)

    const admin = await createTestUser('admin', ['admin'])
    const adminRes = await settleDueAuctionsEndpoint.handler({
      user: admin,
      payload,
    } as unknown as Parameters<typeof settleDueAuctionsEndpoint.handler>[0])
    expect(adminRes.status).toBe(200)
    const body = (await adminRes.json()) as { settledCount: number }
    expect(typeof body.settledCount).toBe('number')
  })

  it('normalizes user phone on Users.beforeChange and enforces registered phone for auctions', async () => {
    const user = await createTestUser('phone-sync')
    expect(user.phone ?? null).toBeNull()

    // Cannot request approval without a phone argument or registered user phone
    await expect(requestApproval(payload, user.id)).rejects.toThrow('celular')

    // Invalid phone rejected on Users collection update
    await expect(
      payload.update({
        collection: 'users',
        id: user.id,
        data: { phone: '12345' },
        overrideAccess: true,
      }),
    ).rejects.toThrow()

    // Valid phone normalized and blank clears phone when no active approval exists
    const updated = await payload.update({
      collection: 'users',
      id: user.id,
      data: { phone: '+55 51 98765-4321' },
      overrideAccess: true,
    })
    expect(updated.phone).toBe('(51) 98765-4321')

    const cleared = await payload.update({
      collection: 'users',
      id: user.id,
      data: { phone: '   ' },
      overrideAccess: true,
    })
    expect(cleared.phone ?? null).toBeNull()

    // Requesting approval syncs normalized phone to users.phone and resolves virtual phone
    const saved = await requestApproval(payload, user.id, '51998887766')
    expect(saved).toBe('(51) 99888-7766')
    const afterApproval = await payload.findByID({
      collection: 'users',
      id: user.id,
      overrideAccess: true,
    })
    expect(afterApproval.phone).toBe('(51) 99888-7766')

    const approval = (
      await payload.find({
        collection: 'auction-approvals',
        where: { buyer: { equals: user.id } },
        limit: 1,
        depth: 1,
        overrideAccess: true,
      })
    ).docs[0]
    expect(approval.phone).toBe('(51) 99888-7766')

    // Clearing phone blocked while approval is pending/approved
    await expect(
      payload.update({
        collection: 'users',
        id: user.id,
        data: { phone: '' },
        overrideAccess: true,
      }),
    ).rejects.toThrow('Mantenha um WhatsApp')

    // Updating to another valid phone is allowed
    const replaced = await payload.update({
      collection: 'users',
      id: user.id,
      data: { phone: '51991112233' },
      overrideAccess: true,
    })
    expect(replaced.phone).toBe('(51) 99111-2233')

    // Second user with pre-registered phone can request approval with NO phone argument
    const preRegistered = await createTestUser('phone-pre')
    await payload.update({
      collection: 'users',
      id: preRegistered.id,
      data: { phone: '51992223344' },
      overrideAccess: true,
    })
    const reused = await requestApproval(payload, preRegistered.id)
    expect(reused).toBe('(51) 99222-3344')

    // Approve and verify placeBid rejects if users.phone is removed in DB
    const product = await createTestProduct('phone-guard')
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
    const preApproval = (
      await payload.find({
        collection: 'auction-approvals',
        where: { buyer: { equals: preRegistered.id } },
        limit: 1,
        overrideAccess: true,
      })
    ).docs[0]
    await payload.update({
      collection: 'auction-approvals',
      id: preApproval.id,
      data: { status: 'approved' },
      overrideAccess: true,
    })
    await execSQL(sql`UPDATE users SET phone = NULL WHERE id = ${preRegistered.id}`)
    await expect(
      placeBid(payload, auction.id, preRegistered.id, 100_000, crypto.randomUUID()),
    ).rejects.toThrow('WhatsApp cadastrado')
  })

  it('enqueues durable outbid and winning-order notifications, retries transient failures, surfaces permanent failures, and allows manual retry', async () => {
    const product = await createTestProduct('durable-notif')
    const { buyer: buyerA } = await createApprovedBuyer('notif-a')
    const { buyer: buyerB } = await createApprovedBuyer('notif-b')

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

    await placeBid(payload, auction.id, buyerA.id, 100_000, crypto.randomUUID())
    await placeBid(payload, auction.id, buyerB.id, 105_000, crypto.randomUUID())

    // Outbid notification is durably queued even with DISABLE_ORDER_EMAILS=true
    const outbidDocs = await payload.find({
      collection: 'auction-notifications',
      where: {
        and: [{ auction: { equals: auction.id } }, { kind: { equals: 'outbid' } }],
      },
      overrideAccess: true,
    })
    expect(outbidDocs.totalDocs).toBe(1)
    expect(outbidDocs.docs[0]).toMatchObject({
      recipient: buyerA.email,
      status: 'pending',
    })

    // Settle auction -> won_farm and won_buyer are durably queued
    await execSQL(
      sql`UPDATE auctions SET ends_at = ${new Date(Date.now() - 1000).toISOString()} WHERE id = ${auction.id}`,
    )
    const order = await settleAuction(payload, auction.id, { sendEmails: false })
    expect(order).toBeTruthy()
    if (order) orderIds.push(order.id)

    const queued = await payload.find({
      collection: 'auction-notifications',
      where: { auction: { equals: auction.id } },
      overrideAccess: true,
    })
    expect(queued.docs.map((doc) => doc.kind).sort()).toStrictEqual([
      'outbid',
      'won_buyer',
      'won_farm',
    ])

    // Temporarily enable emails and force maxAttempts=2 on the outbid notification
    const outbidId = outbidDocs.docs[0].id
    await execSQL(sql`UPDATE auction_notifications SET max_attempts = 2 WHERE id = ${outbidId}`)

    const originalSendEmail = payload.sendEmail
    const originalDisable = process.env.DISABLE_ORDER_EMAILS
    process.env.DISABLE_ORDER_EMAILS = 'false'
    let failCount = 0
    payload.sendEmail = vi.fn(async (msg) => {
      if (msg.subject === 'Seu lance foi superado — Fazenda Lermen' && failCount < 2) {
        failCount += 1
        throw new Error(`Simulated SMTP error #${failCount}`)
      }
      return { ok: true }
    }) as typeof payload.sendEmail

    try {
      // Attempt 1: outbid fails transiently (retried), won_farm + won_buyer succeed
      const pass1 = await processPendingAuctionNotifications(payload, {
        auctionId: auction.id,
        retryBaseMs: 100,
      })
      expect(pass1).toMatchObject({ claimed: 3, sent: 2, retried: 1, failed: 0 })

      const afterPass1 = await payload.findByID({
        collection: 'auction-notifications',
        id: outbidId,
        overrideAccess: true,
      })
      expect(afterPass1.status).toBe('pending')
      expect(afterPass1.attempts).toBe(1)
      expect(afterPass1.lastError).toContain('Simulated SMTP error #1')

      // Attempt 2: make it due immediately -> reaches maxAttempts=2 -> permanently failed
      await execSQL(
        sql`UPDATE auction_notifications SET next_attempt_at = clock_timestamp() - interval '1 second' WHERE id = ${outbidId}`,
      )
      const pass2 = await processPendingAuctionNotifications(payload, {
        auctionId: auction.id,
        retryBaseMs: 100,
      })
      expect(pass2).toMatchObject({ claimed: 1, sent: 0, retried: 0, failed: 1 })

      const afterPass2 = await payload.findByID({
        collection: 'auction-notifications',
        id: outbidId,
        overrideAccess: true,
      })
      expect(afterPass2.status).toBe('failed')
      expect(afterPass2.attempts).toBe(2)

      // Admin-only endpoint guards
      const nonAdminProcess = await processAuctionNotificationsEndpoint.handler({
        user: buyerA,
        payload,
      } as unknown as Parameters<typeof processAuctionNotificationsEndpoint.handler>[0])
      expect(nonAdminProcess.status).toBe(403)

      const nonAdminRetry = await retryAuctionNotificationsEndpoint.handler({
        user: buyerA,
        payload,
      } as unknown as Parameters<typeof retryAuctionNotificationsEndpoint.handler>[0])
      expect(nonAdminRetry.status).toBe(403)

      // Requeue and deliver successfully
      const requeued = await requeueFailedAuctionNotifications(payload, { ids: [outbidId] })
      expect(requeued).toBe(1)

      const pass3 = await processPendingAuctionNotifications(payload, {
        ids: [outbidId],
      })
      expect(pass3).toMatchObject({ claimed: 1, sent: 1, retried: 0, failed: 0 })

      const afterPass3 = await payload.findByID({
        collection: 'auction-notifications',
        id: outbidId,
        overrideAccess: true,
      })
      expect(afterPass3.status).toBe('sent')
      expect(afterPass3.sentAt).toBeTruthy()
      expect(afterPass3.lastError ?? null).toBeNull()
    } finally {
      payload.sendEmail = originalSendEmail
      if (originalDisable === undefined) {
        delete process.env.DISABLE_ORDER_EMAILS
      } else {
        process.env.DISABLE_ORDER_EMAILS = originalDisable
      }
    }
  })

  it('filters skipIds before limit, paginates past failing auctions, and alerts on delayed settlement', async () => {
    const prodBroken = await createTestProduct('settle-broken')
    const prodGood1 = await createTestProduct('settle-good-1')
    const prodGood2 = await createTestProduct('settle-good-2')

    const makeDueAuction = async (productId: number, endsAtOffsetMs: number) => {
      const created = await payload.create({
        collection: 'auctions',
        data: {
          product: productId,
          status: 'scheduled',
          startsAt: new Date(Date.now() - 600_000).toISOString(),
          endsAt: new Date(Date.now() + 300_000).toISOString(),
          openingBid: 100_000,
          increment: 5_000,
        },
        overrideAccess: true,
      })
      auctionIds.push(created.id)
      await execSQL(
        sql`UPDATE auctions SET ends_at = ${new Date(Date.now() + endsAtOffsetMs).toISOString()} WHERE id = ${created.id}`,
      )
      return created
    }

    const brokenAuction = await makeDueAuction(prodBroken.id, -300_000)
    const goodAuction1 = await makeDueAuction(prodGood1.id, -200_000)
    const goodAuction2 = await makeDueAuction(prodGood2.id, -180_000)

    // Sabotage broken auction's product availability so settlement fails with a real DB error
    const { buyer } = await createApprovedBuyer('broken-winner')
    await execSQL(
      sql`UPDATE auctions SET starts_at = ${new Date(Date.now() - 600_000).toISOString()}, ends_at = ${new Date(Date.now() + 60_000).toISOString()} WHERE id = ${brokenAuction.id}`,
    )
    await placeBid(payload, brokenAuction.id, buyer.id, 100_000, crypto.randomUUID())
    await execSQL(
      sql`UPDATE auctions SET ends_at = ${new Date(Date.now() - 300_000).toISOString()} WHERE id = ${brokenAuction.id}`,
    )
    await execSQL(sql`UPDATE products SET inventory = 0 WHERE id = ${prodBroken.id}`)

    const webhookCalls: Array<{ url: string; body: string }> = []
    const worker = createAuctionWorkerCycle(payload, {
      batchSize: 1,
      delayedThresholdMs: 60_000,
      repeatedFailureThreshold: 1,
      alertWebhookUrl: 'https://alerts.example.test/hook',
      fetchFn: (async (url: string | URL | Request, init?: RequestInit) => {
        webhookCalls.push({ url: String(url), body: String(init?.body ?? '') })
        return new Response('ok', { status: 200 })
      }) as typeof fetch,
    })

    // First cycle: brokenAuction fails and enters backoff, while goodAuction1 and goodAuction2 MUST still settle!
    const cycle1 = await worker.runCycle()
    expect(cycle1.failedIds).toContain(brokenAuction.id)
    expect(cycle1.settledIds).toContain(goodAuction1.id)
    expect(cycle1.settledIds).toContain(goodAuction2.id)
    expect(cycle1.delayedCount).toBeGreaterThanOrEqual(1)
    expect(cycle1.oldestDelaySeconds).toBeGreaterThanOrEqual(200)
    expect(webhookCalls.length).toBeGreaterThanOrEqual(1)

    // With skipIds passed directly, settleDueAuctions with limit=1 must not return brokenAuction
    const skipResult = await settleDueAuctions(payload, {
      skipIds: new Set([brokenAuction.id]),
      batchSize: 1,
      delayedThresholdMs: 60_000,
      processNotifications: false,
    })
    expect(skipResult.failedIds).not.toContain(brokenAuction.id)
    expect(skipResult.delayedCount).toBeGreaterThanOrEqual(1)

    // Restore product inventory and run settleAuction cleanly so afterAll cleanup works smoothly
    await execSQL(
      sql`UPDATE products SET inventory = 1, availability = 'available' WHERE id = ${prodBroken.id}`,
    )
    const recoveredOrder = await settleAuction(payload, brokenAuction.id, { sendEmails: false })
    expect(recoveredOrder).toBeTruthy()
    if (recoveredOrder) orderIds.push(recoveredOrder.id)
  })

  it('persists shared rate limit counters in Postgres across independent limiter instances', async () => {
    const key = `int-shared:${crypto.randomUUID()}`
    const limiterA = createRateLimiter()
    const limiterB = createRateLimiter()
    try {
      const first = await checkSharedRateLimit(payload, limiterA, key, 2, 30_000)
      const second = await checkSharedRateLimit(payload, limiterB, key, 2, 30_000)
      const third = await checkSharedRateLimit(payload, limiterA, key, 2, 30_000)

      expect(first.allowed).toBe(true)
      expect(second.allowed).toBe(true)
      expect(second.remaining).toBe(0)
      expect(third.allowed).toBe(false)
      expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1)
    } finally {
      await resetSharedRateLimit(payload, key)
    }
  })
})
