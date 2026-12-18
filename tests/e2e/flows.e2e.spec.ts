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

    await page.goto('/shop')
    await expect(page).toHaveURL(/\/shop/)

    const productLink = page.locator(`a[href="/products/${TEST_PRODUCT_SLUG}"]`)
    await expect(productLink).toBeVisible()
    await productLink.click()

    await expect(page).toHaveURL(new RegExp(`/products/${TEST_PRODUCT_SLUG}`))
    await expect(page.getByRole('heading', { name: TEST_PRODUCT_TITLE })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Adicionar ao carrinho' })).toBeEnabled()
  })

  test('customer signup, account update, logout, and login with Better Auth', async ({ page }) => {
    const email = `e2e-customer-${Date.now()}@fazendalermen.test`
    const password = 'TestPassword123!'
    createdUserEmails.push(email)

    // Sign up
    await page.goto('/create-account')
    await expect(page.getByRole('heading', { name: 'Criar conta' })).toBeVisible()

    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.locator('input[name="passwordConfirm"]').fill(password)
    await page.getByRole('button', { name: 'Criar conta' }).click()

    await page.waitForURL(/\/account/)
    await expect(page.getByText('Chaves de acesso (Passkeys)')).toBeVisible()

    // Update profile name
    const nameInput = page.locator('input[name="name"]')
    await nameInput.fill('Cliente E2E Fazenda')
    await page.getByRole('button', { name: 'Atualizar conta' }).click()
    await expect(page.getByText('Conta atualizada com sucesso.')).toBeVisible()

    // Logout
    await page.goto('/logout')
    await expect(page.getByRole('heading', { name: /saiu da sua conta/i })).toBeVisible()

    // Login again and verify Passkey option is present
    await page.goto('/login')
    await expect(page.getByRole('button', { name: 'Entrar com Passkey' })).toBeVisible()

    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.getByRole('button', { name: 'Continuar' }).click()

    await page.waitForURL(/\/account/)
    await expect(page.locator('input[name="name"]')).toHaveValue('Cliente E2E Fazenda')
  })

  test('add product to cart, persist across reload, and remove item', async ({ page }) => {
    await page.goto(`/products/${TEST_PRODUCT_SLUG}`)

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

  test('MCP OAuth consent redirects unauthenticated user and blocks non-admin', async ({ page }) => {
    const email = `e2e-nonadmin-${Date.now()}@fazendalermen.test`
    const password = 'TestPassword123!'
    createdUserEmails.push(email)

    // Unauthenticated visit to /consent redirects to /login
    await page.goto('/consent?client_id=muse-ai&scope=mcp:read')
    await expect(page).toHaveURL(/\/login\?redirect=/)

    // Create a standard customer account and revisit /consent with admin MCP scope
    await page.goto('/create-account')
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.locator('input[name="passwordConfirm"]').fill(password)
    await page.getByRole('button', { name: 'Criar conta' }).click()
    await page.waitForURL(/\/account/)

    await page.goto('/consent?client_id=muse-ai&scope=mcp:read%20products:write')
    await expect(page.getByRole('heading', { name: 'Autorizar conexão' })).toBeVisible()
    await expect(page.getByText(/Apenas contas com permissão de/i)).toBeVisible()
  })
})
