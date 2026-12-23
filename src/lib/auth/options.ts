import { cimd } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import { mcp } from '@better-auth/mcp'
import { passkey } from '@better-auth/passkey'
import type { BetterAuthOptions } from 'better-auth'
import { APIError, createAuthMiddleware, getSessionFromCtx } from 'better-auth/api'
import { jwt } from 'better-auth/plugins'
import type { BasePayload } from 'payload'
import { verificationEmail } from './verificationEmail'
import { normalizeBuyerPhone, phoneError } from '@/lib/buyerPhone'
import {
  checkSharedRateLimit,
  createRateLimiter,
  getClientIpFromHeaders,
  parsePositiveInt,
} from '@/lib/rateLimit'

const authRateLimiter = createRateLimiter()
const AUTH_RATE_LIMITED_PATHS = [
  '/sign-in/',
  '/sign-up/',
  '/request-password-reset',
  '/forget-password',
]

export const MCP_SCOPES = ['mcp:read', 'products:write', 'orders:approve'] as const
export type McpScope = (typeof MCP_SCOPES)[number]

export function getAuthBaseURL(): string {
  return (process.env.NEXT_PUBLIC_SERVER_URL || 'http://localhost:3000').replace(/\/+$/, '')
}

export function getMcpResourceURL(): string {
  return (process.env.MCP_RESOURCE_URL || `${getAuthBaseURL()}/api/mcp`).replace(/\/+$/, '')
}

function getRpID(baseURL: string): string {
  try {
    return new URL(baseURL).hostname
  } catch {
    return 'localhost'
  }
}

const ADMIN_MCP_SCOPES = new Set<string>(MCP_SCOPES)

function normalizeResourceURL(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

function requestsAdminMcpAccess(body: unknown, mcpResource: string): boolean {
  if (!body || typeof body !== 'object') return false
  const record = body as Record<string, unknown>
  const normalizedTarget = normalizeResourceURL(mcpResource)

  const checkScopeString = (raw: unknown): boolean => {
    if (typeof raw !== 'string') return false
    return raw
      .split(/\s+/)
      .filter(Boolean)
      .some((scope) => ADMIN_MCP_SCOPES.has(scope))
  }

  if (checkScopeString(record.scope)) return true

  if (typeof record.oauth_query === 'string' && record.oauth_query.length > 0) {
    const query = new URLSearchParams(record.oauth_query)
    if (checkScopeString(query.get('scope'))) return true

    const resources = query.getAll('resource')
    if (resources.some((item) => normalizeResourceURL(item) === normalizedTarget)) {
      return true
    }
  }

  return false
}

export function isAllowedMcpAdmin(
  user: { id?: number | string | null; roles?: unknown } | null | undefined,
): boolean {
  if (!user || !Array.isArray(user.roles) || !user.roles.includes('admin')) {
    return false
  }

  const rawAllowlist = process.env.MCP_ALLOWED_ADMIN_IDS?.trim()
  if (!rawAllowlist) {
    return true
  }

  const allowedIds = new Set(
    rawAllowlist
      .split(',')
      .map((entry) => entry.trim())
      .filter(Boolean),
  )

  if (allowedIds.size === 0) {
    return true
  }

  if (user.id === undefined || user.id === null) {
    return false
  }

  return allowedIds.has(String(user.id))
}

async function verifyAllowedMcpAdmin(
  payload: BasePayload | undefined,
  user: (Record<string, unknown> & { id?: number | string | null; roles?: unknown }) | undefined,
): Promise<boolean> {
  if (!user) return false

  if (payload && user.id !== undefined && user.id !== null) {
    const rawId = String(user.id)
    const numericId = Number(rawId)
    const lookupId = Number.isInteger(numericId) && String(numericId) === rawId ? numericId : rawId

    try {
      const dbUser = (await payload.findByID({
        collection: 'users',
        disableErrors: true,
        id: lookupId,
        depth: 0,
        overrideAccess: true,
      })) as { id?: number | string | null; roles?: unknown } | null
      return isAllowedMcpAdmin(dbUser)
    } catch (err) {
      payload.logger.error({ event: 'auth.mcp_admin_lookup_failed', err })
      return false
    }
  }

  return isAllowedMcpAdmin(user)
}

export function buildBetterAuthOptions(payload?: BasePayload): BetterAuthOptions {
  const baseURL = getAuthBaseURL()
  const resource = getMcpResourceURL()

  return {
    appName: 'Fazenda Lermen',
    baseURL,
    trustedOrigins: [baseURL],
    user: {
      additionalFields: {
        phone: {
          type: 'string',
          required: false,
          input: true,
        },
        roles: {
          type: 'string[]',
          defaultValue: ['customer'],
          input: false,
        },
      },
    },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (
          process.env.DISABLE_AUTH_RATE_LIMIT !== 'true' &&
          AUTH_RATE_LIMITED_PATHS.some((prefix) => ctx.path.startsWith(prefix))
        ) {
          const defaultMax = process.env.NODE_ENV === 'production' ? 30 : 300
          const maxRequests = parsePositiveInt(process.env.AUTH_RATE_LIMIT_MAX, defaultMax)
          const windowMs = parsePositiveInt(process.env.AUTH_RATE_LIMIT_WINDOW_MS, 60_000)
          const ip = getClientIpFromHeaders(ctx.headers)
          const rate = await checkSharedRateLimit(
            payload,
            authRateLimiter,
            `auth:${ip}`,
            maxRequests,
            windowMs,
          )
          if (!rate.allowed) {
            throw new APIError('TOO_MANY_REQUESTS', {
              message: 'Muitas tentativas. Aguarde um instante e tente novamente.',
            })
          }
        }

        if (ctx.path === '/send-verification-email' && !(await getSessionFromCtx(ctx))) {
          throw new APIError('UNAUTHORIZED')
        }
        if (ctx.path !== '/oauth2/consent') return

        const body = ctx.body as Record<string, unknown> | undefined
        if (body?.accept !== true) return
        if (!requestsAdminMcpAccess(body, resource)) return

        const session = await getSessionFromCtx(ctx)
        const sessionUser = session?.user as
          | (Record<string, unknown> & { id?: number | string | null })
          | undefined

        if (!sessionUser) {
          throw new APIError('FORBIDDEN', {
            message: 'Apenas contas com permissão de administrador podem autorizar escopos MCP.',
          })
        }

        const isAdminUser = await verifyAllowedMcpAdmin(payload, sessionUser)

        if (!isAdminUser) {
          throw new APIError('FORBIDDEN', {
            message: 'Apenas contas com permissão de administrador podem autorizar escopos MCP.',
          })
        }
      }),
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const name = user.name?.trim()
            if (!name) throw new APIError('BAD_REQUEST', { message: 'O nome é obrigatório.' })
            const rawPhone = typeof user.phone === 'string' ? user.phone.trim() : ''
            if (rawPhone) {
              const normalized = normalizeBuyerPhone(rawPhone)
              if (!normalized) throw new APIError('BAD_REQUEST', { message: phoneError })
              return { data: { ...user, name, phone: normalized } }
            }
            return { data: { ...user, name, phone: undefined } }
          },
        },
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      expiresIn: 3600,
      async sendVerificationEmail({ user, token, url }) {
        if (!payload) throw new Error('Email transport unavailable')
        await payload.sendEmail({ to: user.email, ...verificationEmail(baseURL, token, url) })
      },
    },
    rateLimit: { customRules: { '/send-verification-email': { window: 60, max: 3 } } },
    emailAndPassword: {
      enabled: true,
      async sendResetPassword({ user, url }) {
        if (!payload) return
        try {
          await payload.sendEmail({
            to: user.email,
            subject: 'Redefinição de senha — Fazenda Lermen',
            html: `<p>Olá${user.name ? `, ${user.name}` : ''}.</p><p>Recebemos uma solicitação para redefinir sua senha na Fazenda Lermen.</p><p><a href="${url}">Clique aqui para definir uma nova senha</a></p><p>Se você não solicitou isso, ignore este e-mail.</p>`,
            text: `Acesse o link para redefinir sua senha na Fazenda Lermen: ${url}`,
          })
        } catch (err) {
          payload.logger.error({ event: 'auth.reset_email_failed', err })
          throw err
        }
      },
    },
    plugins: [
      passkey({
        rpID: getRpID(baseURL),
        rpName: 'Fazenda Lermen',
        origin: baseURL,
      }),
      jwt(),
      mcp({
        loginPage: '/entrar',
        consentPage: '/consentimento',
        resource,
        scopes: ['openid', 'profile', 'email', 'offline_access', ...MCP_SCOPES],
        allowDynamicClientRegistration: process.env.MCP_ALLOW_DCR === 'true',
        allowUnauthenticatedClientRegistration: false,
        clientPrivileges: async ({ user }) => {
          const allowed = await verifyAllowedMcpAdmin(payload, user)
          if (!allowed) {
            throw new APIError('FORBIDDEN', {
              message: 'Apenas administradores autorizados podem gerenciar credenciais OAuth/MCP.',
            })
          }
          return true
        },
        resourcePrivileges: async ({ user }) => {
          const allowed = await verifyAllowedMcpAdmin(payload, user)
          if (!allowed) {
            throw new APIError('FORBIDDEN', {
              message: 'Apenas administradores autorizados podem gerenciar credenciais OAuth/MCP.',
            })
          }
          return true
        },
      }),
      cimd({
        fetchClientMetadataResource,
        metadataProfile: 'mcp-2026-07-28',
      }),
    ],
  }
}

/**
 * Static options snapshot used by `betterAuthCollections()` at config build time
 * so Payload generates all required Better Auth collections (sessions, accounts,
 * verifications, passkeys, jwks, oauthClients, oauthAccessTokens, etc.).
 */
export const betterAuthOptions: BetterAuthOptions = buildBetterAuthOptions()
