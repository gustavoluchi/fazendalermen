import { sql } from '@payloadcms/db-postgres'
import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'
import { auctionTransaction, transactionSession } from '../../src/lib/auctions/transaction'
import { getBetterAuth } from '../../src/lib/mcp/auth'
import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { cleanupTestUser, deleteUserByEmail, seedTestUser, testUser } from '../helpers/seedUser'

test.describe('Product improvements E2E', () => {
  const runId = crypto.randomUUID().slice(0, 8)
  const createdProductIds: number[] = []
  let auctionProductId: number | null = null
  let auctionId: number | null = null
  let pendingOrderId: number | null = null
  let buyerEmail = ''
  const buyerPassword = 'Buyer-Password-2026!'
  const specialTattoo = `E2E-TAT-${runId.toUpperCase()}`
  const specialSlug = `e2e-angus-${runId}`
  const auctionSlug = `e2e-leilao-card-${runId}`
  const auctionTitle = `Lote Leilão Card ${runId}`

  test.beforeAll(async () => {
    const payload = await getPayload({ config })

    // Create 12 standard published products so pagination (>12) triggers
    for (let i = 1; i <= 12; i += 1) {
      const slug = `e2e-pag-${runId}-${String(i).padStart(2, '0')}`
      const doc = await payload.create({
        collection: 'products',
        data: {
          title: `AAA E2E Paginação ${runId} #${String(i).padStart(2, '0')}`,
          slug,
          inventory: 3,
          _status: 'published',
          priceInBRLEnabled: true,
          priceInBRL: 100_000 + i * 1_000,
          livestock: {
            breed: 'texel',
            sex: 'femea',
          },
        },
        overrideAccess: true,
      })
      createdProductIds.push(doc.id)
    }

    // Create 1 special product with tattoo, angus/macho, and YouTube external video
    const special = await payload.create({
      collection: 'products',
      data: {
        title: `Touro Angus E2E ${runId}`,
        slug: specialSlug,
        inventory: 1,
        _status: 'published',
        priceInBRLEnabled: true,
        priceInBRL: 1_500_000,
        livestock: {
          breed: 'angus',
          affix: 'Fazenda Lermen',
          sex: 'macho',
          tattoo: specialTattoo,
          averageWeightKg: 720,
          videos: [
            {
              title: 'Vídeo de avaliação',
              externalUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            },
          ],
        },
      },
      overrideAccess: true,
    })
    createdProductIds.push(special.id)

    // Create 1 auction-only product with an open auction
    const auctionProduct = await payload.create({
      collection: 'products',
      data: {
        title: auctionTitle,
        slug: auctionSlug,
        inventory: 1,
        availability: 'available',
        _status: 'published',
        priceInBRLEnabled: true,
        priceInBRL: 200_000,
      },
      overrideAccess: true,
    })
    auctionProductId = auctionProduct.id

    const auction = await payload.create({
      collection: 'auctions',
      data: {
        product: auctionProduct.id,
        status: 'scheduled',
        startsAt: new Date(Date.now() - 60_000).toISOString(),
        endsAt: new Date(Date.now() + 30 * 60_000).toISOString(),
        openingBid: 200_000,
        increment: 10_000,
      },
      overrideAccess: true,
    })
    auctionId = auction.id

    // Create an approved buyer account via Better Auth
    buyerEmail = `e2e-buyer-${runId}@example.com`
    const auth = getBetterAuth(payload)
    await auth.api.signUpEmail({
      body: {
        email: buyerEmail,
        name: `Comprador E2E ${runId}`,
        password: buyerPassword,
      },
    })
    const buyer = (
      await payload.find({
        collection: 'users',
        where: { email: { equals: buyerEmail } },
        limit: 1,
        overrideAccess: true,
      })
    ).docs[0]
    if (!buyer) throw new Error('Failed to create E2E buyer')
    await payload.update({
      collection: 'users',
      id: buyer.id,
      data: {
        phone: '51999998888',
        emailVerified: true,
        roles: ['customer'],
      },
      overrideAccess: true,
    })
    await payload.create({
      collection: 'auction-approvals',
      data: {
        buyer: buyer.id,
        status: 'approved',
      },
      overrideAccess: true,
    })

    // Create 1 pending order with phone so Admin Operational Inbox shows it + WhatsApp link
    const order = await payload.create({
      collection: 'orders',
      data: {
        currency: 'BRL',
        amount: 350_000,
        status: 'pending',
        buyerName: `Cliente Inbox ${runId}`,
        buyerPhone: '51999997777',
        reservationExpiresAt: new Date(Date.now() + 12 * 60 * 60 * 1000).toISOString(),
      },
      overrideAccess: true,
    })
    pendingOrderId = order.id

    await seedTestUser()
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })

    if (pendingOrderId) {
      await payload.delete({
        collection: 'orders',
        id: pendingOrderId,
        overrideAccess: true,
      })
    }

    if (auctionId || auctionProductId) {
      await auctionTransaction(payload, async (req) => {
        const db = await transactionSession(payload, req.transactionID)
        if (auctionId) {
          await db.execute(sql`DELETE FROM auction_notifications WHERE auction_id = ${auctionId}`)
          await db.execute(sql`DELETE FROM auction_bids WHERE auction_id = ${auctionId}`)
          await db.execute(sql`DELETE FROM auctions WHERE id = ${auctionId}`)
        }
        if (auctionProductId) {
          await db.execute(
            sql`UPDATE products SET auction_only = false WHERE id = ${auctionProductId}`,
          )
        }
      })
    }

    if (auctionProductId) {
      await payload.delete({
        collection: 'products',
        id: auctionProductId,
        overrideAccess: true,
      })
    }

    for (const id of createdProductIds) {
      await payload.delete({
        collection: 'products',
        id,
        overrideAccess: true,
      })
    }

    if (buyerEmail) {
      const buyer = (
        await payload.find({
          collection: 'users',
          where: { email: { equals: buyerEmail } },
          limit: 1,
          overrideAccess: true,
        })
      ).docs[0]
      if (buyer) {
        await payload.delete({
          collection: 'auction-approvals',
          where: { buyer: { equals: buyer.id } },
          overrideAccess: true,
        })
      }
      await deleteUserByEmail(payload, buyerEmail)
    }

    await cleanupTestUser()
  })

  test('shop pagination, livestock filters, zootécnico search, and live auction card', async ({
    page,
  }) => {
    await page.goto('/loja')
    await expect(page.getByRole('status')).toContainText(/Exibindo 1–12 de \d+ resultados/)
    await expect(page.getByRole('navigation', { name: 'Paginação' })).toBeVisible()

    // Go to page 2
    await page.getByRole('link', { name: 'Ir para a próxima página' }).click()
    await expect(page).toHaveURL(/page=2/)
    await expect(page.getByRole('status')).toContainText(/Exibindo 13–/)

    // Filter by breed=angus and sex=macho
    await page.getByText('Filtros e ordenação').click()
    await page.getByLabel('Raça').selectOption('angus')
    await expect(page).toHaveURL(/breed=angus/)
    await expect(page).not.toHaveURL(/page=2/)
    await page.getByLabel('Sexo').selectOption('macho')
    await expect(page).toHaveURL(/sex=macho/)
    await expect(
      page.getByRole('link', { name: new RegExp(`Touro Angus E2E ${runId}`) }),
    ).toBeVisible()

    // Clear filters and search by tattoo
    await page.getByRole('link', { name: 'Limpar filtros' }).click()
    await expect(page).toHaveURL(/\/loja$/)
    await page.getByLabel('Buscar produtos').fill(specialTattoo)
    await page.getByRole('button', { name: 'Buscar' }).click()
    await expect(
      page.getByRole('link', { name: new RegExp(`Touro Angus E2E ${runId}`) }),
    ).toBeVisible()

    // Check live auction card info
    await page.goto(`/loja?auction=true&q=${encodeURIComponent(auctionTitle)}`)
    const card = page.getByRole('link', { name: new RegExp(auctionTitle) })
    await expect(card).toBeVisible()
    await expect(card).toContainText('Leilão aberto')
    await expect(card).toContainText('Lance inicial')
  })

  test('inline YouTube embed and dynamic WhatsApp OpenGraph image', async ({ page, request }) => {
    await page.goto(`/produtos/${specialSlug}`)
    const iframe = page.locator('iframe[src*="youtube-nocookie.com/embed/dQw4w9WgXcQ"]')
    await expect(iframe).toBeVisible()

    const ogMetas = await page
      .locator('meta[property="og:image"][content*="opengraph-image"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute('content')).filter(Boolean))
    expect(ogMetas.length).toBeGreaterThanOrEqual(1)
    const ogUrl = ogMetas[0]
    if (!ogUrl) throw new Error('Missing og:image content attribute')

    const ogResponse = await request.get(ogUrl)
    expect(ogResponse.status()).toBe(200)
    expect(ogResponse.headers()['content-type']).toContain('image/png')
  })

  test('buyer quick-bid button and Meus leilões page', async ({ page }) => {
    await page.goto('/entrar')
    await page.getByLabel('E-mail').fill(buyerEmail)
    await page.getByLabel('Senha').fill(buyerPassword)
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page).toHaveURL(/\/minha-conta/)
    await page.goto(`/produtos/${auctionSlug}`)

    await page.getByRole('button', { name: /\+1×/ }).click()
    await page.getByRole('button', { name: 'Confirmar lance' }).click()
    await expect(page.getByText('Seu lance está na frente.')).toBeVisible()

    await page.goto('/minha-conta/leiloes')
    await expect(page.getByRole('heading', { name: 'Meus leilões' })).toBeVisible()
    await expect(page.getByText('Habilitada para dar lances')).toBeVisible()
    await expect(page.getByText(auctionTitle)).toBeVisible()
    await expect(page.getByText('Você está na frente')).toBeVisible()
  })

  test('admin operational inbox shows pending order with WhatsApp link', async ({ page }) => {
    await login({ page, user: testUser })
    await page.goto('/admin')

    const inbox = page.getByRole('region', { name: 'Caixa de entrada operacional' })
    await expect(inbox).toBeVisible()
    await expect(inbox.getByText('Pedidos pendentes', { exact: true })).toBeVisible()
    await expect(inbox.getByText('Habilitações pendentes', { exact: true })).toBeVisible()
    await expect(inbox.getByText('Reservas expirando (24h)', { exact: true })).toBeVisible()
    const pendingRow = inbox.getByRole('listitem').filter({ hasText: `Cliente Inbox ${runId}` })
    await expect(pendingRow).toBeVisible()
    await expect(pendingRow.getByRole('link', { name: 'WhatsApp' })).toHaveAttribute(
      'href',
      /wa\.me\/5551999997777/,
    )
  })
})
