import { expect, test } from '@playwright/test'
import { getPayload, type Payload } from 'payload'

import { getAuthBaseURL, getMcpResourceURL } from '../../src/lib/auth/options.js'
import { getBetterAuth } from '../../src/lib/mcp/auth.js'
import config from '../../src/payload.config.js'
import { deleteUserByEmail } from '../helpers/seedUser'

const ADMIN_USER = {
  email: 'muse-e2e-admin@fazendalermen.com.br',
  name: 'Admin Muse E2E',
  password: 'AdminMusePassword123!',
}

const CUSTOMER_USER = {
  email: 'muse-e2e-customer@fazendalermen.com.br',
  name: 'Cliente Muse E2E',
  password: 'CustomerMusePassword123!',
}

let payload: Payload

test.describe('Muse AI integration page on /minha-conta', () => {
  test.beforeAll(async () => {
    payload = await getPayload({ config })
    const auth = getBetterAuth(payload)

    await deleteUserByEmail(payload, ADMIN_USER.email)
    await deleteUserByEmail(payload, CUSTOMER_USER.email)

    await auth.api.signUpEmail({
      body: {
        email: ADMIN_USER.email,
        name: ADMIN_USER.name,
        password: ADMIN_USER.password,
      },
    })
    const adminLookup = await payload.find({
      collection: 'users',
      where: { email: { equals: ADMIN_USER.email } },
      limit: 1,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      id: adminLookup.docs[0].id,
      data: { roles: ['admin'] },
      overrideAccess: true,
    })

    await auth.api.signUpEmail({
      body: {
        email: CUSTOMER_USER.email,
        name: CUSTOMER_USER.name,
        password: CUSTOMER_USER.password,
      },
    })
    const customerLookup = await payload.find({
      collection: 'users',
      where: { email: { equals: CUSTOMER_USER.email } },
      limit: 1,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      id: customerLookup.docs[0].id,
      data: { roles: ['customer'] },
      overrideAccess: true,
    })
  })

  test.afterAll(async () => {
    if (!payload) return
    await deleteUserByEmail(payload, ADMIN_USER.email)
    await deleteUserByEmail(payload, CUSTOMER_USER.email)
  })

  test('admin navigates from /minha-conta, views PT-BR tutorial, generates, rotates, and revokes Muse AI credentials', async ({
    page,
  }) => {
    const baseURL = getAuthBaseURL()
    const mcpUrl = getMcpResourceURL()

    await page.goto(`${baseURL}/entrar`)
    await page.getByLabel('E-mail').fill(ADMIN_USER.email)
    await page.getByLabel('Senha').fill(ADMIN_USER.password)
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page).toHaveURL(/\/minha-conta$/)

    const navLink = page.getByRole('link', { name: 'Integração Muse AI' })
    await expect(navLink).toBeVisible()
    await navLink.click()
    await expect(page).toHaveURL(/\/minha-conta\/muse-ai$/)

    await expect(page.getByRole('heading', { name: 'Integração com Muse AI (MCP)' })).toBeVisible()
    await expect(
      page.getByRole('heading', {
        name: 'Tutorial passo a passo: como integrar com o Muse AI',
      }),
    ).toBeVisible()
    await expect(
      page
        .getByText('URL do servidor MCP', { exact: true })
        .locator('..')
        .getByText(mcpUrl, { exact: true }),
    ).toBeVisible()

    // Create credential
    const credentialName = 'Muse AI — E2E Teste'
    await page.getByLabel('Nome da credencial').fill(credentialName)
    await page.getByRole('button', { name: 'Gerar Client ID e Client Secret' }).click()

    const revealedBanner = page.getByTestId('revealed-credentials')
    await expect(revealedBanner).toBeVisible()
    const clientId = (await page.getByTestId('revealed-client-id').innerText()).trim()
    const firstSecret = (await page.getByTestId('revealed-client-secret').innerText()).trim()
    expect(clientId.length).toBeGreaterThan(8)
    expect(firstSecret.length).toBeGreaterThan(8)
    await expect(revealedBanner.getByRole('button', { name: 'Copiar Client ID' })).toBeVisible()
    await expect(revealedBanner.getByRole('button', { name: 'Copiar Client Secret' })).toBeVisible()

    // Appears in client list
    const clientRow = page.getByTestId(`oauth-client-${clientId}`)
    await expect(clientRow).toBeVisible()
    await expect(clientRow.getByText(credentialName)).toBeVisible()

    // Rotate secret
    await clientRow.getByRole('button', { name: 'Gerar novo secret' }).click()
    await expect(revealedBanner.getByText(/Novo Client Secret gerado/i)).toBeVisible()
    const rotatedSecret = (await page.getByTestId('revealed-client-secret').innerText()).trim()
    expect(rotatedSecret.length).toBeGreaterThan(8)
    expect(rotatedSecret).not.toBe(firstSecret)

    // Revoke client
    await clientRow.getByRole('button', { name: 'Revogar' }).click()
    await clientRow.getByRole('button', { name: 'Confirmar revogação' }).click()
    await expect(clientRow).toBeHidden()
    await expect(revealedBanner).toBeHidden()
  })

  test('non-admin customer cannot see menu item, access generator UI, or create OAuth clients', async ({
    page,
  }) => {
    const baseURL = getAuthBaseURL()

    await page.goto(`${baseURL}/entrar`)
    await page.getByLabel('E-mail').fill(CUSTOMER_USER.email)
    await page.getByLabel('Senha').fill(CUSTOMER_USER.password)
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page).toHaveURL(/\/minha-conta$/)

    await expect(page.getByRole('link', { name: 'Integração Muse AI' })).toBeHidden()

    await page.goto(`${baseURL}/minha-conta/muse-ai`)
    await expect(
      page.getByRole('heading', { name: 'Acesso restrito a administradores' }),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Gerar Client ID e Client Secret' })).toBeHidden()

    const createRes = await page.request.post(`${baseURL}/api/auth/oauth2/create-client`, {
      data: {
        client_name: 'Muse Customer Forbidden',
        redirect_uris: ['https://agent.meta.ai/api/hatch/oauth/callback'],
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
        token_endpoint_auth_method: 'client_secret_basic',
        scope: 'mcp:read offline_access',
      },
    })
    expect(createRes.status()).toBe(403)
  })
})
