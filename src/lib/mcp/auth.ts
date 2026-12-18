import type { PayloadWithAuth } from '@delmaredigital/payload-better-auth'
import { requireMcpAuth, type RequireMcpAuthOptions } from '@better-auth/mcp'
import configPromise from '@payload-config'
import type { JWTPayload } from 'jose'
import { getPayload, type Payload } from 'payload'

import { checkRole } from '@/access/utilities'
import { getAuthBaseURL, getMcpResourceURL, type McpScope } from '@/lib/auth/options'
import type { User } from '@/payload-types'

export type McpAuthenticatedContext = {
  claims: JWTPayload
  payload: Payload
  scopes: ReadonlySet<string>
  user: User
}

export type McpAuthenticatedHandler = (
  request: Request,
  context: McpAuthenticatedContext,
) => Promise<Response> | Response

export type RequireMcpAdminAuthOptions = {
  challengeScopes?: readonly McpScope[]
  requireAdmin?: boolean
  requiredScopes?: readonly McpScope[]
}

function parseScopes(scopeClaim: unknown): Set<string> {
  if (typeof scopeClaim === 'string') {
    return new Set(scopeClaim.split(/\s+/).filter(Boolean))
  }
  if (Array.isArray(scopeClaim)) {
    return new Set(scopeClaim.filter((s): s is string => typeof s === 'string' && s.length > 0))
  }
  return new Set()
}

function buildUnauthorizedChallenge(message: string): Response {
  const metadataURL = `${getAuthBaseURL()}/.well-known/oauth-protected-resource`
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      error: {
        code: -32000,
        message,
      },
      id: null,
    }),
    {
      status: 401,
      headers: {
        'Content-Type': 'application/json',
        'WWW-Authenticate': `Bearer resource_metadata="${metadataURL}"`,
      },
    },
  )
}

function buildForbiddenResponse(message: string, errorCode = 'access_denied'): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: '2.0',
      error: {
        code: -32003,
        message,
      },
      id: null,
    }),
    {
      status: 403,
      headers: {
        'Content-Type': 'application/json',
        'WWW-Authenticate': `Bearer error="${errorCode}", error_description="${message}"`,
      },
    },
  )
}

export function getBetterAuth(payload: Payload) {
  const auth = (payload as PayloadWithAuth).betterAuth
  if (!auth) {
    throw new Error('Better Auth instance is not initialized on Payload')
  }
  return auth
}

/**
 * Isolated MCP authentication & authorization middleware.
 *
 * Enforces:
 * - Bearer token strictly in `Authorization` header (rejects query-string tokens)
 * - JWKS signature, expiry, `iss`, exact `aud === canonical MCP resource`, and `requiredScopes`
 * - RFC 9728 `WWW-Authenticate` on 401 and RFC 6750 `insufficient_scope` on 403
 * - Acting Payload `User` derived exclusively from verified `sub` claim (never model arguments)
 * - Admin role gate (`roles.includes('admin')`) by default
 */
export function requireMcpAdminAuth(
  handler: McpAuthenticatedHandler,
  options: RequireMcpAdminAuthOptions = {},
): (request: Request) => Promise<Response> {
  const { requireAdmin = true, requiredScopes, challengeScopes } = options

  return async (request: Request): Promise<Response> => {
    const url = new URL(request.url)
    if (url.searchParams.has('access_token') || url.searchParams.has('token')) {
      return buildUnauthorizedChallenge('Bearer tokens must be sent in the Authorization header.')
    }

    const payload = await getPayload({ config: configPromise })
    const auth = getBetterAuth(payload)
    const resource = getMcpResourceURL()

    const mcpOpts: RequireMcpAuthOptions = {
      resource,
      requiredScopes,
      challengeScopes: challengeScopes ?? requiredScopes,
    }

    const protectedHandler = requireMcpAuth(
      auth as Parameters<typeof requireMcpAuth>[0],
      async (verifiedReq, claims) => {
        const sub = claims.sub
        if (typeof sub !== 'string' || sub.trim().length === 0) {
          return buildUnauthorizedChallenge('Access token is missing a valid subject claim.')
        }

        const numericId = Number(sub)
        const lookupId = Number.isInteger(numericId) && String(numericId) === sub ? numericId : sub

        let user: User | null = null
        try {
          user = (await payload.findByID({
            collection: 'users',
            id: lookupId,
            depth: 0,
            overrideAccess: true,
          })) as User | null
        } catch {
          user = null
        }

        if (!user) {
          return buildUnauthorizedChallenge('Authenticated user no longer exists.')
        }

        if (requireAdmin && !checkRole(['admin'], user)) {
          return buildForbiddenResponse('Admin role is required for this MCP endpoint.')
        }

        return handler(verifiedReq, {
          claims,
          payload,
          scopes: parseScopes(claims.scope),
          user,
        })
      },
      mcpOpts,
    )

    return protectedHandler(request)
  }
}

/**
 * Forward OAuth/OIDC well-known discovery requests from the root origin
 * directly into Better Auth's `@better-auth/mcp` / `@better-auth/oauth-provider` handler.
 */
export async function forwardWellKnownToBetterAuth(request: Request): Promise<Response> {
  const payload = await getPayload({ config: configPromise })
  const auth = getBetterAuth(payload)
  return auth.handler(request)
}
