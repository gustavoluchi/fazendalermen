import { expect, type Page, test } from '@playwright/test'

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
    expect(initialDataLayer[defaultConsentIndex]).toEqual([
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
    expect(findCommand(afterAccept, 'consent', 'update')).toEqual([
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
      .toEqual(['event', 'search', { search_term: 'Texel' }])

    // Reloading with stored grant keeps banner hidden and sets default consent to granted
    await page.goto('/')
    await expect(banner).toBeHidden()
    const reloadedDataLayer = await readDataLayer(page)
    expect(findCommand(reloadedDataLayer, 'consent', 'default')).toEqual([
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
    expect(findCommand(afterDeny, 'consent', 'update')).toEqual([
      'consent',
      'update',
      {
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      },
    ])
  })
})
