import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import {
  processAuctionNotificationsEndpoint,
  retryAuctionNotificationsEndpoint,
  settleDueAuctionsEndpoint,
} from '@/endpoints/auction'
import { expireReservations } from '@/endpoints/expireReservations'
import { contactFormData } from '@/endpoints/seed/contact-form'
import type { User } from '@/payload-types'
import config from '@/payload.config'

let payload: Payload
let bootstrapAdminId: number | undefined
let customerA: User
let customerB: User
let orderAId: number
let orderBId: number
let addressAId: number
let addressBId: number
let draftProductId: number
let publishedProductId: number
let draftPageId: number
let publishedPageId: number
let formId: number
let submissionId: number

describe('Customer row-level isolation and admin endpoint guards', () => {
  beforeAll(async () => {
    payload = await getPayload({ config })
    const run = crypto.randomUUID()

    // A fresh database grants its first user the admin role.
    const bootstrapAdmin = await payload.create({
      collection: 'users',
      overrideAccess: true,
      data: {
        email: `iso-admin-${run}@example.com`,
        roles: ['admin'],
      },
    })
    bootstrapAdminId = bootstrapAdmin.id

    customerA = await payload.create({
      collection: 'users',
      overrideAccess: true,
      data: {
        email: `iso-a-${run}@example.com`,
        name: 'Cliente Isolamento A',
        roles: ['customer'],
      },
    })
    customerB = await payload.create({
      collection: 'users',
      overrideAccess: true,
      data: {
        email: `iso-b-${run}@example.com`,
        name: 'Cliente Isolamento B',
        roles: ['customer'],
      },
    })

    const orderA = await payload.create({
      collection: 'orders',
      overrideAccess: true,
      data: {
        customer: customerA.id,
        customerEmail: customerA.email,
        buyerName: customerA.name,
        amount: 100_000,
        currency: 'BRL',
        status: 'pending',
        checkoutKey: `iso-order-a-${run}`,
      },
    })
    orderAId = orderA.id

    const orderB = await payload.create({
      collection: 'orders',
      overrideAccess: true,
      data: {
        customer: customerB.id,
        customerEmail: customerB.email,
        buyerName: customerB.name,
        amount: 200_000,
        currency: 'BRL',
        status: 'pending',
        checkoutKey: `iso-order-b-${run}`,
      },
    })
    orderBId = orderB.id

    const addressA = await payload.create({
      collection: 'addresses',
      overrideAccess: true,
      data: {
        customer: customerA.id,
        firstName: 'Cliente',
        lastName: 'A',
        addressLine1: 'Rua A, 100',
        city: 'Porto Alegre',
        state: 'RS',
        postalCode: '90000-000',
        country: 'BR',
      },
    })
    addressAId = addressA.id

    const addressB = await payload.create({
      collection: 'addresses',
      overrideAccess: true,
      data: {
        customer: customerB.id,
        firstName: 'Cliente',
        lastName: 'B',
        addressLine1: 'Rua B, 200',
        city: 'Canoas',
        state: 'RS',
        postalCode: '92000-000',
        country: 'BR',
      },
    })
    addressBId = addressB.id

    const draftProduct = await payload.create({
      collection: 'products',
      overrideAccess: true,
      data: {
        title: `Produto Rascunho ${run}`,
        slug: `produto-rascunho-${run}`,
        _status: 'draft',
        inventory: 1,
      },
    })
    draftProductId = draftProduct.id

    const publishedProduct = await payload.create({
      collection: 'products',
      overrideAccess: true,
      data: {
        title: `Produto Publicado ${run}`,
        slug: `produto-publicado-${run}`,
        _status: 'published',
        inventory: 1,
      },
    })
    publishedProductId = publishedProduct.id

    const draftPage = await payload.create({
      collection: 'pages',
      draft: true,
      overrideAccess: true,
      context: { disableRevalidate: true },
      data: {
        title: `Página Rascunho ${run}`,
        slug: `pagina-rascunho-${run}`,
        _status: 'draft',
        hero: { type: 'none' },
      },
    })
    draftPageId = draftPage.id

    const publishedPage = await payload.create({
      collection: 'pages',
      overrideAccess: true,
      context: { disableRevalidate: true },
      data: {
        title: `Página Publicada ${run}`,
        slug: `pagina-publicada-${run}`,
        _status: 'published',
        hero: { type: 'none' },
        layout: [{ blockType: 'content', columns: [{ size: 'full' }] }],
      },
    })
    publishedPageId = publishedPage.id

    const form = await payload.create({
      collection: 'forms',
      overrideAccess: true,
      data: {
        ...contactFormData(),
        title: `Form Isolamento ${run}`,
      },
    })
    formId = form.id

    const submission = await payload.create({
      collection: 'form-submissions',
      overrideAccess: true,
      data: {
        form: form.id,
        submissionData: [{ field: 'email', value: 'lead@example.com' }],
      },
    })
    submissionId = submission.id
  })

  afterAll(async () => {
    const context = { disableRevalidate: true }
    await payload.delete({ collection: 'form-submissions', id: submissionId, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'forms', id: formId, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'pages', id: draftPageId, overrideAccess: true, context }).catch(() => undefined)
    await payload.delete({ collection: 'pages', id: publishedPageId, overrideAccess: true, context }).catch(() => undefined)
    await payload.delete({ collection: 'products', id: draftProductId, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'products', id: publishedProductId, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'addresses', id: addressAId, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'addresses', id: addressBId, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'orders', id: orderAId, overrideAccess: true }).catch(() => undefined)
    await payload.delete({ collection: 'orders', id: orderBId, overrideAccess: true }).catch(() => undefined)
    for (const id of [customerA?.id, customerB?.id, bootstrapAdminId]) {
      if (id !== undefined) {
        await payload.delete({ collection: 'users', id, overrideAccess: true }).catch(() => undefined)
      }
    }
  })

  it('isolates users records and prevents self privilege escalation', async () => {
    expect(customerA.roles).toStrictEqual(['customer'])
    const listA = await payload.find({
      collection: 'users',
      user: customerA,
      overrideAccess: false,
    })
    expect(listA.totalDocs).toBe(1)
    expect(listA.docs[0].id).toBe(customerA.id)

    await expect(
      payload.findByID({
        collection: 'users',
        id: customerB.id,
        user: customerA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'users',
        id: customerB.id,
        data: { name: 'Invasão' },
        user: customerA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    // Field-level access prevents escalating roles or marking emailVerified
    await payload.update({
      collection: 'users',
      id: customerA.id,
      data: { roles: ['admin'], emailVerified: true, name: 'Cliente A Atualizado' },
      user: customerA,
      overrideAccess: false,
    })

    const freshA = await payload.findByID({
      collection: 'users',
      id: customerA.id,
      overrideAccess: true,
    })
    expect(freshA.roles).toStrictEqual(['customer'])
    expect(freshA.emailVerified).toBe(false)
    expect(freshA.name).toBe('Cliente A Atualizado')
  })

  it('isolates orders and addresses between customers and anonymous visitors', async () => {
    const ordersA = await payload.find({
      collection: 'orders',
      user: customerA,
      overrideAccess: false,
    })
    expect(ordersA.docs.map((o) => o.id)).toStrictEqual([orderAId])

    await expect(
      payload.findByID({
        collection: 'orders',
        id: orderBId,
        user: customerA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'orders',
        id: orderBId,
        data: { status: 'cancelled' },
        user: customerA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.find({
        collection: 'orders',
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    const addressesA = await payload.find({
      collection: 'addresses',
      user: customerA,
      overrideAccess: false,
    })
    expect(addressesA.docs.map((a) => a.id)).toStrictEqual([addressAId])

    await expect(
      payload.findByID({
        collection: 'addresses',
        id: addressBId,
        user: customerA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()

    await expect(
      payload.update({
        collection: 'addresses',
        id: addressBId,
        data: { city: 'Hackeada' },
        user: customerA,
        overrideAccess: false,
      }),
    ).rejects.toThrow()
  })

  it('blocks customer and anonymous reads on admin-only collections and draft documents', async () => {
    const adminCollections = [
      'auctions',
      'auction-bids',
      'auction-approvals',
      'auction-notifications',
      'forms',
      'form-submissions',
    ] as const

    for (const collection of adminCollections) {
      await expect(
        payload.find({ collection, user: customerA, overrideAccess: false }),
      ).rejects.toThrow()
      await expect(
        payload.find({ collection, overrideAccess: false }),
      ).rejects.toThrow()
    }

    const customerProducts = await payload.find({
      collection: 'products',
      user: customerA,
      overrideAccess: false,
      where: { id: { in: [draftProductId, publishedProductId] } },
    })
    expect(customerProducts.docs.map((p) => p.id)).toStrictEqual([publishedProductId])

    const anonPages = await payload.find({
      collection: 'pages',
      overrideAccess: false,
      where: { id: { in: [draftPageId, publishedPageId] } },
    })
    expect(anonPages.docs.map((p) => p.id)).toStrictEqual([publishedPageId])
  })

  it('returns 403 on admin endpoints for anonymous and customer requests', async () => {
    const endpoints = [
      expireReservations,
      settleDueAuctionsEndpoint,
      processAuctionNotificationsEndpoint,
      retryAuctionNotificationsEndpoint,
    ]

    for (const endpoint of endpoints) {
      for (const user of [null, customerA]) {
        const res = await endpoint.handler({
          user,
          payload,
        } as unknown as Parameters<typeof endpoint.handler>[0])
        expect(res.status).toBe(403)
      }
    }
  })
})
