import fs from 'node:fs/promises'
import path from 'node:path'
import { sql } from '@payloadcms/db-postgres'
import { expect, test } from '@playwright/test'
import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { getPayload, type Payload } from 'payload'
import { auctionTransaction, transactionSession } from '../../src/lib/auctions/transaction'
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
const PHOTO_PRODUCT_TITLE = 'Touro MCP Com Foto'
const PHOTO_ALT = 'Foto enviada via MCP para Touro MCP Com Foto'

let payload: Payload
let adminUserId: number
let customerUserId: number
let signingPrivateKey: CryptoKey
let signingKid: string
let issuer: string
let resource: string
const createdAuctionIds: number[] = []
const createdProductIds: number[] = []
const createdMediaIds: number[] = []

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
    for (const id of createdAuctionIds) {
      await payload.delete({ collection: 'auctions', id, overrideAccess: true })
    }
    for (const id of createdProductIds) {
      await payload.delete({ collection: 'products', id, overrideAccess: true }).catch(() => {})
    }
    for (const id of createdMediaIds) {
      await payload.delete({ collection: 'media', id, overrideAccess: true }).catch(() => {})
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
    const main = page.getByRole('main')
    await expect(main.getByRole('button', { name: 'Autorizar somente leitura' })).toBeVisible()
    await expect(main.getByRole('button', { name: 'Autorizar acesso' })).toBeVisible()
    await expect(main.getByRole('button', { name: 'Recusar' })).toBeVisible()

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
    const toolNames = listBody.result.tools.map((t) => t.name)
    expect(toolNames).toContain('create_product')
    expect(toolNames).toContain('upload_media')
    expect(toolNames).toContain('update_product_gallery')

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
    createdProductIds.push(createdProduct.id)

    await page.goto(`${baseURL}/admin/collections/products`)
    await expect(page.getByText(CREATED_PRODUCT_TITLE)).toBeVisible()
  })

  test('manages an auction for one product via MCP', async ({ page }) => {
    test.setTimeout(120_000)
    const token = await mintAccessToken(
      String(adminUserId),
      'mcp:read products:write orders:approve',
    )
    let requestId = 0
    async function call(name: string, args: Record<string, unknown>, expectError = false) {
      const response = await page.request.post(`${getAuthBaseURL()}/api/mcp`, {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'application/json, text/event-stream',
        },
        data: {
          jsonrpc: '2.0',
          id: ++requestId,
          method: 'tools/call',
          params: { name, arguments: args },
        },
      })
      expect(response.status()).toBe(200)
      const { result, error } = await response.json()
      expect(error).toBeUndefined()
      expect(Boolean(result.isError), result.content[0].text).toBe(expectError)
      return JSON.parse(result.content[0].text)
    }

    const product = await call('create_product', {
      title: `Lote MCP ${Date.now()}`,
      inventory: 1,
      priceInBRL: 520000,
      status: 'published',
    })
    createdProductIds.push(product.id)
    const terms = {
      productId: product.id,
      startsAt: new Date(Date.now() + 600_000).toISOString(),
      endsAt: new Date(Date.now() + 3600_000).toISOString(),
      openingBid: 100000,
      increment: 5000,
    }
    const { id } = await call('create_auction', terms)
    createdAuctionIds.push(id)
    expect((await call('create_auction', terms, true)).status).toBe(409)
    await page.goto(`/produtos/${product.slug}`)
    await expect(page.getByText('Aguardando abertura')).toBeVisible()
    await call('update_auction', {
      id,
      startsAt: new Date(Date.now() - 30000).toISOString(),
      increment: 7500,
    })
    await page.reload()
    await expect(page.getByText('Leilão aberto')).toBeVisible()
    await expect(page.getByText(/Incremento mínimo:.*75,00/)).toBeVisible()
    expect((await call('update_auction', { id, increment: 1 }, true)).status).toBe(409)
    expect((await call('settle_auction', { id })).status).toBe('scheduled')
    const cancelReason = 'Lote retirado pela Fazenda'
    await call('cancel_auction', { id, cancelReason })
    await page.reload()
    await expect(page.getByText('Leilão cancelado')).toBeVisible()
    await expect(page.getByText(cancelReason)).toBeVisible()
    const relisted = await call('create_auction', {
      ...terms,
      startsAt: new Date(Date.now() - 30_000).toISOString(),
    })
    createdAuctionIds.push(relisted.id)
    await auctionTransaction(payload, async (req) => {
      const db = await transactionSession(payload, req.transactionID)
      await db.execute(
        sql`UPDATE auctions SET ends_at = clock_timestamp() - interval '1 second' WHERE id = ${relisted.id}`,
      )
    })
    expect((await call('settle_auction', { id: relisted.id })).status).toBe('noBids')
    await page.reload()
    await expect(page.getByText('Encerrado sem lances')).toBeVisible()
    expect((await call('update_product', { id: product.id, auctionOnly: false })).auctionOnly).toBe(
      false,
    )
  })

  test('uploads a photo via MCP, attaches it to a published listing, and displays it on the storefront', async ({
    page,
  }) => {
    const baseURL = getAuthBaseURL()
    const adminToken = await mintAccessToken(
      String(adminUserId),
      'mcp:read products:write orders:approve',
    )

    const createRes = await page.request.post(`${baseURL}/api/mcp`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      data: {
        jsonrpc: '2.0',
        id: 10,
        method: 'tools/call',
        params: {
          name: 'create_product',
          arguments: {
            title: PHOTO_PRODUCT_TITLE,
            description: 'Reprodutor criado e ilustrado via MCP.',
            priceInBRL: 890000,
            inventory: 1,
            livestock: {
              breed: 'texel',
              affix: 'REAL',
              tattoo: 'MCP-E2E-01',
            },
            status: 'published',
          },
        },
      },
    })
    expect(createRes.status()).toBe(200)
    const createBody = (await createRes.json()) as {
      result: { content: Array<{ text: string }>; isError?: boolean }
    }
    expect(createBody.result.isError).toBeFalsy()
    const product = JSON.parse(createBody.result.content[0].text) as { id: number; slug: string }
    createdProductIds.push(product.id)

    const seedImagePath = path.resolve(process.cwd(), 'src/endpoints/seed/ovinos-placeholder.jpg')
    const seedImageBase64 = (await fs.readFile(seedImagePath)).toString('base64')

    const uploadRes = await page.request.post(`${baseURL}/api/mcp`, {
      headers: {
        Authorization: `Bearer ${adminToken}`,
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      data: {
        jsonrpc: '2.0',
        id: 11,
        method: 'tools/call',
        params: {
          name: 'upload_media',
          arguments: {
            alt: PHOTO_ALT,
            base64: seedImageBase64,
            mimeType: 'image/jpeg',
            filename: 'touro-mcp-e2e.jpg',
            attachToProductId: product.id,
            setAsMetaImage: true,
          },
        },
      },
    })
    expect(uploadRes.status()).toBe(200)
    const uploadBody = (await uploadRes.json()) as {
      result: { content: Array<{ text: string }>; isError?: boolean }
    }
    expect(uploadBody.result.isError).toBeFalsy()
    const uploadPayload = JSON.parse(uploadBody.result.content[0].text) as {
      media: { id: number }
    }
    createdMediaIds.push(uploadPayload.media.id)

    await page.goto(`${baseURL}/produtos/${product.slug}`)
    await expect(page.getByRole('heading', { name: PHOTO_PRODUCT_TITLE })).toBeVisible()
    await expect(page.getByText('Reprodutor criado e ilustrado via MCP.')).toBeVisible()

    const uploadedImg = page.locator(`img.rounded-lg[alt="${PHOTO_ALT}"]`)
    await expect(uploadedImg).toBeVisible()
    await expect
      .poll(async () => uploadedImg.evaluate((el) => (el as HTMLImageElement).naturalWidth))
      .toBeGreaterThan(0)

    await login({ page, user: ADMIN_USER })
    await page.goto(`${baseURL}/minha-conta/muse-ai`)
    await expect(page.getByRole('listitem').filter({ hasText: /^upload_media$/ })).toBeVisible()
    await expect(
      page.getByRole('listitem').filter({ hasText: /^update_product_gallery$/ }),
    ).toBeVisible()
  })
})
