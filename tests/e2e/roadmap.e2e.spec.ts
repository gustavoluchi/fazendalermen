import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'

const AVAILABLE_SLUG = 'e2e-roadmap-carneiro'
const AVAILABLE_TITLE = 'Carneiro Texel Roadmap E2E'
const SOLD_SLUG = 'e2e-roadmap-vendido'
const SOLD_TITLE = 'Touro Angus Vendido E2E'

test.describe('Fazenda Lermen — Roadmap Features E2E', () => {
  const createdProductIds: number[] = []
  const createdOrderIds: number[] = []

  test.beforeAll(async () => {
    const payload = await getPayload({ config })

    await payload.delete({
      collection: 'products',
      where: { slug: { in: [AVAILABLE_SLUG, SOLD_SLUG] } },
      overrideAccess: true,
    })

    const available = await payload.create({
      collection: 'products',
      data: {
        title: AVAILABLE_TITLE,
        slug: AVAILABLE_SLUG,
        _status: 'published',
        priceInBRLEnabled: true,
        priceInBRL: 680000, // R$ 6.800,00
        inventory: 2,
        availability: 'available',
        featured: true,
        negotiablePrice: true,
        livestock: {
          breed: 'texel',
          affix: 'REAL',
          animalCategory: 'carneiro-reprodutor',
          tattoo: 'REAL 901',
          sex: 'macho',
          birthDate: '2025-06-18T00:00:00.000Z',
          sire: 'REAL 100',
          dam: 'REAL 200',
          averageWeightKg: 95,
        },
      },
      overrideAccess: true,
    })
    createdProductIds.push(available.id)

    const sold = await payload.create({
      collection: 'products',
      data: {
        title: SOLD_TITLE,
        slug: SOLD_SLUG,
        _status: 'published',
        priceInBRLEnabled: true,
        priceInBRL: 500000,
        inventory: 0,
        availability: 'sold',
      },
      overrideAccess: true,
    })
    createdProductIds.push(sold.id)
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })

    for (const id of createdOrderIds) {
      await payload.delete({ collection: 'orders', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdProductIds) {
      await payload.delete({ collection: 'products', id, overrideAccess: true }).catch(() => {})
    }
  })

  test('displays livestock specs, computed age, WhatsApp CTA, sold state, and shop filters', async ({
    page,
  }) => {
    await page.goto(`/produtos/${AVAILABLE_SLUG}`)
    await expect(page.getByRole('heading', { name: AVAILABLE_TITLE })).toBeVisible()
    await expect(page.getByText('Macho')).toBeVisible()
    await expect(page.getByText('REAL 100')).toBeVisible()
    await expect(page.getByText('REAL 200')).toBeVisible()
    await expect(page.getByText(/Preço negociável pelo WhatsApp/i)).toBeVisible()
    await expect(page.getByText(/1 ano/i)).toBeVisible()

    const whatsappCta = page.getByRole('link', { name: 'Falar no WhatsApp' })
    await expect(whatsappCta).toBeVisible()
    const href = await whatsappCta.getAttribute('href')
    expect(href).toMatch(/^https:\/\/wa\.me\//)
    expect(decodeURIComponent(href ?? '')).toContain(AVAILABLE_TITLE)
    expect(decodeURIComponent(href ?? '')).toContain('6.800,00')

    await page.goto(`/produtos/${SOLD_SLUG}`)
    await expect(page.locator('p', { hasText: /^Vendido$/ })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Adicionar ao carrinho' })).toBeDisabled()

    await page.goto('/loja?availability=sold')
    await expect(page.getByRole('link', { name: new RegExp(SOLD_TITLE) })).toBeVisible()

    await page.goto('/loja?featured=true')
    await expect(page.getByRole('link', { name: new RegExp(AVAILABLE_TITLE) })).toBeVisible()
  })

  test('browses the mobile catalog and clears an unsuccessful search', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/loja?q=Roadmap')
    const main = page.getByRole('main')
    await expect(main.getByRole('heading', { name: 'Loja', exact: true })).toBeVisible()
    await expect(main.getByRole('link', { name: new RegExp(AVAILABLE_TITLE) })).toBeInViewport()
    await expect(main.getByLabel('Disponibilidade')).toBeHidden()

    const filters = main.getByText('Filtros e ordenação', { exact: true })
    await filters.click()
    await main.getByLabel('Disponibilidade').selectOption('available')
    await expect(page).toHaveURL(/[?&]availability=available/)
    await main.getByLabel('Ordenar por').selectOption('-createdAt')
    await expect(page).toHaveURL(/[?&]sort=-createdAt/)
    await expect(main.getByText('Disponíveis · Mais recentes')).toBeVisible()
    await filters.click()

    const search = main.getByRole('textbox', { name: 'Buscar produtos' })
    await search.fill('animal inexistente e2e')
    await main.getByRole('button', { name: 'Buscar', exact: true }).click()
    await expect(main.getByRole('status')).toContainText('Nenhum animal ou lote encontrado')
    await main.getByRole('link', { name: 'Limpar busca' }).click()

    await expect(search).toHaveValue('')
    await expect(page).toHaveURL(/[?&]availability=available/)
    await expect(page).toHaveURL(/[?&]sort=-createdAt/)
    await expect(main.getByRole('link', { name: new RegExp(AVAILABLE_TITLE) })).toBeVisible()
  })

  test('completes guest WhatsApp pending-order checkout and opens order detail page', async ({
    page,
  }) => {
    await page.goto(`/produtos/${AVAILABLE_SLUG}`)
    await page.getByRole('button', { name: 'Adicionar ao carrinho' }).click()
    await expect(page.getByText('Item adicionado ao carrinho.')).toBeVisible()

    await page.getByRole('button', { name: 'Carrinho', exact: true }).click()
    const cart = page.getByRole('dialog', { name: 'Meu carrinho' })
    await expect(cart.getByText(/A fazenda precisa aprovar o pedido/)).toBeVisible()
    await cart.getByRole('link', { name: 'Solicitar pedido' }).click()
    await expect(page.getByRole('heading', { name: 'Solicitar pedido' })).toBeVisible()
    const foreground = await page.locator('body').evaluate((body) => getComputedStyle(body).color)
    for (const label of ['Nome', 'E-mail', 'Celular com DDD']) {
      await expect(page.locator('label').filter({ hasText: new RegExp(`^${label}$`) })).toHaveCSS(
        'color',
        foreground,
      )
    }
    await page.getByLabel('Nome', { exact: true }).fill('Comprador E2E Roadmap')
    await page.getByLabel('Celular com DDD').fill('(51) 91234-5678')

    // Intercept popup window so Playwright keeps focus cleanly on confirmation page
    await page.evaluate(() => {
      window.open = () => null
    })

    await page.getByRole('button', { name: 'Solicitar pedido e abrir WhatsApp' }).click()

    const confirmationHeading = page.getByRole('heading', {
      name: /Pedido #\d+ pendente de aprovação/i,
    })
    await expect(confirmationHeading).toBeVisible()
    const headingText = (await confirmationHeading.textContent()) ?? ''
    const match = headingText.match(/#(\d+)/)
    if (match?.[1]) {
      createdOrderIds.push(Number(match[1]))
    }

    await expect(page.getByRole('link', { name: 'Abrir WhatsApp' })).toBeVisible()
    await page.getByRole('link', { name: 'Ver pedido' }).click()

    await expect(page).toHaveURL(/\/pedidos\/\d+/)
    await expect(page.getByText('Pendente de aprovação')).toBeVisible()
    await expect(page.getByText('Reserva válida até')).toBeVisible()
  })

  test('renders help and legal pages with footer navigation', async ({ page }) => {
    await page.goto('/como-comprar')
    await expect(page.getByRole('heading', { name: 'Como comprar' })).toBeVisible()

    await page.getByRole('contentinfo').getByRole('link', { name: 'Perguntas frequentes' }).click()
    await expect(page).toHaveURL(/\/perguntas-frequentes/)
    await expect(page.getByRole('heading', { name: 'Perguntas frequentes' })).toBeVisible()
    await page.getByRole('button', { name: /O frete está incluído/i }).click()
    await expect(page.getByText(/frete é por conta do comprador/i)).toBeVisible()

    await page.getByRole('contentinfo').getByRole('link', { name: 'Termos e condições' }).click()
    await expect(page).toHaveURL(/\/termos-e-condicoes/)
    await expect(page.getByRole('heading', { name: 'Termos e condições' })).toBeVisible()

    await page
      .getByRole('contentinfo')
      .getByRole('link', { name: 'Política de privacidade' })
      .click()
    await expect(page).toHaveURL(/\/politica-de-privacidade/)
    await expect(page.getByRole('heading', { name: /LGPD/i })).toBeVisible()
  })

  test('exposes robots.txt, sitemap.xml, security headers, and RFC 8414 MCP discovery', async ({
    request,
  }) => {
    const robotsRes = await request.get('/robots.txt')
    expect(robotsRes.status()).toBe(200)
    const robotsText = await robotsRes.text()
    expect(robotsText).toContain('Disallow: /minha-conta')
    expect(robotsText).toContain('Sitemap:')

    const sitemapRes = await request.get('/sitemap.xml')
    expect(sitemapRes.status()).toBe(200)
    const sitemapText = await sitemapRes.text()
    expect(sitemapText).toContain('<urlset')
    expect(sitemapText).toContain('/loja')
    expect(sitemapText).toContain('/como-comprar')

    const discoveryRes = await request.get('/.well-known/oauth-authorization-server/api/auth')
    expect(discoveryRes.status()).toBe(200)
    const discovery = (await discoveryRes.json()) as Record<string, unknown>
    expect(discovery.authorization_endpoint).toBeTruthy()
    expect(discovery.token_endpoint).toBeTruthy()
    expect(discovery.client_id_metadata_document_supported).toBe(true)
    expect(discovery.registration_endpoint).toBeUndefined()

    const homeRes = await request.get('/')
    expect(homeRes.status()).toBe(200)
    const headers = homeRes.headers()
    expect(headers['x-content-type-options']).toBe('nosniff')
    expect(headers['x-frame-options']).toBe('SAMEORIGIN')
    expect(headers['x-powered-by']).toBeUndefined()
  })
})
