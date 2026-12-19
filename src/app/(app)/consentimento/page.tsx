import type { Metadata } from 'next'
import { headers as getHeaders } from 'next/headers.js'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { ConsentForm } from '@/components/forms/ConsentForm'
import { isAllowedMcpAdmin, MCP_SCOPES } from '@/lib/auth/options'
import configPromise from '@payload-config'

const ADMIN_ONLY_SCOPES = new Set<string>(MCP_SCOPES)

type SearchParams = Promise<Record<string, string | string[] | undefined>>

export default async function ConsentPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams
  const query = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (typeof value === 'string') {
      query.set(key, value)
    } else if (Array.isArray(value)) {
      for (const item of value) query.append(key, item)
    }
  }

  const oauthQuery = query.toString()
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  if (!user) {
    const returnTo = oauthQuery ? `/consentimento?${oauthQuery}` : '/consentimento'
    redirect(`/entrar?redirect=${encodeURIComponent(returnTo)}`)
  }

  const clientId = typeof params.client_id === 'string' ? params.client_id : 'Cliente MCP'
  const rawScope = typeof params.scope === 'string' ? params.scope : ''
  const scopes = rawScope.split(/\s+/).filter(Boolean)

  const requestsAdminScope = scopes.some((scope) => ADMIN_ONLY_SCOPES.has(scope))
  const isAdminUser = isAllowedMcpAdmin(user)

  return (
    <div className="container my-16 max-w-xl space-y-6">
      <h1 className="text-2xl font-semibold">Autorizar conexão</h1>

      {requestsAdminScope && !isAdminUser ? (
        <div className="border-destructive/40 bg-destructive/10 rounded-lg border p-6 text-sm">
          Apenas contas com permissão de <strong>administrador</strong> podem autorizar escopos de
          gestão MCP da Fazenda Lermen.
        </div>
      ) : (
        <ConsentForm clientId={clientId} oauthQuery={oauthQuery} scopes={scopes} />
      )}
    </div>
  )
}

export const metadata: Metadata = {
  title: 'Autorizar acesso | Fazenda Lermen',
  description: 'Confirme as permissões solicitadas para conectar um cliente externo.',
  robots: {
    follow: false,
    index: false,
  },
}
