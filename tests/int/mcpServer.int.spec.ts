import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { POST as mcpPost } from '@/app/api/mcp/route'
import { getMcpResourceURL } from '@/lib/auth/options'
import { getBetterAuth } from '@/lib/mcp/auth'
import config from '@/payload.config'

let payload: Payload
let adminUserId: number
let customerUserId: number
let signingPrivateKey: CryptoKey
let signingKid: string
let issuer: string
let resource: string
let createdProductId: number | null = null
let createdOrderId: number | null = null

const ADMIN_EMAIL = 'mcp-server-admin@fazendalermen.com.br'
const CUSTOMER_EMAIL = 'mcp-server-customer@fazendalermen.com.br'

async function mintAccessToken(overrides: { scope?: string; sub?: string }) {
  const now = Math.floor(Date.now() / 1000)
  return new SignJWT({
    azp: 'mcp-server-test-client',
    scope: overrides.scope ?? 'mcp:read',
  })
    .setProtectedHeader({ alg: 'EdDSA', kid: signingKid, typ: 'at+jwt' })
    .setIssuer(issuer)
    .setAudience(resource)
    .setSubject(overrides.sub ?? String(adminUserId))
    .setIssuedAt(now)
    .setExpirationTime(now + 300)
    .sign(signingPrivateKey)
}

async function rpcCall(token: string, method: string, params: Record<string, unknown> = {}) {
  const req = new Request(resource, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method,
      params,
    }),
  })
  const res = await mcpPost(req)
  const body = (await res.json()) as {
    error?: { code: number; message: string }
    result?: {
      content?: Array<{ text: string; type: string }>
      isError?: boolean
      tools?: Array<{
        annotations?: {
          destructiveHint?: boolean
          idempotentHint?: boolean
          openWorldHint?: boolean
          readOnlyHint?: boolean
        }
        name: string
      }>
    }
  }
  return { status: res.status, body }
}

async function callTool(token: string, name: string, args: Record<string, unknown> = {}) {
  const { status, body } = await rpcCall(token, 'tools/call', {
    name,
    arguments: args,
  })
  const text = body.result?.content?.[0]?.text ?? '{}'
  const parsed = JSON.parse(text) as Record<string, unknown>
  return { status, isError: Boolean(body.result?.isError), parsed, raw: body }
}

describe('Admin MCP server tools', () => {
  beforeAll(async () => {
    const payloadConfig = await config
    payload = await getPayload({ config: payloadConfig })

    const auth = getBetterAuth(payload)
    const authCtx = await auth.$context
    issuer = authCtx.baseURL
    resource = getMcpResourceURL()

    await payload.delete({
      collection: 'users',
      where: { email: { in: [ADMIN_EMAIL, CUSTOMER_EMAIL] } },
      overrideAccess: true,
    })

    const adminDoc = await payload.create({
      collection: 'users',
      data: { email: ADMIN_EMAIL, name: 'MCP Server Admin' },
      overrideAccess: true,
    })
    await payload.update({
      collection: 'users',
      id: adminDoc.id,
      data: { roles: ['admin'] },
      overrideAccess: true,
    })
    adminUserId = adminDoc.id

    const customerDoc = await payload.create({
      collection: 'users',
      data: { email: CUSTOMER_EMAIL, name: 'MCP Server Customer', roles: ['customer'] },
      overrideAccess: true,
    })
    customerUserId = customerDoc.id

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

  afterAll(async () => {
    if (!payload) return
    if (createdOrderId !== null) {
      await payload
        .delete({ collection: 'orders', id: createdOrderId, overrideAccess: true })
        .catch(() => {})
    }
    if (createdProductId !== null) {
      await payload
        .delete({ collection: 'products', id: createdProductId, overrideAccess: true })
        .catch(() => {})
    }
    await payload.delete({
      collection: 'users',
      where: { email: { in: [ADMIN_EMAIL, CUSTOMER_EMAIL] } },
      overrideAccess: true,
    })
    if (signingKid) {
      await payload
        .delete({ collection: 'jwks', id: Number(signingKid), overrideAccess: true })
        .catch(() => {})
    }
  })

  it('lists all 10 admin tools with read/write/destructive annotations via tools/list', async () => {
    const token = await mintAccessToken({ scope: 'mcp:read' })
    const { status, body } = await rpcCall(token, 'tools/list')
    expect(status).toBe(200)

    const tools = body.result?.tools ?? []
    const toolNames = tools.map((t) => t.name).sort()
    expect(toolNames).toStrictEqual([
      'create_product',
      'get_order',
      'get_product',
      'get_store_summary',
      'list_categories',
      'list_orders',
      'list_products',
      'update_order_status',
      'update_product',
      'update_variant',
    ])

    const byName = new Map(tools.map((t) => [t.name, t]))
    for (const readTool of [
      'list_products',
      'get_product',
      'list_categories',
      'list_orders',
      'get_order',
      'get_store_summary',
    ]) {
      expect(byName.get(readTool)?.annotations?.readOnlyHint).toBe(true)
      expect(byName.get(readTool)?.annotations?.destructiveHint).toBe(false)
    }

    for (const writeTool of [
      'create_product',
      'update_product',
      'update_variant',
      'update_order_status',
    ]) {
      expect(byName.get(writeTool)?.annotations?.readOnlyHint).toBe(false)
    }

    expect(byName.get('update_order_status')?.annotations?.destructiveHint).toBe(true)
  })

  it('rejects a non-admin customer even with all MCP scopes', async () => {
    const token = await mintAccessToken({
      sub: String(customerUserId),
      scope: 'mcp:read products:write orders:approve',
    })
    const { status } = await rpcCall(token, 'tools/list')
    expect(status).toBe(403)
  })

  it('returns store summary with authenticated admin derived from sub', async () => {
    const token = await mintAccessToken({ scope: 'mcp:read' })
    const { status, isError, parsed } = await callTool(token, 'get_store_summary')
    expect(status).toBe(200)
    expect(isError).toBe(false)

    const admin = parsed.authenticatedAdmin as { id: number; email: string }
    expect(admin.id).toBe(adminUserId)
    expect(admin.email).toBe(ADMIN_EMAIL)
    expect(parsed.grantedScopes).toStrictEqual(['mcp:read'])
    expect(parsed.products).toBeDefined()
    expect(parsed.orders).toBeDefined()
  })

  it('enforces per-tool scopes on write tools when token only has mcp:read', async () => {
    const readOnlyToken = await mintAccessToken({ scope: 'mcp:read' })

    const createRes = await callTool(readOnlyToken, 'create_product', {
      title: 'Should Fail Without Scope',
    })
    expect(createRes.status).toBe(200)
    expect(createRes.isError).toBe(true)
    expect(createRes.parsed.error).toBe('insufficient_scope')
    expect(createRes.parsed.requiredScope).toBe('products:write')

    const orderRes = await callTool(readOnlyToken, 'update_order_status', {
      id: 999999,
      status: 'processing',
    })
    expect(orderRes.status).toBe(200)
    expect(orderRes.isError).toBe(true)
    expect(orderRes.parsed.error).toBe('insufficient_scope')
    expect(orderRes.parsed.requiredScope).toBe('orders:approve')
  })

  it('supports product create, read, partial livestock merge update, and publish', async () => {
    const token = await mintAccessToken({ scope: 'mcp:read products:write' })

    const created = await callTool(token, 'create_product', {
      title: 'Carneiro MCP Teste Draft',
      priceInBRL: 450000,
      inventory: 2,
      livestock: {
        breed: 'texel',
        affix: 'REAL',
        tattoo: 'MCP-001',
      },
      status: 'draft',
    })
    expect(created.status).toBe(200)
    expect(created.isError).toBe(false)
    expect(typeof created.parsed.id).toBe('number')
    createdProductId = created.parsed.id as number
    expect(created.parsed.status).toBe('draft')
    expect(created.parsed.priceInBRL).toBe(450000)

    const fetched = await callTool(token, 'get_product', { id: createdProductId })
    expect(fetched.isError).toBe(false)
    expect(fetched.parsed.title).toBe('Carneiro MCP Teste Draft')

    const updated = await callTool(token, 'update_product', {
      id: createdProductId,
      priceInBRL: 490000,
      inventory: 3,
      livestock: {
        averageWeightKg: 98,
      },
      status: 'published',
    })
    expect(updated.isError).toBe(false)
    expect(updated.parsed.status).toBe('published')
    expect(updated.parsed.priceInBRL).toBe(490000)
    expect(updated.parsed.inventory).toBe(3)
    const livestock = updated.parsed.livestock as Record<string, unknown>
    expect(livestock.breed).toBe('texel')
    expect(livestock.tattoo).toBe('MCP-001')
    expect(livestock.averageWeightKg).toBe(98)

    const listed = await callTool(token, 'list_products', { search: 'Carneiro MCP Teste' })
    expect(listed.isError).toBe(false)
    const docs = listed.parsed.docs as Array<{ id: number }>
    expect(docs.some((d) => d.id === createdProductId)).toBe(true)
  })

  it('supports order lifecycle, omits sensitive tokens, and enforces beforeChange transitions', async () => {
    const order = await payload.create({
      collection: 'orders',
      data: {
        buyerName: 'Comprador MCP Teste',
        buyerPhone: '5551999999999',
        customerEmail: 'comprador-mcp@example.com',
        amount: 490000,
        currency: 'BRL',
        status: 'pending',
        checkoutKey: `mcp-test-${Date.now()}`,
      },
      overrideAccess: true,
    })
    createdOrderId = order.id

    const token = await mintAccessToken({ scope: 'mcp:read orders:approve' })

    const listed = await callTool(token, 'list_orders', { search: 'Comprador MCP Teste' })
    expect(listed.isError).toBe(false)
    const listDocs = listed.parsed.docs as Array<Record<string, unknown>>
    const match = listDocs.find((d) => d.id === createdOrderId)
    expect(match).toBeDefined()
    expect(match?.accessToken).toBeUndefined()
    expect(match?.checkoutKey).toBeUndefined()

    const detail = await callTool(token, 'get_order', { id: createdOrderId })
    expect(detail.isError).toBe(false)
    expect(detail.parsed.accessToken).toBeUndefined()
    expect(detail.parsed.checkoutKey).toBeUndefined()

    // Invalid direct transition pending -> completed must be rejected by orders beforeChange hook
    const invalidTransition = await callTool(token, 'update_order_status', {
      id: createdOrderId,
      status: 'completed',
    })
    expect(invalidTransition.isError).toBe(true)

    const approved = await callTool(token, 'update_order_status', {
      id: createdOrderId,
      status: 'processing',
    })
    expect(approved.isError).toBe(false)
    expect(approved.parsed.status).toBe('processing')

    const completed = await callTool(token, 'update_order_status', {
      id: createdOrderId,
      status: 'completed',
    })
    expect(completed.isError).toBe(false)
    expect(completed.parsed.status).toBe('completed')
  })

  it('enforces mcp:read offline_access read-only boundary and emits admin audit logs on writes', async () => {
    const readOnlyToken = await mintAccessToken({ scope: 'mcp:read offline_access' })

    const summary = await callTool(readOnlyToken, 'get_store_summary')
    expect(summary.isError).toBe(false)

    const createDenied = await callTool(readOnlyToken, 'create_product', {
      title: 'Blocked ReadOnly Product',
    })
    expect(createDenied.isError).toBe(true)
    expect(createDenied.parsed.error).toBe('insufficient_scope')

    const updateProdDenied = await callTool(readOnlyToken, 'update_product', {
      id: 1,
      title: 'Nope',
    })
    expect(updateProdDenied.isError).toBe(true)
    expect(updateProdDenied.parsed.error).toBe('insufficient_scope')

    const updateOrderDenied = await callTool(readOnlyToken, 'update_order_status', {
      id: 1,
      status: 'processing',
    })
    expect(updateOrderDenied.isError).toBe(true)
    expect(updateOrderDenied.parsed.error).toBe('insufficient_scope')

    const infoSpy = vi.spyOn(payload.logger, 'info')
    try {
      const writeToken = await mintAccessToken({ scope: 'mcp:read orders:approve' })
      const order = await payload.create({
        collection: 'orders',
        data: {
          buyerName: 'Audit Log Test',
          customerEmail: 'audit@example.com',
          amount: 10000,
          currency: 'BRL',
          status: 'pending',
          checkoutKey: `mcp-audit-${Date.now()}`,
        },
        overrideAccess: true,
      })

      try {
        const res = await callTool(writeToken, 'update_order_status', {
          id: order.id,
          status: 'processing',
        })
        expect(res.isError).toBe(false)
        expect(infoSpy).toHaveBeenCalledWith(
          expect.objectContaining({
            event: 'mcp.tool_call',
            adminId: adminUserId,
            tool: 'update_order_status',
            outcome: 'ok',
          }),
          'MCP tool executed',
        )
      } finally {
        await payload.delete({ collection: 'orders', id: order.id, overrideAccess: true })
      }
    } finally {
      infoSpy.mockRestore()
    }
  })
})
