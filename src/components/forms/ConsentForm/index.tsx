'use client'

import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import type React from 'react'
import { useState } from 'react'

const SCOPE_LABELS: Record<string, string> = {
  openid: 'Identificar sua conta',
  profile: 'Ler seu nome e perfil básico',
  email: 'Ler seu endereço de e-mail',
  offline_access: 'Manter a conexão ativa (refresh token)',
  'mcp:read': 'Consultar catálogo, estoque e pedidos via MCP',
  'products:write': 'Criar e editar anúncios de animais e lotes',
  'orders:approve': 'Aprovar, atualizar ou cancelar pedidos',
}

const WRITE_SCOPES = new Set(['products:write', 'orders:approve'])

type Props = {
  clientId: string
  oauthQuery: string
  scopes: string[]
}

export const ConsentForm: React.FC<Props> = ({ clientId, oauthQuery, scopes }) => {
  const [submitting, setSubmitting] = useState<'accept' | 'readOnly' | 'deny' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const readOnlyScopes = scopes.filter((scope) => !WRITE_SCOPES.has(scope))
  const canGrantReadOnly =
    scopes.some((scope) => WRITE_SCOPES.has(scope)) && readOnlyScopes.includes('mcp:read')

  const handleDecision = async (
    accept: boolean,
    grantedScopes: string[] = scopes,
    mode: 'accept' | 'readOnly' | 'deny' = accept ? 'accept' : 'deny',
  ) => {
    setSubmitting(mode)
    setError(null)
    try {
      const response = await fetch('/api/auth/oauth2/consent', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          accept,
          scope: grantedScopes.join(' '),
          oauth_query: oauthQuery,
        }),
      })

      const data = (await response.json().catch(() => null)) as {
        message?: string
        redirect_uri?: string
        url?: string
      } | null

      if (!response.ok) {
        setError(data?.message || 'Não foi possível concluir a autorização.')
        setSubmitting(null)
        return
      }

      const redirectTarget = data?.redirect_uri || data?.url
      if (redirectTarget) {
        window.location.href = redirectTarget
        return
      }

      setError('Resposta de autorização sem endereço de retorno.')
      setSubmitting(null)
    } catch {
      setError('Erro de comunicação ao processar o consentimento.')
      setSubmitting(null)
    }
  }

  return (
    <div className="space-y-6">
      <Message error={error} />

      <div className="space-y-4 rounded-lg border p-6">
        <p className="text-muted-foreground text-sm">
          O aplicativo <span className="text-foreground font-mono font-medium">{clientId}</span>{' '}
          está solicitando as seguintes permissões na sua conta:
        </p>

        <ul className="list-disc space-y-2 pl-5 text-sm">
          {scopes.map((scope) => (
            <li key={scope}>
              <span className="font-medium">{SCOPE_LABELS[scope] || scope}</span>{' '}
              <span className="text-muted-foreground font-mono text-xs">({scope})</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="flex flex-wrap gap-4">
        <Button
          disabled={submitting !== null}
          onClick={() => handleDecision(false, scopes, 'deny')}
          size="lg"
          type="button"
          variant="outline"
        >
          {submitting === 'deny' ? 'Recusando...' : 'Recusar'}
        </Button>
        {canGrantReadOnly ? (
          <Button
            disabled={submitting !== null}
            onClick={() => handleDecision(true, readOnlyScopes, 'readOnly')}
            size="lg"
            type="button"
            variant="secondary"
          >
            {submitting === 'readOnly' ? 'Autorizando...' : 'Autorizar somente leitura'}
          </Button>
        ) : null}
        <Button
          disabled={submitting !== null}
          onClick={() => handleDecision(true, scopes, 'accept')}
          size="lg"
          type="button"
          variant="default"
        >
          {submitting === 'accept' ? 'Autorizando...' : 'Autorizar acesso'}
        </Button>
      </div>
    </div>
  )
}
