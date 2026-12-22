import { sql } from '@payloadcms/db-postgres'
import { expect, type Page, test } from '@playwright/test'
import { getPayload } from 'payload'

import { auctionTransaction, transactionSession } from '../../src/lib/auctions/transaction'
import { getBetterAuth } from '../../src/lib/mcp/auth'
import config from '../../src/payload.config'
import { deleteUserByEmail } from '../helpers/seedUser'

const GA_ID = 'G-787S9H9HV7'
const CONSENT_STORAGE_KEY = 'fazendalermen_cookie_consent'

async function readDataLayer(page: Page): Promise<unknown[]> {
  return page.evaluate(() => {
    const dl = (window as unknown as { dataLayer?: unknown[] }).dataLayer ?? []
    return dl.map((entry) => {
      if (
        Array.isArray(entry) ||
        (entry !== null &&
          typeof entry === 'object' &&
          'length' in entry &&
          typeof (entry as { length: unknown }).length === 'number')
      ) {
        return Array.from(entry as ArrayLike<unknown>)
      }
      return entry
    })
  })
}

function findCommand(dataLayer: unknown[], cmd: string, subcmd: string): unknown[] | undefined {
  return dataLayer.find(
    (entry): entry is unknown[] => Array.isArray(entry) && entry[0] === cmd && entry[1] === subcmd,
  )
}

function findCommandIndex(dataLayer: unknown[], cmd: string, subcmd: string): number {
  return dataLayer.findIndex(
    (entry) => Array.isArray(entry) && entry[0] === cmd && entry[1] === subcmd,
  )
}

test.describe('GA4 & LGPD Consent Mode v2', () => {
  test('loads gtag with default denied consent, records grant/deny updates, and tracks search events', async ({
    page,
  }) => {
    const gtagRequests: string[] = []

    await page.route('https://www.googletagmanager.com/gtag/js*', async (route) => {
      gtagRequests.push(route.request().url())
      await route.fulfill({
        status: 200,
        contentType: 'application/javascript',
        body: '/* stubbed gtag.js */',
      })
    })

    await page.route('https://*.google-analytics.com/**', async (route) => {
      await route.fulfill({ status: 204 })
    })

    await page.goto('/')

    await expect(
      page.locator(`script[src*="https://www.googletagmanager.com/gtag/js?id=${GA_ID}"]`),
    ).toHaveCount(1)
    await expect.poll(() => gtagRequests.some((url) => url.includes(`id=${GA_ID}`))).toBe(true)

    const initialDataLayer = await readDataLayer(page)
    const defaultConsentIndex = findCommandIndex(initialDataLayer, 'consent', 'default')
    const configIndex = findCommandIndex(initialDataLayer, 'config', GA_ID)

    expect(defaultConsentIndex).toBeGreaterThanOrEqual(0)
    expect(configIndex).toBeGreaterThan(defaultConsentIndex)
    expect(initialDataLayer[defaultConsentIndex]).toStrictEqual([
      'consent',
      'default',
      expect.objectContaining({
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      }),
    ])

    const banner = page.getByRole('complementary', { name: 'Preferências de cookies' })
    await expect(banner).toBeVisible()

    // Accept consent
    await banner.getByRole('button', { name: 'Aceitar' }).click()
    await expect(banner).toBeHidden()

    expect(await page.evaluate((key) => window.localStorage.getItem(key), CONSENT_STORAGE_KEY)).toBe(
      'granted',
    )

    const afterAccept = await readDataLayer(page)
    expect(findCommand(afterAccept, 'consent', 'update')).toStrictEqual([
      'consent',
      'update',
      {
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      },
    ])

    // Navigate to /loja and emit a real search event (client-side router push preserves dataLayer)
    await page.locator('.farm-nav').getByRole('link', { name: 'Loja' }).click()
    await expect(page).toHaveURL(/\/loja/)

    const searchInput = page.getByLabel('Buscar produtos')
    await expect(searchInput).toBeVisible()
    await searchInput.fill('Texel')
    await page.getByRole('button', { name: 'Buscar' }).click()
    await expect(page).toHaveURL(/\/loja\?q=Texel/)

    await expect
      .poll(async () => {
        const dl = await readDataLayer(page)
        return findCommand(dl, 'event', 'search')
      })
      .toStrictEqual(['event', 'search', { search_term: 'Texel' }])

    // Reloading with stored grant keeps banner hidden and sets default consent to granted
    await page.goto('/')
    await expect(banner).toBeHidden()
    const reloadedDataLayer = await readDataLayer(page)
    expect(findCommand(reloadedDataLayer, 'consent', 'default')).toStrictEqual([
      'consent',
      'default',
      expect.objectContaining({
        analytics_storage: 'granted',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      }),
    ])

    // Clearing localStorage and declining sets consent to denied
    await page.evaluate((key) => window.localStorage.removeItem(key), CONSENT_STORAGE_KEY)
    await page.reload()
    await expect(banner).toBeVisible()

    await banner.getByRole('button', { name: 'Recusar' }).click()
    await expect(banner).toBeHidden()
    expect(await page.evaluate((key) => window.localStorage.getItem(key), CONSENT_STORAGE_KEY)).toBe(
      'denied',
    )

    const afterDeny = await readDataLayer(page)
    expect(findCommand(afterDeny, 'consent', 'update')).toStrictEqual([
      'consent',
      'update',
      {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      },
    ])

    // Reopen cookie preferences from footer and switch back to granted
    await page.getByRole('button', { name: 'Gerenciar cookies' }).click()
    await expect(banner).toBeVisible()
    await expect(banner.getByText('Preferência atual: Recusado.')).toBeVisible()
    await banner.getByRole('button', { name: 'Aceitar' }).click()
    await expect(banner).toBeHidden()
    expect(await page.evaluate((key) => window.localStorage.getItem(key), CONSENT_STORAGE_KEY)).toBe(
      'granted',
    )
  })

  test('tracks auction approval request, place_bid, and sends gaClientId when consented', async ({
    page,
  }) => {
    const slug = `e2e-ga4-leilao-${crypto.randomUUID()}`
    const email = `${slug}@example.com`
    const password = 'Ga4-Leilao-Teste-2026!'
    const payload = await getPayload({ config })

    const product = await payload.create({
      collection: 'products',
      data: {
        title: 'Touro Angus GA4 E2E',
        slug,
        _status: 'published',
        inventory: 1,
        availability: 'available',
        priceInBRLEnabled: true,
        priceInBRL: 100_000,
      },
      overrideAccess: true,
    })

    const auction = await payload.create({
      collection: 'auctions',
      data: {
        product: product.id,
        status: 'scheduled',
        startsAt: new Date(Date.now() - 30_000).toISOString(),
        endsAt: new Date(Date.now() + 15 * 60_000).toISOString(),
        openingBid: 100_000,
        increment: 5_000,
      },
      overrideAccess: true,
    })

    const auth = getBetterAuth(payload)
    await auth.api.signUpEmail({
      body: {
        name: 'Comprador GA4',
        email,
        password,
      },
    })
    const buyer = (
      await payload.find({
        collection: 'users',
        where: { email: { equals: email } },
        limit: 1,
        overrideAccess: true,
      })
    ).docs[0]
    await payload.update({
      collection: 'users',
      id: buyer.id,
      data: { emailVerified: true },
      overrideAccess: true,
    })

    try {
      await page.route('https://www.googletagmanager.com/gtag/js*', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/javascript',
          body: '/* stubbed gtag.js */',
        })
      })
      await page.route('https://*.google-analytics.com/**', async (route) => {
        await route.fulfill({ status: 204 })
      })

      // Log in as customer via storefront login page
      await page.goto('/entrar')
      await page.getByLabel('E-mail').fill(email)
      await page.getByLabel('Senha', { exact: true }).fill(password)
      await page.getByRole('button', { name: 'Continuar' }).click()
      await expect(page).toHaveURL(/\/minha-conta|\/$/)

      // Grant consent and set a simulated _ga cookie
      await page.context().addCookies([
        {
          name: '_ga',
          value: 'GA1.1.1234567890.1700000000',
          url: new URL('/', page.url()).href,
        },
      ])
      await page.addInitScript(
        ({ key }) => {
          window.localStorage.setItem(key, 'granted')
        },
        { key: CONSENT_STORAGE_KEY },
      )

      // 1) Request auction approval
      await page.goto(`/habilitacao-leilao?lote=${encodeURIComponent(slug)}`)
      await page.getByLabel('Número de WhatsApp com DDD').fill('(51) 99999-1234')
      await page.getByRole('button', { name: 'Enviar solicitação' }).click()
      await expect(page.getByText('Sua solicitação está em análise.')).toBeVisible()

      await expect
        .poll(async () => {
          const dl = await readDataLayer(page)
          return findCommand(dl, 'event', 'auction_approval_requested')
        })
        .toStrictEqual(['event', 'auction_approval_requested', { lot_slug: slug }])

      // Approve buyer directly in DB so they can place a bid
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

      // 2) Capture outgoing /api/auction-action body when placing a bid
      let capturedBidBody: Record<string, unknown> | null = null
      await page.route('**/api/auction-action', async (route) => {
        const postData = route.request().postData()
        if (postData) {
          const parsed = JSON.parse(postData) as Record<string, unknown>
          if (parsed.action === 'bid') capturedBidBody = parsed
        }
        await route.continue()
      })

      await page.goto(`/produtos/${slug}`)
      await page.getByRole('button', { name: /Dar lance mínimo \(R\$\s*1\.000,00\)/ }).click()
      await expect(page.getByText(/Confirme seu lance de R\$\s*1\.000,00\./)).toBeVisible()
      await page.getByRole('button', { name: 'Confirmar lance' }).click()

      await expect(page.getByText('1 lance')).toBeVisible()
      expect(capturedBidBody).toMatchObject({
        action: 'bid',
        auction: auction.id,
        amount: 100_000,
        gaClientId: '1234567890.1700000000',
      })

      await expect
        .poll(async () => {
          const dl = await readDataLayer(page)
          return findCommand(dl, 'event', 'place_bid')
        })
        .toStrictEqual([
          'event',
          'place_bid',
          {
            auction_id: String(auction.id),
            item_id: String(product.id),
            item_name: 'Touro Angus GA4 E2E',
            currency: 'BRL',
            value: 1000,
          },
        ])
    } finally {
      await auctionTransaction(payload, async (req) => {
        const db = await transactionSession(payload, req.transactionID)
        await db.execute(sql`DELETE FROM auction_bids WHERE auction_id = ${auction.id}`)
      }).catch(() => undefined)
      await payload.delete({ collection: 'auctions', id: auction.id, overrideAccess: true }).catch(() => undefined)
      await payload.delete({ collection: 'auction-approvals', where: { buyer: { equals: buyer.id } }, overrideAccess: true }).catch(() => undefined)
      await payload.delete({ collection: 'products', id: product.id, overrideAccess: true }).catch(() => undefined)
      await deleteUserByEmail(payload, email)
    }
  })
})
