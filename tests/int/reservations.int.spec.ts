import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { requestOrder } from '@/endpoints/requestOrder'
import { expireStaleReservations } from '@/lib/expireReservations'
import { effectiveInventory, formatAnimalAge } from '@/lib/livestock'
import config from '@/payload.config'

let payload: Payload
const createdOrderIds: number[] = []
const createdCartIds: number[] = []
const createdProductIds: number[] = []
const createdVariantIds: number[] = []
const createdHerdIds: number[] = []
const createdOptionIds: number[] = []
const createdTypeIds: number[] = []

async function callRequestOrder(body: Record<string, unknown>) {
  const req = {
    json: async () => body,
    user: null,
    query: {},
    payload,
  }
  return requestOrder.handler(req as unknown as Parameters<typeof requestOrder.handler>[0])
}

describe('Livestock catalog, shared herd inventory, and reservation concurrency', () => {
  beforeAll(async () => {
    payload = await getPayload({ config })
  })

  afterAll(async () => {
    for (const id of createdOrderIds) {
      await payload.delete({ collection: 'orders', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdCartIds) {
      await payload.delete({ collection: 'carts', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdVariantIds) {
      await payload.delete({ collection: 'variants', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdProductIds) {
      await payload.delete({ collection: 'products', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdOptionIds) {
      await payload
        .delete({ collection: 'variantOptions', id, overrideAccess: true })
        .catch(() => {})
    }
    for (const id of createdTypeIds) {
      await payload
        .delete({ collection: 'variantTypes', id, overrideAccess: true })
        .catch(() => {})
    }
    for (const id of createdHerdIds) {
      await payload.delete({ collection: 'herdGroups', id, overrideAccess: true }).catch(() => {})
    }
  })

  it('computes animal age in Portuguese from birthDate and falls back to ageMonths', () => {
    const now = new Date('2026-12-18T12:00:00Z')
    expect(formatAnimalAge('2026-04-18T00:00:00Z', null, now)).toBe('8 meses')
    expect(formatAnimalAge('2025-08-18T00:00:00Z', null, now)).toBe('1 ano e 4 meses')
    expect(formatAnimalAge('2024-12-18T00:00:00Z', null, now)).toBe('2 anos')
    expect(formatAnimalAge(null, 15, now)).toBe('1 ano e 3 meses')
    expect(effectiveInventory({ inventory: 10, headCount: 1 }, 3)).toBe(3)
    expect(effectiveInventory({ inventory: 5, headCount: 10 }, 12)).toBe(1)
  })

  it('deducts shared herd inventory across lot and individual variants', async () => {
    const suffix = Date.now()
    const herd = await payload.create({
      collection: 'herdGroups',
      data: { name: `Rebanho Teste ${suffix}`, totalHeads: 12 },
      overrideAccess: true,
    })
    createdHerdIds.push(herd.id)

    const vType = await payload.create({
      collection: 'variantTypes',
      data: { name: `mod-${suffix}`, label: `Modalidade ${suffix}` },
      overrideAccess: true,
    })
    createdTypeIds.push(vType.id)

    const indOpt = await payload.create({
      collection: 'variantOptions',
      data: { label: 'Individual', value: `ind-${suffix}`, variantType: vType.id },
      overrideAccess: true,
    })
    const lot10Opt = await payload.create({
      collection: 'variantOptions',
      data: { label: 'Lote 10', value: `lote10-${suffix}`, variantType: vType.id },
      overrideAccess: true,
    })
    createdOptionIds.push(indOpt.id, lot10Opt.id)

    const product = await payload.create({
      collection: 'products',
      data: {
        title: `Cordeiros Compartilhados ${suffix}`,
        slug: `cordeiros-compartilhados-${suffix}`,
        _status: 'published',
        enableVariants: true,
        variantTypes: [vType.id],
        herdGroup: herd.id,
        headCount: 1,
      },
      overrideAccess: true,
    })
    createdProductIds.push(product.id)

    const indVariant = await payload.create({
      collection: 'variants',
      data: {
        product: product.id,
        options: [indOpt.id],
        priceInBRLEnabled: true,
        priceInBRL: 100000,
        inventory: 12,
        headCount: 1,
        _status: 'published',
      },
      overrideAccess: true,
    })
    const lot10Variant = await payload.create({
      collection: 'variants',
      data: {
        product: product.id,
        options: [lot10Opt.id],
        priceInBRLEnabled: true,
        priceInBRL: 900000,
        inventory: 2,
        headCount: 10,
        _status: 'published',
      },
      overrideAccess: true,
    })
    createdVariantIds.push(indVariant.id, lot10Variant.id)

    // Order 1x lot of 10 -> herd goes from 12 to 2
    const cart1 = await payload.create({
      collection: 'carts',
      data: {
        currency: 'BRL',
        subtotal: 900000,
        items: [{ product: product.id, variant: lot10Variant.id, quantity: 1 }],
      },
      overrideAccess: true,
    })
    createdCartIds.push(cart1.id)

    const res1 = await callRequestOrder({
      name: 'Comprador Lote',
      email: 'lote@example.com',
      cartID: cart1.id,
      updatedAt: cart1.updatedAt,
      amount: 900000,
      secret: cart1.secret,
    })
    expect(res1.status).toBe(200)
    const data1 = (await res1.json()) as { id: number }
    createdOrderIds.push(data1.id)

    const herdAfter = await payload.findByID({
      collection: 'herdGroups',
      id: herd.id,
      overrideAccess: true,
    })
    expect(herdAfter.totalHeads).toBe(2)

    // Order 3x individual -> must fail since only 2 heads remain in shared herd
    const cart2 = await payload.create({
      collection: 'carts',
      data: {
        currency: 'BRL',
        subtotal: 300000,
        items: [{ product: product.id, variant: indVariant.id, quantity: 3 }],
      },
      overrideAccess: true,
    })
    createdCartIds.push(cart2.id)

    const res2 = await callRequestOrder({
      name: 'Comprador Excedente',
      email: 'excedente@example.com',
      cartID: cart2.id,
      updatedAt: cart2.updatedAt,
      amount: 300000,
      secret: cart2.secret,
    })
    expect([400, 409]).toContain(res2.status)
  })

  it('prevents concurrent purchase of the last single animal and restores on cancellation', async () => {
    const suffix = Date.now()
    const product = await payload.create({
      collection: 'products',
      data: {
        title: `Carneiro Único ${suffix}`,
        slug: `carneiro-unico-${suffix}`,
        _status: 'published',
        priceInBRLEnabled: true,
        priceInBRL: 500000,
        inventory: 1,
        availability: 'available',
      },
      overrideAccess: true,
    })
    createdProductIds.push(product.id)

    const [cartA, cartB] = await Promise.all([
      payload.create({
        collection: 'carts',
        data: {
          currency: 'BRL',
          subtotal: 500000,
          items: [{ product: product.id, quantity: 1 }],
        },
        overrideAccess: true,
      }),
      payload.create({
        collection: 'carts',
        data: {
          currency: 'BRL',
          subtotal: 500000,
          items: [{ product: product.id, quantity: 1 }],
        },
        overrideAccess: true,
      }),
    ])
    createdCartIds.push(cartA.id, cartB.id)

    const [resA, resB] = await Promise.all([
      callRequestOrder({
        name: 'Buyer A',
        email: 'a@example.com',
        cartID: cartA.id,
        updatedAt: cartA.updatedAt,
        amount: 500000,
        secret: cartA.secret,
      }),
      callRequestOrder({
        name: 'Buyer B',
        email: 'b@example.com',
        cartID: cartB.id,
        updatedAt: cartB.updatedAt,
        amount: 500000,
        secret: cartB.secret,
      }),
    ])

    const statuses = [resA.status, resB.status].sort()
    expect(statuses).toStrictEqual([200, 409])

    const winnerRes = resA.status === 200 ? resA : resB
    const winner = (await winnerRes.json()) as { id: number }
    createdOrderIds.push(winner.id)

    const reservedProduct = await payload.findByID({
      collection: 'products',
      id: product.id,
      overrideAccess: true,
    })
    expect(reservedProduct.inventory).toBe(0)
    expect(reservedProduct.availability).toBe('reserved')

    // Cancel order -> restores stock idempotently
    await payload.update({
      collection: 'orders',
      id: winner.id,
      data: { status: 'cancelled' },
      overrideAccess: true,
    })

    const restoredProduct = await payload.findByID({
      collection: 'products',
      id: product.id,
      overrideAccess: true,
    })
    expect(restoredProduct.inventory).toBe(1)
    expect(restoredProduct.availability).toBe('available')

    // Updating cancelled order again must NOT double-restore inventory
    await payload.update({
      collection: 'orders',
      id: winner.id,
      data: { freightNotes: 'Sem double restore' },
      overrideAccess: true,
    })
    const stillOne = await payload.findByID({
      collection: 'products',
      id: product.id,
      overrideAccess: true,
    })
    expect(stillOne.inventory).toBe(1)
  })

  it('expires unpaid stale reservations while sparing depositPaid orders, and marks completed 0-stock animals as sold', async () => {
    const suffix = Date.now()
    const [expiredAnimal, paidAnimal] = await Promise.all([
      payload.create({
        collection: 'products',
        data: {
          title: `Animal Expiração ${suffix}`,
          slug: `animal-expiracao-${suffix}`,
          _status: 'published',
          priceInBRLEnabled: true,
          priceInBRL: 300000,
          inventory: 0,
          availability: 'reserved',
        },
        overrideAccess: true,
      }),
      payload.create({
        collection: 'products',
        data: {
          title: `Animal Sinal Pago ${suffix}`,
          slug: `animal-sinal-pago-${suffix}`,
          _status: 'published',
          priceInBRLEnabled: true,
          priceInBRL: 400000,
          inventory: 0,
          availability: 'reserved',
        },
        overrideAccess: true,
      }),
    ])
    createdProductIds.push(expiredAnimal.id, paidAnimal.id)

    const pastIso = new Date(Date.now() - 60_000).toISOString()

    const [expiredOrder, paidOrder] = await Promise.all([
      payload.create({
        collection: 'orders',
        data: {
          buyerName: 'Expired Guest',
          customerEmail: 'expired@example.com',
          amount: 300000,
          currency: 'BRL',
          status: 'pending',
          depositPaid: false,
          stockDeducted: true,
          reservationExpiresAt: pastIso,
          items: [{ product: expiredAnimal.id, quantity: 1 }],
          checkoutKey: `exp-${suffix}`,
        },
        overrideAccess: true,
      }),
      payload.create({
        collection: 'orders',
        data: {
          buyerName: 'Paid Guest',
          customerEmail: 'paid@example.com',
          amount: 400000,
          currency: 'BRL',
          status: 'reserved',
          depositPaid: true,
          stockDeducted: true,
          reservationExpiresAt: pastIso,
          items: [{ product: paidAnimal.id, quantity: 1 }],
          checkoutKey: `paid-${suffix}`,
        },
        overrideAccess: true,
      }),
    ])
    createdOrderIds.push(expiredOrder.id, paidOrder.id)

    const result = await expireStaleReservations(payload)
    expect(result.orderIds).toContain(expiredOrder.id)
    expect(result.orderIds).not.toContain(paidOrder.id)

    const expiredAnimalAfter = await payload.findByID({
      collection: 'products',
      id: expiredAnimal.id,
      overrideAccess: true,
    })
    expect(expiredAnimalAfter.inventory).toBe(1)
    expect(expiredAnimalAfter.availability).toBe('available')

    // Completing paid order marks 0-inventory animal as sold with soldAt set
    await payload.update({
      collection: 'orders',
      id: paidOrder.id,
      data: { status: 'completed' },
      overrideAccess: true,
    })

    const paidAnimalAfter = await payload.findByID({
      collection: 'products',
      id: paidAnimal.id,
      overrideAccess: true,
    })
    expect(paidAnimalAfter.availability).toBe('sold')
    expect(paidAnimalAfter.soldAt).toBeTruthy()
  })
})
