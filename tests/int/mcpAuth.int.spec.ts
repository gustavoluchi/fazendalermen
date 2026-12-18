import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { GET as getProtectedResourceMetadata } from '@/app/.well-known/oauth-protected-resource/route'
import { GET as mcpGet, POST as mcpPost } from '@/app/api/mcp/route'
import { getAuthBaseURL, getMcpResourceURL } from '@/lib/auth/options'
import { getBetterAuth, requireMcpAdminAuth } from '@/lib/mcp/auth'
import { resetMcpRateLimit } from '@/lib/mcp/rateLimit'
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
const ADMIN_PASSWORD = 'admin-password-123'
const CUSTOMER_PASSWORD = 'customer-password-123'

function buildInitializeRequest(url: string, headers: HeadersInit = {}): Request {
  return new Request(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...headers,
    },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'test-client', version: '1.0.0' },
      },
    }),
  })
}

async function cleanupTestUsers() {
  const { docs } = await payload.find({
    collection: 'users',
    where: { email: { in: [ADMIN_EMAIL, CUSTOMER_EMAIL] } },
    limit: 20,
    overrideAccess: true,
  })
  for (const user of docs) {
    for (const collection of [
      'sessions',
      'accounts',
      'passkeys',
      'oauthAccessTokens',
      'oauthRefreshTokens',
      'oauthConsents',
    ] as const) {
      await payload.delete({
        collection,
        where: { user: { equals: user.id } },
        overrideAccess: true,
      })
    }
    await payload.delete({
      collection: 'users',
      id: user.id,
      overrideAccess: true,
    })
  }
}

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
    await cleanupTestUsers()

    await auth.api.signUpEmail({
      body: {
        email: ADMIN_EMAIL,
        name: 'MCP Admin',
        password: ADMIN_PASSWORD,
      },
    })
    const adminLookup = await payload.find({
      collection: 'users',
      where: { email: { equals: ADMIN_EMAIL } },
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
        email: CUSTOMER_EMAIL,
        name: 'MCP Customer',
        password: CUSTOMER_PASSWORD,
      },
    })
    const customerLookup = await payload.find({
      collection: 'users',
      where: { email: { equals: CUSTOMER_EMAIL } },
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

  beforeEach(() => {
    resetMcpRateLimit()
  })

  afterEach(() => {
    resetMcpRateLimit()
  })

  afterAll(async () => {
    if (!payload) return
    await cleanupTestUsers()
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

  it('accepts a valid admin token and responds to MCP initialize', async () => {
    const token = await mintAccessToken({
      sub: String(adminUserId),
      scope: 'mcp:read products:write',
    })
    const req = buildInitializeRequest(resource, { Authorization: `Bearer ${token}` })
    const res = await mcpPost(req)
    expect(res.status).toBe(200)

    const body = (await res.json()) as {
      result: { serverInfo: { name: string; version: string } }
    }
    expect(body.result.serverInfo.name).toBe('fazenda-lermen-mcp')
    expect(body.result.serverInfo.version).toBe('1.0.0')
  })

  it('enforces auth on GET /api/mcp and returns 405 with Allow: POST for admin', async () => {
    const unauthRes = await mcpGet(new Request(resource, { method: 'GET' }))
    expect(unauthRes.status).toBe(401)

    const customerToken = await mintAccessToken({
      sub: String(customerUserId),
      scope: 'mcp:read',
    })
    const customerRes = await mcpGet(
      new Request(resource, {
        method: 'GET',
        headers: { Authorization: `Bearer ${customerToken}` },
      }),
    )
    expect(customerRes.status).toBe(403)

    const adminToken = await mintAccessToken({
      sub: String(adminUserId),
      scope: 'mcp:read',
    })
    const adminRes = await mcpGet(
      new Request(resource, {
        method: 'GET',
        headers: { Authorization: `Bearer ${adminToken}` },
      }),
    )
    expect(adminRes.status).toBe(405)
    expect(adminRes.headers.get('allow')).toBe('POST')
  })

  it('rejects non-admin OAuth consent requests for MCP scopes server-side with 403', async () => {
    const auth = getBetterAuth(payload)
    const origin = getAuthBaseURL()
    const signInResponse = await auth.handler(
      new Request(`${origin}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
        },
        body: JSON.stringify({
          email: CUSTOMER_EMAIL,
          password: CUSTOMER_PASSWORD,
        }),
      }),
    )
    expect(signInResponse.status).toBe(200)

    const setCookies = signInResponse.headers.getSetCookie?.() ?? []
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ')

    const consentResponse = await auth.handler(
      new Request(`${origin}/api/auth/oauth2/consent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          Cookie: cookieHeader,
        },
        body: JSON.stringify({
          accept: true,
          scope: 'mcp:read',
          oauth_query: 'client_id=test-client&scope=mcp%3Aread',
        }),
      }),
    )

    expect(consentResponse.status).toBe(403)
  })

  it('allows admin session past the MCP consent guard (not 403)', async () => {
    const auth = getBetterAuth(payload)
    const origin = getAuthBaseURL()
    const signInResponse = await auth.handler(
      new Request(`${origin}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
        },
        body: JSON.stringify({
          email: ADMIN_EMAIL,
          password: ADMIN_PASSWORD,
        }),
      }),
    )
    expect(signInResponse.status).toBe(200)

    const setCookies = signInResponse.headers.getSetCookie?.() ?? []
    const cookieHeader = setCookies.map((c) => c.split(';')[0]).join('; ')

    const consentResponse = await auth.handler(
      new Request(`${origin}/api/auth/oauth2/consent`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          Cookie: cookieHeader,
        },
        body: JSON.stringify({
          accept: true,
          scope: 'mcp:read',
          oauth_query: 'client_id=test-client&scope=mcp%3Aread',
        }),
      }),
    )

    // Admin passes our consent guard; Better Auth rejects the missing OAuth state later (not 403).
    expect(consentResponse.status).not.toBe(403)
  })

  it('rejects open Dynamic Client Registration by default with 403', async () => {
    const auth = getBetterAuth(payload)
    const origin = getAuthBaseURL()
    const registerResponse = await auth.handler(
      new Request(`${origin}/api/auth/oauth2/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
        },
        body: JSON.stringify({
          client_name: 'Unapproved Dynamic Client',
          redirect_uris: ['https://evil.example.com/callback'],
        }),
      }),
    )

    expect(registerResponse.status).toBe(403)
  })

  it('enforces MCP_ALLOWED_ADMIN_IDS immutable allowlist on /api/mcp and consent', async () => {
    const prevAllowlist = process.env.MCP_ALLOWED_ADMIN_IDS
    const auth = getBetterAuth(payload)
    const origin = getAuthBaseURL()

    try {
      process.env.MCP_ALLOWED_ADMIN_IDS = '999999999'

      const token = await mintAccessToken({
        sub: String(adminUserId),
        scope: 'mcp:read',
      })
      const deniedMcp = await mcpPost(
        buildInitializeRequest(resource, { Authorization: `Bearer ${token}` }),
      )
      expect(deniedMcp.status).toBe(403)

      const signInResponse = await auth.handler(
        new Request(`${origin}/api/auth/sign-in/email`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: origin,
          },
          body: JSON.stringify({
            email: ADMIN_EMAIL,
            password: ADMIN_PASSWORD,
          }),
        }),
      )
      const cookieHeader = (signInResponse.headers.getSetCookie?.() ?? [])
        .map((c) => c.split(';')[0])
        .join('; ')

      const deniedConsent = await auth.handler(
        new Request(`${origin}/api/auth/oauth2/consent`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: origin,
            Cookie: cookieHeader,
          },
          body: JSON.stringify({
            accept: true,
            scope: 'mcp:read',
            oauth_query: 'client_id=test-client&scope=mcp%3Aread',
          }),
        }),
      )
      expect(deniedConsent.status).toBe(403)

      process.env.MCP_ALLOWED_ADMIN_IDS = String(adminUserId)
      const allowedMcp = await mcpPost(
        buildInitializeRequest(resource, { Authorization: `Bearer ${token}` }),
      )
      expect(allowedMcp.status).toBe(200)
    } finally {
      if (prevAllowlist === undefined) {
        delete process.env.MCP_ALLOWED_ADMIN_IDS
      } else {
        process.env.MCP_ALLOWED_ADMIN_IDS = prevAllowlist
      }
    }
  })

  it('rate limits excessive per-admin requests with 429 and Retry-After', async () => {
    const prevMax = process.env.MCP_RATE_LIMIT_MAX
    try {
      process.env.MCP_RATE_LIMIT_MAX = '2'
      resetMcpRateLimit()

      const token = await mintAccessToken({
        sub: String(adminUserId),
        scope: 'mcp:read',
      })

      const first = await mcpPost(
        buildInitializeRequest(resource, { Authorization: `Bearer ${token}` }),
      )
      const second = await mcpPost(
        buildInitializeRequest(resource, { Authorization: `Bearer ${token}` }),
      )
      const third = await mcpPost(
        buildInitializeRequest(resource, { Authorization: `Bearer ${token}` }),
      )

      expect(first.status).toBe(200)
      expect(second.status).toBe(200)
      expect(third.status).toBe(429)
      expect(Number(third.headers.get('retry-after'))).toBeGreaterThanOrEqual(1)
    } finally {
      if (prevMax === undefined) {
        delete process.env.MCP_RATE_LIMIT_MAX
      } else {
        process.env.MCP_RATE_LIMIT_MAX = prevMax
      }
      resetMcpRateLimit()
    }
  })
})
