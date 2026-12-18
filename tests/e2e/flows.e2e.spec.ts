import { expect, test } from '@playwright/test'
import { getPayload } from 'payload'

import config from '../../src/payload.config.js'
import { deleteUserByEmail } from '../helpers/seedUser'

const TEST_PRODUCT_SLUG = 'e2e-cordeiro-texel-teste'
const TEST_PRODUCT_TITLE = 'Cordeiro Texel E2E Teste'

test.describe('Fazenda Lermen — Main User Flows', () => {
  let createdProductId: number | string | null = null
  const createdUserEmails: string[] = []

  test.beforeAll(async () => {
    const payload = await getPayload({ config })

    // Clean up any leftover E2E product from an interrupted run
    await payload.delete({
      collection: 'products',
      where: { slug: { equals: TEST_PRODUCT_SLUG } },
      overrideAccess: true,
    })

    const doc = await payload.create({
      collection: 'products',
      data: {
        title: TEST_PRODUCT_TITLE,
        slug: TEST_PRODUCT_SLUG,
        inventory: 10,
        _status: 'published',
        priceInBRLEnabled: true,
        priceInBRL: 150000, // R$ 1.500,00
      },
      overrideAccess: true,
    })

    createdProductId = doc.id
  })

  test.afterAll(async () => {
    const payload = await getPayload({ config })

    if (createdProductId) {
      await payload.delete({
        collection: 'products',
        id: createdProductId,
        overrideAccess: true,
      })
    }

    for (const email of createdUserEmails) {
      await deleteUserByEmail(payload, email)
    }
  })

  test('browse homepage, shop catalog, and product detail', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/Fazenda Lermen/i)

    await expect(page.getByRole('heading', { name: 'Um pedacinho do mundo que deu certo!' })).toBeVisible()
    await expect(
      page.getByText(
        'Empresa familiar administrada por Renato Lermen, tendo como foco a criação de gado puro de origem Angus e Red-Angus, ovinos Texel de afixo REAL e cavalo Crioulo de afixo GILAR. Agricultura: arroz e soja.',
      ),
    ).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Alguma dúvida?' })).toBeVisible()
    await page.locator('.farm-nav').getByRole('link', { name: 'Loja' }).click()
    await expect(page).toHaveURL(/\/loja/)

    await page.goto('/shop?q=Texel')
    await expect(page).toHaveURL(/\/loja\?q=Texel$/)

    const productLink = page.getByRole('link', { name: new RegExp(TEST_PRODUCT_TITLE) })
    await expect(productLink).toBeVisible()
    await productLink.click()

    await expect(page).toHaveURL(new RegExp(`/produtos/${TEST_PRODUCT_SLUG}`))
    await expect(page.getByRole('heading', { name: TEST_PRODUCT_TITLE })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Adicionar ao carrinho' })).toBeEnabled()
  })

  test('contact buttons on an existing farm page', async ({ page }) => {
    const payload = await getPayload({ config })
    const { docs } = await payload.find({ collection: 'media', limit: 1 })
    const image = docs[0]
    const context = { disableRevalidate: true }
    const fixture = await payload.create({
      collection: 'pages',
      context,
      data: {
        title: 'A Fazenda',
        slug: `e2e-contato-${Date.now()}`,
        _status: 'published',
        hero: {
          type: 'mediumImpact',
          media: image.id,
          links: ['Consultar disponibilidade', 'Agendar visita'].map((label) => ({
            link: { type: 'custom' as const, label, url: '/contato' },
          })),
        },
        layout: [{ blockType: 'mediaBlock', media: image.id }],
      },
    })
    try {
      await page.goto(`/${fixture.slug}`)
      const contact = page.getByRole('link', { name: 'Fale conosco', exact: true })
      await expect(contact).toBeVisible()
      await expect(page.getByText(/Agendar visita|Consultar disponibilidade/i)).toHaveCount(0)
      await contact.click()
      await expect(page).toHaveURL(/\/contato$/)
      const main = page.getByRole('main')
      for (const channel of [/E-mail/, /Telefone/, /WhatsApp/]) {
        await expect(main.getByRole('link', { name: channel })).toBeVisible()
      }
      await expect(main.getByText('Envie sua mensagem')).toHaveCount(0)
      await expect(main.locator('form')).toHaveCount(0)
    } finally {
      await payload.delete({ collection: 'pages', id: fixture.id, context })
    }
  })

  test('customer signup, account update, logout, and login with Better Auth', async ({ page }) => {
    const email = `e2e-customer-${Date.now()}@fazendalermen.test`
    const password = 'TestPassword123!'
    createdUserEmails.push(email)

    // Sign up
    await page.goto('/criar-conta')
    await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible()

    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.locator('input[name="passwordConfirm"]').fill(password)
    const submit = page.getByRole('button', { name: 'Criar conta' })
    const nameInput = page.getByLabel('Nome', { exact: true })
    await submit.click()
    await expect(page.getByText('O nome é obrigatório.')).toBeVisible()
    await nameInput.fill('   ')
    await submit.click()
    await expect(nameInput).toBeFocused()
    await nameInput.fill('  Ana Lermen  ')
    await submit.click()

    await page.waitForURL(/\/minha-conta/)
    await expect(page.getByRole('heading', { name: 'Chaves de acesso' })).toBeVisible()

    await expect(nameInput).toHaveValue('Ana Lermen')
    await expect(page.locator('header a[href="/admin"]')).toHaveCount(0)
    await page.getByRole('link', { name: 'Pedidos', exact: true }).click()
    await expect(page).toHaveURL(/\/pedidos$/)
    await page.reload()
    await page.getByRole('link', { name: 'Configurações da conta' }).click()
    await expect(nameInput).toHaveValue('Ana Lermen')

    // Update profile name
    await nameInput.fill('Cliente E2E Fazenda')
    await expect(nameInput).toHaveValue('Cliente E2E Fazenda')
    await page.getByRole('button', { name: 'Atualizar conta' }).click()
    await expect(page.getByText('Conta atualizada com sucesso.')).toBeVisible()

    // Logout
    await page.goto('/sair')
    await expect(page.getByRole('heading', { name: /saiu da sua conta/i })).toBeVisible()

    // Login again and verify Passkey option is present
    await page.goto('/entrar')
    await expect(page.getByRole('button', { name: 'Entrar com chave de acesso' })).toBeVisible()

    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.getByRole('button', { name: 'Continuar' }).click()

    await page.waitForURL(/\/minha-conta/)
    await expect(page.locator('input[name="name"]')).toHaveValue('Cliente E2E Fazenda')

    await expect(page.getByRole('link', { name: 'Configurações da conta' })).toBeVisible()
    const addresses = page.getByRole('link', { name: 'Endereços' })
    await expect(addresses).toHaveCount(0)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Abrir menu' }).click()
    await expect(page.getByRole('link', { name: 'Gerenciar conta' })).toBeVisible()
    await expect(addresses).toHaveCount(0)

    await page.goto('/minha-conta/enderecos')
    await expect(page.getByRole('heading', { name: '404' })).toBeVisible()
  })

  test('add product to cart, persist across reload, and remove item', async ({ page }) => {
    await page.goto(`/produtos/${TEST_PRODUCT_SLUG}`)

    const addToCartButton = page.getByRole('button', { name: 'Adicionar ao carrinho' })
    await expect(addToCartButton).toBeEnabled()
    await addToCartButton.click()

    await expect(page.getByText('Item adicionado ao carrinho.')).toBeVisible()

    // Open cart drawer and verify item
    const openCartButton = page.getByRole('button', { name: 'Carrinho', exact: true })
    await openCartButton.click()

    const cartDialog = page.getByRole('dialog')
    await expect(cartDialog.getByText('Meu carrinho')).toBeVisible()
    await expect(cartDialog.getByText(TEST_PRODUCT_TITLE)).toBeVisible()

    // Reload and confirm cart persisted
    await page.reload()
    await page.getByRole('button', { name: 'Carrinho', exact: true }).click()

    const persistedDialog = page.getByRole('dialog')
    await expect(persistedDialog.getByText(TEST_PRODUCT_TITLE)).toBeVisible()

    // Remove item and verify empty cart state
    await persistedDialog.getByRole('button', { name: 'Remover do carrinho' }).click()
    await expect(persistedDialog.getByText('Seu carrinho está vazio.')).toBeVisible()
  })

  test('MCP OAuth consent redirects unauthenticated user and blocks non-admin', async ({
    page,
  }) => {
    const email = `e2e-nonadmin-${Date.now()}@fazendalermen.test`
    const password = 'TestPassword123!'
    createdUserEmails.push(email)

    // Unauthenticated visit to /consentimento redirects to /entrar
    await page.goto('/consentimento?client_id=muse-ai&scope=mcp:read')
    await expect(page).toHaveURL(/\/entrar\?redirect=/)

    // Create a standard customer account and revisit /consentimento with admin MCP scope
    await page.goto('/criar-conta')
    await page.getByLabel('Nome', { exact: true }).fill('Cliente OAuth')
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.locator('input[name="passwordConfirm"]').fill(password)
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await page.waitForURL(/\/minha-conta/)

    await page.goto('/consentimento?client_id=muse-ai&scope=mcp:read%20products:write')
    await expect(page.getByRole('heading', { name: 'Autorizar conexão' })).toBeVisible()
    await expect(page.getByText(/Apenas contas com permissão de/i)).toBeVisible()
  })
})
