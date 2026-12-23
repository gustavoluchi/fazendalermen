import { exportJWK, generateKeyPair, SignJWT } from 'jose'
import { getPayload, type Payload } from 'payload'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'

import { GET as getProtectedResourceMetadata } from '@/app/.well-known/oauth-protected-resource/route'
import {
  GET as getAuthServerMetadataForApiAuth,
  HEAD as headAuthServerMetadataForApiAuth,
} from '@/app/.well-known/oauth-authorization-server/api/auth/route'
import {
  GET as getOpenIdConfigForApiAuth,
  HEAD as headOpenIdConfigForApiAuth,
} from '@/app/.well-known/openid-configuration/api/auth/route'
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
    const ownedClients = await payload.find({
      collection: 'oauthClients',
      where: { user: { equals: user.id } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })
    for (const client of ownedClients.docs) {
      await payload.delete({
        collection: 'oauthClientResources',
        where: { clientId: { equals: client.clientId } },
        overrideAccess: true,
      })
      await payload.delete({
        collection: 'oauthClients',
        id: client.id,
        overrideAccess: true,
      })
    }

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

  beforeEach(async () => {
    await resetMcpRateLimit(payload)
  })

  afterEach(async () => {
    await resetMcpRateLimit(payload)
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
      await resetMcpRateLimit(payload)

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
      await resetMcpRateLimit(payload)
    }
  })

  it('serves RFC 8414 and OIDC discovery metadata for /api/auth issuer', async () => {
    const origin = getAuthBaseURL()
    const prmRes = await getProtectedResourceMetadata(
      new Request(`${origin}/.well-known/oauth-protected-resource`),
    )
    expect(prmRes.status).toBe(200)
    const prm = (await prmRes.json()) as {
      authorization_servers: string[]
      resource: string
      scopes_supported: string[]
    }
    expect(prm.resource).toBe(resource)
    expect(prm.authorization_servers[0]).toBe(`${origin}/api/auth`)

    const asUrl = `${origin}/.well-known/oauth-authorization-server/api/auth`
    const asRes = await getAuthServerMetadataForApiAuth(new Request(asUrl))
    expect(asRes.status).toBe(200)
    const asHeadRes = await headAuthServerMetadataForApiAuth(new Request(asUrl, { method: 'HEAD' }))
    expect(asHeadRes.status).toBe(200)

    const metadata = (await asRes.json()) as Record<string, unknown>
    expect(metadata.issuer).toBe(`${origin}/api/auth`)
    expect(metadata.authorization_endpoint).toBe(`${origin}/api/auth/oauth2/authorize`)
    expect(metadata.token_endpoint).toBe(`${origin}/api/auth/oauth2/token`)
    expect(metadata.client_id_metadata_document_supported).toBe(true)
    expect(metadata.code_challenge_methods_supported).toContain('S256')
    expect(metadata.registration_endpoint).toBeUndefined()

    const oidcUrl = `${origin}/.well-known/openid-configuration/api/auth`
    const oidcRes = await getOpenIdConfigForApiAuth(new Request(oidcUrl))
    expect(oidcRes.status).toBe(200)
    const oidcHeadRes = await headOpenIdConfigForApiAuth(new Request(oidcUrl, { method: 'HEAD' }))
    expect(oidcHeadRes.status).toBe(200)
    const oidcMeta = (await oidcRes.json()) as Record<string, unknown>
    expect(oidcMeta.issuer).toBe(`${origin}/api/auth`)
  })

  it('rejects client_credentials grant on a client registered only for authorization_code + refresh_token', async () => {
    const origin = getAuthBaseURL()
    const auth = getBetterAuth(payload)
    const testClientId = `mcp-no-cc-${Date.now()}`
    const testClientSecret = 'super-secret-value-for-test-only'

    const createdClient = await payload.create({
      collection: 'oauthClients',
      data: {
        clientId: testClientId,
        clientSecret: testClientSecret,
        name: 'Muse Test Client',
        redirectUris: ['https://example.com/callback'],
        grantTypes: ['authorization_code', 'refresh_token'],
        responseTypes: ['code'],
        tokenEndpointAuthMethod: 'client_secret_basic',
        scopes: ['mcp:read', 'offline_access'],
      },
      overrideAccess: true,
    })

    try {
      const basicAuth = Buffer.from(`${testClientId}:${testClientSecret}`).toString('base64')
      const res = await auth.handler(
        new Request(`${origin}/api/auth/oauth2/token`, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${basicAuth}`,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({
            grant_type: 'client_credentials',
            scope: 'mcp:read',
          }).toString(),
        }),
      )
      expect([400, 401, 403]).toContain(res.status)
      const body = (await res.json()) as Record<string, unknown>
      expect(body.access_token).toBeUndefined()
    } finally {
      await payload.delete({
        collection: 'oauthClients',
        id: createdClient.id,
        overrideAccess: true,
      })
    }
  })

  it('immediately revokes MCP access when an admin user is demoted', async () => {
    const token = await mintAccessToken({
      sub: String(adminUserId),
      scope: 'mcp:read',
    })

    const beforeRes = await mcpPost(
      buildInitializeRequest(resource, { Authorization: `Bearer ${token}` }),
    )
    expect(beforeRes.status).toBe(200)

    await payload.update({
      collection: 'users',
      id: adminUserId,
      data: { roles: ['customer'] },
      overrideAccess: true,
    })

    try {
      const afterRes = await mcpPost(
        buildInitializeRequest(resource, { Authorization: `Bearer ${token}` }),
      )
      expect(afterRes.status).toBe(403)
    } finally {
      await payload.update({
        collection: 'users',
        id: adminUserId,
        data: { roles: ['admin'] },
        overrideAccess: true,
      })
    }
  })

  it('rejects non-admin customer requests to manage OAuth clients with 403', async () => {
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
    const cookieHeader = (signInResponse.headers.getSetCookie?.() ?? [])
      .map((c) => c.split(';')[0])
      .join('; ')

    const createRes = await auth.handler(
      new Request(`${origin}/api/auth/oauth2/create-client`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: origin,
          Cookie: cookieHeader,
        },
        body: JSON.stringify({
          client_name: 'Cliente Unauthorized',
          redirect_uris: ['https://agent.meta.ai/api/hatch/oauth/callback'],
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: 'client_secret_basic',
          scope: 'mcp:read offline_access',
        }),
      }),
    )
    expect(createRes.status).toBe(403)

    const listRes = await auth.handler(
      new Request(`${origin}/api/auth/oauth2/get-clients`, {
        method: 'GET',
        headers: {
          Origin: origin,
          Cookie: cookieHeader,
        },
      }),
    )
    expect(listRes.status).toBe(403)
  })

  it('allows an admin to create, list, rotate secret, and delete an OAuth client', async () => {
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
    const cookieHeader = (signInResponse.headers.getSetCookie?.() ?? [])
      .map((c) => c.split(';')[0])
      .join('; ')

    let createdClientId: string | null = null

    try {
      const createRes = await auth.handler(
        new Request(`${origin}/api/auth/oauth2/create-client`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: origin,
            Cookie: cookieHeader,
          },
          body: JSON.stringify({
            client_name: 'Muse Integration Test',
            redirect_uris: ['https://agent.meta.ai/api/hatch/oauth/callback'],
            grant_types: ['authorization_code', 'refresh_token'],
            response_types: ['code'],
            token_endpoint_auth_method: 'client_secret_basic',
            scope: 'openid profile email offline_access mcp:read',
          }),
        }),
      )
      expect(createRes.status).toBe(201)

      const created = (await createRes.json()) as {
        client_id: string
        client_secret: string
        client_name?: string
      }
      expect(created.client_id).toBeTruthy()
      expect(created.client_secret).toBeTruthy()
      createdClientId = created.client_id

      // Verify stored secret is hashed (never plaintext) and linked to the canonical MCP resource
      const storedClients = await payload.find({
        collection: 'oauthClients',
        where: { clientId: { equals: created.client_id } },
        limit: 1,
        overrideAccess: true,
      })
      expect(storedClients.docs).toHaveLength(1)
      expect(storedClients.docs[0].clientSecret).toBeTruthy()
      expect(storedClients.docs[0].clientSecret).not.toBe(created.client_secret)

      const linkedResources = await payload.find({
        collection: 'oauthClientResources',
        where: { clientId: { equals: created.client_id } },
        limit: 10,
        overrideAccess: true,
      })
      expect(linkedResources.docs.map((item) => item.resourceId)).toContain(resource)

      // List returns the client without exposing client_secret
      const listRes = await auth.handler(
        new Request(`${origin}/api/auth/oauth2/get-clients`, {
          method: 'GET',
          headers: {
            Origin: origin,
            Cookie: cookieHeader,
          },
        }),
      )
      expect(listRes.status).toBe(200)
      const listBody = (await listRes.json()) as Array<{
        client_id: string
        client_secret?: string
      }>
      const listed = listBody.find((item) => item.client_id === created.client_id)
      expect(listed).toBeTruthy()
      expect(listed?.client_secret).toBeUndefined()

      // Rotate secret returns a new, different secret
      const rotateRes = await auth.handler(
        new Request(`${origin}/api/auth/oauth2/client/rotate-secret`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: origin,
            Cookie: cookieHeader,
          },
          body: JSON.stringify({ client_id: created.client_id }),
        }),
      )
      expect(rotateRes.status).toBe(200)
      const rotated = (await rotateRes.json()) as { client_secret: string }
      expect(rotated.client_secret).toBeTruthy()
      expect(rotated.client_secret).not.toBe(created.client_secret)

      // Delete removes the client
      const deleteRes = await auth.handler(
        new Request(`${origin}/api/auth/oauth2/delete-client`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Origin: origin,
            Cookie: cookieHeader,
          },
          body: JSON.stringify({ client_id: created.client_id }),
        }),
      )
      expect(deleteRes.status).toBe(200)
      createdClientId = null

      const afterDeleteListRes = await auth.handler(
        new Request(`${origin}/api/auth/oauth2/get-clients`, {
          method: 'GET',
          headers: {
            Origin: origin,
            Cookie: cookieHeader,
          },
        }),
      )
      expect(afterDeleteListRes.status).toBe(200)
      const afterDeleteList = (await afterDeleteListRes.json()) as Array<{ client_id: string }>
      expect(afterDeleteList.find((item) => item.client_id === created.client_id)).toBeUndefined()
    } finally {
      if (createdClientId) {
        await payload.delete({
          collection: 'oauthClientResources',
          where: { clientId: { equals: createdClientId } },
          overrideAccess: true,
        })
        await payload.delete({
          collection: 'oauthClients',
          where: { clientId: { equals: createdClientId } },
          overrideAccess: true,
        })
      }
    }
  })
})
