import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { settleDueAuctionsEndpoint } from '@/endpoints/auction'
import { productToGAItem } from '@/lib/analytics'
import { formatAuctionCountdown, parseBRLInput } from '@/lib/auctions/format'
import { auctionSnapshot, placeBid, requestApproval, settleAuction } from '@/lib/auctions/service'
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
})
