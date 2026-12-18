import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { GET as getProtectedResourceMetadata } from '@/app/.well-known/oauth-protected-resource/route'
import { POST as mcpPost } from '@/app/api/mcp/route'
import { getAuthBaseURL, getMcpResourceURL } from '@/lib/auth/options'
import { getBetterAuth, requireMcpAdminAuth } from '@/lib/mcp/auth'
import config from '@/payload.config'

let payload: Payload
let adminUserId: number
let customerUserId: number
let signingPrivateKey: CryptoKey
let signingKid: string
let issuer: string
let resource: string

const ADMIN_EMAIL = 'mcp-test-admin@fazendalermen.com.br'
const CUSTOMER_EMAIL = 'mcp-test-customer@fazendalermen.com.br'

async function mintAccessToken(overrides: {
  aud?: string
  expOffsetSeconds?: number
  iss?: string
  privateKey?: CryptoKey
  scope?: string
  sub?: string
}) {
  const now = Math.floor(Date.now() / 1000)
  const exp = now + (overrides.expOffsetSeconds ?? 300)

  const jwt = new SignJWT({
    azp: 'muse-ai-test-client',
    scope: overrides.scope ?? 'mcp:read',
  })
    .setProtectedHeader({ alg: 'EdDSA', kid: signingKid, typ: 'at+jwt' })
    .setIssuer(overrides.iss ?? issuer)
    .setAudience(overrides.aud ?? resource)
    .setSubject(overrides.sub ?? String(adminUserId))
    .setIssuedAt(now)
    .setExpirationTime(exp)

  return jwt.sign(overrides.privateKey ?? signingPrivateKey)
}

describe('MCP OAuth 2.1 security checklist', () => {
  beforeAll(async () => {
    const payloadConfig = await config
    payload = await getPayload({ config: payloadConfig })

    const auth = getBetterAuth(payload)
    const authCtx = await auth.$context
    issuer = authCtx.baseURL
    resource = getMcpResourceURL()

    // Clean any leftover test users
    await payload.delete({
      collection: 'users',
      where: {
        email: { in: [ADMIN_EMAIL, CUSTOMER_EMAIL] },
      },
      overrideAccess: true,
    })

    const adminDoc = await payload.create({
      collection: 'users',
      data: {
        email: ADMIN_EMAIL,
        name: 'MCP Admin',
      },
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
      data: {
        email: CUSTOMER_EMAIL,
        name: 'MCP Customer',
        roles: ['customer'],
      },
      overrideAccess: true,
    })
    customerUserId = customerDoc.id

    // Seed a deterministic Ed25519 JWKS key in Better Auth's jwks collection for signing test tokens
    const pair = await generateKeyPair('EdDSA', { crv: 'Ed25519', extractable: true })
    signingPrivateKey = pair.privateKey
    const publicJwk = await exportJWK(pair.publicKey)
    const privateJwk = await exportJWK(pair.privateKey)

    const jwksRow = await payload.create({
      collection: 'jwks',
      data: {
        publicKey: JSON.stringify(publicJwk),
        privateKey: JSON.stringify(privateJwk),
        createdAt: new Date().toISOString(),
      },
      overrideAccess: true,
    })
    signingKid = String(jwksRow.id)
  })

  afterAll(async () => {
    if (!payload) return
    await payload.delete({
      collection: 'users',
      where: {
        email: { in: [ADMIN_EMAIL, CUSTOMER_EMAIL] },
      },
      overrideAccess: true,
    })
    if (signingKid) {
      await payload
        .delete({
          collection: 'jwks',
          id: Number(signingKid),
          overrideAccess: true,
        })
        .catch(() => {})
    }
  })

  it('serves RFC 9728 Protected Resource Metadata with canonical resource and header-only bearer', async () => {
    const req = new Request(`${getAuthBaseURL()}/.well-known/oauth-protected-resource`, {
      method: 'GET',
    })
    const res = await getProtectedResourceMetadata(req)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      authorization_servers: string[]
      bearer_methods_supported: string[]
      resource: string
      scopes_supported: string[]
    }
    expect(body.resource).toBe(resource)
    expect(body.bearer_methods_supported).toStrictEqual(['header'])
    expect(body.authorization_servers.length).toBeGreaterThan(0)
    expect(body.scopes_supported).toStrictEqual(
      expect.arrayContaining(['mcp:read', 'products:write', 'orders:approve']),
    )
  })

  it('returns 401 with RFC 9728 WWW-Authenticate when no bearer token is provided', async () => {
    const req = new Request(resource, { method: 'POST' })
    const res = await mcpPost(req)
    expect(res.status).toBe(401)

    const wwwAuth = res.headers.get('www-authenticate') || ''
    expect(wwwAuth).toContain('Bearer')
    expect(wwwAuth).toContain('resource_metadata=')
    expect(wwwAuth).toContain('/.well-known/oauth-protected-resource')
  })

  it('rejects bearer tokens passed in query string with 401', async () => {
    const token = await mintAccessToken({ scope: 'mcp:read' })
    const req = new Request(`${resource}?access_token=${encodeURIComponent(token)}`, {
      method: 'POST',
    })
    const res = await mcpPost(req)
    expect(res.status).toBe(401)
  })

  it('rejects expired tokens with 401', async () => {
    const token = await mintAccessToken({ expOffsetSeconds: -60 })
    const req = new Request(resource, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await mcpPost(req)
    expect(res.status).toBe(401)
  })

  it('rejects tokens signed with an untrusted key with 401', async () => {
    const rogue = await generateKeyPair('EdDSA', { crv: 'Ed25519' })
    const token = await mintAccessToken({ privateKey: rogue.privateKey })
    const req = new Request(resource, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await mcpPost(req)
    expect(res.status).toBe(401)
  })

  it('rejects tokens with an unexpected issuer (iss) with 401', async () => {
    const token = await mintAccessToken({ iss: 'https://evil-issuer.example.com' })
    const req = new Request(resource, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await mcpPost(req)
    expect(res.status).toBe(401)
  })

  it('rejects tokens bound to a different audience (aud) with 401', async () => {
    const token = await mintAccessToken({ aud: 'https://other-api.example.com/mcp' })
    const req = new Request(resource, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await mcpPost(req)
    expect(res.status).toBe(401)
  })

  it('returns 403 with insufficient_scope when token lacks required tool scope', async () => {
    const writeHandler = requireMcpAdminAuth(async () => Response.json({ ok: true }), {
      requiredScopes: ['products:write'],
    })

    const token = await mintAccessToken({ scope: 'mcp:read' })
    const req = new Request(resource, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await writeHandler(req)
    expect(res.status).toBe(403)
    expect(res.headers.get('www-authenticate') || '').toContain('insufficient_scope')
  })

  it('returns 403 when a valid token belongs to a non-admin customer', async () => {
    const token = await mintAccessToken({
      sub: String(customerUserId),
      scope: 'mcp:read',
    })
    const req = new Request(resource, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await mcpPost(req)
    expect(res.status).toBe(403)
  })

  it('accepts a valid admin token with matching aud, iss, and scope and derives user from sub', async () => {
    const token = await mintAccessToken({
      sub: String(adminUserId),
      scope: 'mcp:read products:write',
    })
    const req = new Request(resource, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    })
    const res = await mcpPost(req)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      result: { authenticatedUserId: number; scopes: string[]; status: string }
    }
    expect(body.result.status).toBe('ok')
    expect(body.result.authenticatedUserId).toBe(adminUserId)
    expect(body.result.scopes).toStrictEqual(expect.arrayContaining(['mcp:read', 'products:write']))
  })
})
