export const DEFAULT_MUSE_REDIRECT_URIS = [
  'https://agent.meta.ai/api/hatch/oauth/callback',
  'https://muse.ai/api/hatch/oauth/callback',
] as const

export type MuseScopePresetKey = 'readOnly' | 'fullAccess'

export type MuseScopePreset = {
  key: MuseScopePresetKey
  label: string
  description: string
  scopes: readonly string[]
  museScopeString: string
}

export const MUSE_SCOPE_PRESETS: Record<MuseScopePresetKey, MuseScopePreset> = {
  readOnly: {
    key: 'readOnly',
    label: 'Somente leitura',
    description:
      'Consultar catálogo, estoque, categorias, resumo da loja e pedidos sem alterar dados.',
    scopes: ['openid', 'profile', 'email', 'offline_access', 'mcp:read'],
    museScopeString: 'mcp:read offline_access',
  },
  fullAccess: {
    key: 'fullAccess',
    label: 'Operação completa',
    description:
      'Leitura completa, criação/edição de anúncios de animais e aprovação/atualização de pedidos.',
    scopes: [
      'openid',
      'profile',
      'email',
      'offline_access',
      'mcp:read',
      'products:write',
      'orders:approve',
    ],
    museScopeString: 'mcp:read products:write orders:approve offline_access',
  },
}

export type MuseOAuthClient = {
  clientId: string
  name: string
  redirectUris: string[]
  scopes: string[]
  tokenEndpointAuthMethod: string
  createdAt: string | null
  disabled: boolean
}

function toStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter(
      (item): item is string => typeof item === 'string' && item.trim().length > 0,
    )
  }
  if (typeof value === 'string') {
    return value
      .split(/\s+/)
      .map((item) => item.trim())
      .filter(Boolean)
  }
  return []
}

export function mapPayloadOAuthClient(doc: {
  clientId: string
  name?: string | null
  redirectUris?: unknown
  scopes?: unknown
  tokenEndpointAuthMethod?: string | null
  createdAt?: string | null
  disabled?: boolean | null
}): MuseOAuthClient {
  return {
    clientId: doc.clientId,
    name: doc.name?.trim() || 'Credencial OAuth',
    redirectUris: toStringArray(doc.redirectUris),
    scopes: toStringArray(doc.scopes),
    tokenEndpointAuthMethod: doc.tokenEndpointAuthMethod || 'client_secret_basic',
    createdAt: doc.createdAt ?? null,
    disabled: Boolean(doc.disabled),
  }
}

export function mapBetterAuthOAuthClient(raw: {
  client_id: string
  client_name?: string | null
  redirect_uris?: unknown
  scope?: string | null
  token_endpoint_auth_method?: string | null
  client_id_issued_at?: number | null
  disabled?: boolean | null
}): MuseOAuthClient {
  const createdAt =
    typeof raw.client_id_issued_at === 'number' && Number.isFinite(raw.client_id_issued_at)
      ? new Date(raw.client_id_issued_at * 1000).toISOString()
      : null

  return {
    clientId: raw.client_id,
    name: raw.client_name?.trim() || 'Credencial OAuth',
    redirectUris: toStringArray(raw.redirect_uris),
    scopes: toStringArray(raw.scope),
    tokenEndpointAuthMethod: raw.token_endpoint_auth_method || 'client_secret_basic',
    createdAt,
    disabled: Boolean(raw.disabled),
  }
}

export function parseRedirectUrisInput(raw: string): { uris: string[]; error?: string } {
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)

  const uris = Array.from(new Set(lines))

  if (uris.length === 0) {
    return {
      uris: [],
      error: 'Informe ao menos uma URL de redirecionamento (Redirect URI).',
    }
  }

  for (const uri of uris) {
    let parsed: URL
    try {
      parsed = new URL(uri)
    } catch {
      return {
        uris: [],
        error: `URL de redirecionamento inválida: ${uri}`,
      }
    }

    if (parsed.protocol !== 'https:') {
      return {
        uris: [],
        error: `A URL de redirecionamento deve usar HTTPS: ${uri}`,
      }
    }

    if (parsed.username || parsed.password) {
      return {
        uris: [],
        error: `A URL de redirecionamento não pode conter credenciais: ${uri}`,
      }
    }

    if (uri.includes('#')) {
      return {
        uris: [],
        error: `A URL de redirecionamento não pode conter fragmento (#): ${uri}`,
      }
    }
  }

  return { uris }
}
