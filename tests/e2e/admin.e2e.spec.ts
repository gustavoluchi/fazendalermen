import { expect, test } from '@playwright/test'
import { login } from '../helpers/login'
import { cleanupTestUser, seedTestUser, testUser } from '../helpers/seedUser'

test.describe('Admin Panel', () => {
  test.beforeAll(async () => {
    await seedTestUser()
  })

  test.afterAll(async () => {
    await cleanupTestUser()
  })

  test('renders /admin/login in Portuguese and toggles forgot password', async ({ page }) => {
    await page.goto('http://localhost:3000/admin/login')

    await expect(
      page.getByRole('heading', { name: 'Fazenda Lermen — Administração' }),
    ).toBeVisible()
    await expect(page.getByLabel('E-mail')).toBeVisible()
    await expect(page.getByLabel('Senha')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Esqueci minha senha' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Entrar', exact: true })).toBeVisible()
    await expect(page.getByRole('button', { name: /Entrar com chave de acesso/i })).toBeVisible()

    await page.getByRole('button', { name: 'Esqueci minha senha' }).click()
    await expect(page.getByRole('heading', { name: 'Redefinir senha' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Enviar link de redefinição' })).toBeVisible()

    await page.getByRole('button', { name: /Voltar para o login/i }).click()
    await expect(
      page.getByRole('heading', { name: 'Fazenda Lermen — Administração' }),
    ).toBeVisible()
  })

  test('passkey button calls generate-authenticate-options and never hits /api/auth/sign-in/passkey', async ({
    page,
  }) => {
    const requestedUrls: string[] = []
    page.on('request', (req) => {
      requestedUrls.push(req.url())
    })

    await page.addInitScript(() => {
      if (navigator.credentials) {
        navigator.credentials.get = () =>
          Promise.reject(new DOMException('Cancelled', 'NotAllowedError'))
      }
    })

    await page.goto('http://localhost:3000/admin/login')

    const optionsResponsePromise = page.waitForResponse((res) =>
      res.url().includes('/api/auth/passkey/generate-authenticate-options'),
    )
    await page.getByRole('button', { name: /Entrar com chave de acesso/i }).click()
    const optionsResponse = await optionsResponsePromise

    expect(optionsResponse.status()).toBe(200)
    expect(requestedUrls.some((url) => url.includes('/api/auth/sign-in/passkey'))).toBe(false)
    await expect(
      page.getByRole('alert').filter({ hasText: 'O uso da chave de acesso foi cancelado ou negado.' }),
    ).toBeVisible()
  })

  test('admin navigation in desktop and mobile headers', async ({ page }) => {
    await login({ page, user: testUser })
    await page.goto('/')
    const panel = page.getByRole('link', { name: 'Painel administrativo' })
    await expect(panel).toBeVisible()
    expect((await page.locator('header').boundingBox())?.y).toBe(0)
    await page.locator('header').getByRole('link', { name: 'Loja' }).click()
    await expect(page).toHaveURL(/\/loja$/)
    await expect(panel).toBeVisible()
    await page.setViewportSize({ width: 390, height: 844 })
    await page.getByRole('button', { name: 'Abrir menu' }).click()
    await expect(page.getByRole('button', { name: 'Fechar' })).toBeVisible()
    await panel.click()
    await expect(page).toHaveURL(/\/admin$/)
  })

  test('can login and navigate translated dashboard, list view, and edit view', async ({
    page,
  }) => {
    await login({ page, user: testUser })

    await expect(page).toHaveURL('http://localhost:3000/admin')
    const dashboardArtifact = page.getByRole('heading', {
      name: /Bem-vindo ao painel da Fazenda Lermen/i,
    })
    await expect(dashboardArtifact).toBeVisible()

    await expect(page.getByRole('heading', { level: 2, name: 'Conteúdo' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Loja' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Usuários' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 2, name: 'Autenticação' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'Cabeçalho' })).toBeVisible()
    await expect(page.getByRole('heading', { level: 3, name: 'Rodapé' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()

    await page.goto('http://localhost:3000/admin/collections/users')
    await expect(page).toHaveURL('http://localhost:3000/admin/collections/users')
    const listViewArtifact = page.getByRole('heading', { level: 1, name: 'Usuários' })
    await expect(listViewArtifact).toBeVisible()

    await page.goto('http://localhost:3000/admin/collections/users/create')
    await expect(page).toHaveURL(/\/admin\/collections\/users\/[a-zA-Z0-9-_]+/)
    const editViewArtifact = page.locator('input[name="email"]')
    await expect(editViewArtifact).toBeVisible()
  })
})
