import type { BetterAuthOptions } from 'better-auth'
import { APIError } from 'better-auth/api'
import { jwt } from 'better-auth/plugins'
import { passkey } from '@better-auth/passkey'
import { mcp } from '@better-auth/mcp'
import { cimd } from '@better-auth/cimd'
import { fetchClientMetadataResource } from '@better-auth/cimd/node'
import type { BasePayload } from 'payload'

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

export function buildBetterAuthOptions(payload?: BasePayload): BetterAuthOptions {
  const baseURL = getAuthBaseURL()
  const resource = getMcpResourceURL()

  return {
    appName: 'Fazenda Lermen',
    baseURL,
    trustedOrigins: [baseURL],
    user: {
      additionalFields: {
        roles: {
          type: 'string[]',
          defaultValue: ['customer'],
          input: false,
        },
      },
    },
    databaseHooks: {
      user: {
        create: {
          before: async (user) => {
            const name = user.name?.trim()
            if (!name) throw new APIError('BAD_REQUEST', { message: 'O nome é obrigatório.' })
            return { data: { ...user, name } }
          },
        },
      },
    },
    emailAndPassword: {
      enabled: true,
      async sendResetPassword({ user, url }) {
        if (!payload) return
        await payload.sendEmail({
          to: user.email,
          subject: 'Redefinição de senha — Fazenda Lermen',
          html: `<p>Olá${user.name ? `, ${user.name}` : ''}.</p><p>Recebemos uma solicitação para redefinir sua senha na Fazenda Lermen.</p><p><a href="${url}">Clique aqui para definir uma nova senha</a></p><p>Se você não solicitou isso, ignore este e-mail.</p>`,
          text: `Acesse o link para redefinir sua senha na Fazenda Lermen: ${url}`,
        })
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
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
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
