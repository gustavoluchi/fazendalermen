import { expect, test } from '@playwright/test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { getPayload, type Payload } from 'payload'
import { getAuthBaseURL, getMcpResourceURL } from '../../src/lib/auth/options.js'
import { getBetterAuth } from '../../src/lib/mcp/auth.js'
import config from '../../src/payload.config.js'
import { login } from '../helpers/login'
import { deleteUserByEmail } from '../helpers/seedUser'

const ADMIN_USER = {
  email: 'mcp-e2e-admin@fazendalermen.com.br',
  name: 'Admin MCP E2E',
  password: 'AdminMcpPassword123!',
}

const CUSTOMER_USER = {
  email: 'mcp-e2e-customer@fazendalermen.com.br',
  name: 'Cliente MCP E2E',
  password: 'CustomerMcpPassword123!',
}

const CREATED_PRODUCT_TITLE = 'Lote MCP Admin Teste'

let payload: Payload
let adminUserId: number
let customerUserId: number
let signingPrivateKey: CryptoKey
let signingKid: string
let issuer: string
let resource: string
let createdProductId: number | null = null

async function mintAccessToken(sub: string, scope: string): Promise<string> {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({
    azp: 'mcp-e2e-client',
    scope,
  })
    .setProtectedHeader({ alg: 'EdDSA', kid: signingKid, typ: 'at+jwt' })
    .setIssuer(issuer)
    .setAudience(resource)
    .setSubject(sub)
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(signingPrivateKey)
}

test.describe('Admin-only MCP server', () => {
  test.beforeAll(async () => {
    payload = await getPayload({ config })
    const auth = getBetterAuth(payload)
    const authCtx = await auth.$context
    issuer = authCtx.baseURL
    resource = getMcpResourceURL()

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
    adminUserId = adminLookup.docs[0].id
    await payload.update({
      collection: 'users',
      id: adminUserId,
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
    customerUserId = customerLookup.docs[0].id
    await payload.update({
      collection: 'users',
      id: customerUserId,
      data: { roles: ['customer'] },
      overrideAccess: true,
    })

    // Seed an already-expired-but-within-grace Ed25519 JWK so Better Auth's signing hook never selects it,
    // while JWKS public-key verification still accepts test tokens signed by this kid.
    const pair = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true })
    signingPrivateKey = pair.privateKey
    const publicJwk = await exportJWK(pair.publicKey)
    const privateJwk = await exportJWK(pair.privateKey)

    const jwksRow = await payload.create({
      collection: 'jwks',
      data: {
        publicKey: JSON.stringify(publicJwk),
        privateKey: JSON.stringify(privateJwk),
        createdAt: '2000-01-01T00:00:00.000Z',
        expiresAt: new Date(Date.now() - 60_000).toISOString(),
      },
      overrideAccess: true,
    })
    signingKid = String(jwksRow.id)
  })

  test.afterAll(async () => {
    if (!payload) return
    if (createdProductId !== null) {
      await payload
        .delete({ collection: 'products', id: createdProductId, overrideAccess: true })
        .catch(() => {})
    }
    await deleteUserByEmail(payload, ADMIN_USER.email)
    await deleteUserByEmail(payload, CUSTOMER_USER.email)
    if (signingKid) {
      await payload
        .delete({ collection: 'jwks', id: Number(signingKid), overrideAccess: true })
        .catch(() => {})
    }
  })

  test('blocks non-admin customer from consent UI, consent API, and /api/mcp', async ({ page }) => {
    const baseURL = getAuthBaseURL()
    await page.goto(`${baseURL}/entrar`)
    await page.getByLabel('E-mail').fill(CUSTOMER_USER.email)
    await page.getByLabel('Senha').fill(CUSTOMER_USER.password)
    await page.getByRole('button', { name: 'Continuar' }).click()
    await expect(page).toHaveURL(/\/minha-conta$/)

    await page.goto(
      `${baseURL}/consentimento?client_id=cliente-mcp-teste&scope=mcp:read%20products:write`,
    )
    await expect(
      page.getByText(/Apenas contas com permissão de administrador podem autorizar escopos/i),
    ).toBeVisible()
    await expect(page.getByRole('button', { name: 'Autorizar acesso' })).toBeHidden()

    const consentRes = await page.request.post(`${baseURL}/api/auth/oauth2/consent`, {
      data: {
        accept: true,
        scope: 'mcp:read products:write',
        oauth_query: 'client_id=cliente-mcp-teste&scope=mcp%3Aread%20products%3Awrite',
      },
    })
    expect(consentRes.status()).toBe(403)

    const customerToken = await mintAccessToken(String(customerUserId), 'mcp:read products:write')
    const mcpRes = await page.request.post(`${baseURL}/api/mcp`, {
      headers: {
        Authorization: `Bearer ${customerToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/list',
        params: {},
      },
    })
    expect(mcpRes.status()).toBe(403)
  })

  test('allows admin consent UI and reflects MCP-created product in Admin Panel', async ({
    page,
  }) => {
    const baseURL = getAuthBaseURL()
    await login({ page, user: ADMIN_USER })

    await page.goto(
      `${baseURL}/consentimento?client_id=cliente-mcp-teste&scope=mcp:read%20products:write%20orders:approve`,
    )
    await expect(page.getByRole('heading', { name: 'Autorizar conexão' })).toBeVisible()
    await expect(page.getByText('Consultar catálogo, estoque e pedidos via MCP')).toBeVisible()
    await expect(page.getByText('Criar e editar anúncios de animais e lotes')).toBeVisible()
    await expect(page.getByText('Aprovar, atualizar ou cancelar pedidos')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Autorizar somente leitura' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Autorizar acesso' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Recusar' })).toBeVisible()

    const adminToken = await mintAccessToken(
      String(adminUserId),
      'mcp:read products:write orders:approve',
    )

    const initRes = await page.request.post(`${baseURL}/api/mcp`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      data: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: {
          protocolVersion: '2025-03-26',
          capabilities: {},
          clientInfo: { name: 'playwright-mcp', version: '1.0.0' },
        },
      },
    })
    expect(initRes.status()).toBe(200)
    const initBody = (await initRes.json()) as { result: { serverInfo: { name: string } } }
    expect(initBody.result.serverInfo.name).toBe('fazenda-lermen-mcp')

    const listRes = await page.request.post(`${baseURL}/api/mcp`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      data: {
        jsonrpc: '2.0',
        id: 2,
        method: 'tools/list',
        params: {},
      },
    })
    expect(listRes.status()).toBe(200)
    const listBody = (await listRes.json()) as { result: { tools: Array<{ name: string }> } }
    expect(listBody.result.tools.map((t) => t.name)).toContain('create_product')

    const createRes = await page.request.post(`${baseURL}/api/mcp`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      data: {
        jsonrpc: '2.0',
        id: 3,
        method: 'tools/call',
        params: {
          name: 'create_product',
          arguments: {
            title: CREATED_PRODUCT_TITLE,
            priceInBRL: 520000,
            inventory: 1,
            status: 'draft',
          },
        },
      },
    })
    expect(createRes.status()).toBe(200)
    const createBody = (await createRes.json()) as {
      result: { content: Array<{ text: string }>; isError?: boolean }
    }
    expect(createBody.result.isError).toBeFalsy()
    const createdProduct = JSON.parse(createBody.result.content[0].text) as { id: number }
    createdProductId = createdProduct.id

    await page.goto(`${baseURL}/admin/collections/products`)
    await expect(page.getByText(CREATED_PRODUCT_TITLE)).toBeVisible()
  })
})
