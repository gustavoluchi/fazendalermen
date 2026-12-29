import { expect, type Page, test } from '@playwright/test'

const consentKey = 'fazendalermen_cookie_consent'
const endpoint = '/api/browser-telemetry'

// biome-ignore lint/suspicious/noSkippedTests: This spec needs the production build and ingestion enabled.
test.skip(
  process.env.BROWSER_MONITORING_ENABLED !== 'true',
  'Run against a production build with browser monitoring enabled',
)

async function triggerError(page: Page, script: 'exception' | 'rejection' = 'exception') {
  await page.evaluate((source) => {
    if (source === 'rejection') {
      void Promise.reject(new RangeError('test-only sensitive value'))
    } else {
      setTimeout(() => {
        throw new TypeError('test-only sensitive value')
      }, 0)
    }
  }, script)
}

async function finalizeLCP(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        const observer = new PerformanceObserver(() => {
          observer.disconnect()
          resolve()
        })
        observer.observe({ type: 'largest-contentful-paint', buffered: true })
      }),
  )
  await page.mouse.click(20, 20)
}

async function setConsent(page: Page, surface: 'storefront' | 'admin', allow: boolean) {
  if (surface === 'admin') {
    const option = page.getByRole('checkbox', {
      name: 'Permitir cookies de análise e métricas de desempenho',
    })
    await option.setChecked(allow)
  } else {
    const banner = page.getByRole('complementary', { name: 'Preferências de cookies' })
    if (!(await banner.isVisible())) {
      await page.getByRole('button', { name: 'Gerenciar cookies' }).click()
    }
    await banner.getByRole('button', { name: allow ? 'Aceitar' : 'Recusar', exact: true }).click()
  }
}

for (const surface of ['storefront', 'admin'] as const) {
  test(`${surface} reports errors and respects shared analytics consent`, async ({
    page,
    context,
  }) => {
    const path = surface === 'storefront' ? '/loja' : '/admin/login'
    const route = surface === 'storefront' ? 'catalog' : 'admin'
    const reports: unknown[] = []
    page.on('request', (request) => {
      if (new URL(request.url()).pathname === endpoint && request.method() === 'POST') {
        reports.push(request.postDataJSON())
      }
    })

    await context.route('https://www.googletagmanager.com/**', (route) =>
      route.fulfill({ status: 200, contentType: 'application/javascript', body: '' }),
    )
    await page.goto(path)
    expect(await page.evaluate((key) => localStorage.getItem(key), consentKey)).toBeNull()

    const beforeConsent = page.waitForResponse(
      (response) => new URL(response.url()).pathname === endpoint,
    )
    await triggerError(page)
    const acceptedError = await beforeConsent
    expect(acceptedError.status()).toBe(204)
    const headers = await acceptedError.request().allHeaders()
    expect(headers).not.toHaveProperty('cookie')
    expect(headers).not.toHaveProperty('referer')
    expect(reports).toStrictEqual([
      { kind: 'error', source: 'exception', errorType: 'TypeError', route },
    ])

    await setConsent(page, surface, true)
    expect(await page.evaluate((key) => localStorage.getItem(key), consentKey)).toBe('granted')
    await page.reload()
    const observedLCP = page.waitForResponse((response) => {
      if (new URL(response.url()).pathname !== endpoint) return false
      return response.request().postDataJSON()?.metric === 'LCP'
    })
    await finalizeLCP(page)
    const lcp = await observedLCP
    expect(lcp.status()).toBe(204)
    expect(lcp.request().postDataJSON()).toMatchObject({ kind: 'vital', metric: 'LCP', route })
    expect(lcp.request().postDataJSON().value).toBeGreaterThan(0)

    const otherSurface = surface === 'storefront' ? 'admin' : 'storefront'
    const otherPage = await context.newPage()
    await otherPage.goto(otherSurface === 'storefront' ? '/loja' : '/admin/login')
    await setConsent(otherPage, otherSurface, false)
    expect(await page.evaluate((key) => localStorage.getItem(key), consentKey)).toBe('denied')
    await otherPage.close()
    await page.reload()
    reports.length = 0
    await finalizeLCP(page)

    const afterRevocation = page.waitForResponse(
      (response) => new URL(response.url()).pathname === endpoint,
    )
    await triggerError(page, 'rejection')
    expect((await afterRevocation).status()).toBe(204)
    expect(reports).toStrictEqual([
      { kind: 'error', source: 'rejection', errorType: 'RangeError', route },
    ])

    await page.route(`**${endpoint}`, (request) => request.abort())
    await triggerError(page)
    const nextAction =
      surface === 'storefront'
        ? page.locator('header').getByRole('link', { name: 'Loja', exact: true })
        : page.getByRole('button', { name: 'Esqueci minha senha' })
    await nextAction.click()
    const result =
      surface === 'storefront'
        ? page.locator('main')
        : page.getByRole('heading', { name: 'Redefinir senha' })
    await expect(result).toBeVisible()
  })
}
