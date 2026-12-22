'use client'

import { Check, Copy, Eye, EyeOff, KeyRound, RefreshCw, ShieldAlert, Trash2 } from 'lucide-react'
import type React from 'react'
import { useId, useState } from 'react'
import { toast } from 'sonner'

import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  DEFAULT_MUSE_REDIRECT_URIS,
  mapBetterAuthOAuthClient,
  MUSE_SCOPE_PRESETS,
  type MuseOAuthClient,
  type MuseScopePresetKey,
  parseRedirectUrisInput,
} from '@/lib/mcp/museClients'
import { cn } from '@/utilities/cn'

type Props = {
  authBaseUrl: string
  initialClients: MuseOAuthClient[]
  mcpUrl: string
}

type RevealedCredential = {
  clientId: string
  clientSecret: string
  mode: 'created' | 'rotated'
  name: string
}

type BetterAuthClientResponse = {
  client_id?: string
  client_id_issued_at?: number | null
  client_name?: string | null
  client_secret?: string | null
  disabled?: boolean | null
  error_description?: string
  message?: string
  redirect_uris?: unknown
  scope?: string | null
  token_endpoint_auth_method?: string | null
}

function CopyButton({ label, value }: { label?: string; value: string }) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      toast.success('Copiado para a área de transferência.')
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error('Não foi possível copiar automaticamente.')
    }
  }

  return (
    <Button
      aria-label={label ? `Copiar ${label}` : 'Copiar'}
      onClick={handleCopy}
      size="sm"
      type="button"
      variant="outline"
    >
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
      <span>{copied ? 'Copiado' : label || 'Copiar'}</span>
    </Button>
  )
}

function formatDatePtBR(value: string | null): string {
  if (!value) return 'Data não informada'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Data não informada'
  return date.toLocaleString('pt-BR', {
    dateStyle: 'short',
    timeStyle: 'short',
  })
}

function formatAuthMethod(method: string): string {
  if (method === 'client_secret_post') return 'Corpo do formulário (POST)'
  if (method === 'client_secret_basic') return 'HTTP Basic'
  return method
}

export const MuseIntegrationManager: React.FC<Props> = ({
  authBaseUrl,
  initialClients,
  mcpUrl,
}) => {
  const formId = useId()
  const [clients, setClients] = useState<MuseOAuthClient[]>(initialClients)
  const [clientName, setClientName] = useState('Muse AI — Fazenda Lermen')
  const [presetKey, setPresetKey] = useState<MuseScopePresetKey>('fullAccess')
  const [redirectUrisText, setRedirectUrisText] = useState(DEFAULT_MUSE_REDIRECT_URIS.join('\n'))
  const [authMethod, setAuthMethod] = useState<'client_secret_basic' | 'client_secret_post'>(
    'client_secret_basic',
  )
  const [creating, setCreating] = useState(false)
  const [rotatingClientId, setRotatingClientId] = useState<string | null>(null)
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null)
  const [revokingClientId, setRevokingClientId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [revealedCredential, setRevealedCredential] = useState<RevealedCredential | null>(null)
  const [showSecretValue, setShowSecretValue] = useState(true)

  const metadataUrl = `${authBaseUrl}/.well-known/oauth-protected-resource`

  const serverRows = [
    { label: 'URL do servidor MCP', value: mcpUrl },
    { label: 'Resource (Recurso OAuth)', value: mcpUrl },
    { label: 'Descoberta OAuth (Protected Resource Metadata)', value: metadataUrl },
    { label: 'Escopos (Somente leitura)', value: MUSE_SCOPE_PRESETS.readOnly.museScopeString },
    { label: 'Escopos (Operação completa)', value: MUSE_SCOPE_PRESETS.fullAccess.museScopeString },
  ]

  const handleCreateClient = async (event: React.FormEvent) => {
    event.preventDefault()
    setError(null)

    const trimmedName = clientName.trim()
    if (!trimmedName) {
      setError('Informe um nome para identificar a credencial.')
      return
    }

    const parsedUris = parseRedirectUrisInput(redirectUrisText)
    if (parsedUris.error) {
      setError(parsedUris.error)
      return
    }

    const preset = MUSE_SCOPE_PRESETS[presetKey]
    setCreating(true)

    try {
      const response = await fetch('/api/auth/oauth2/create-client', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_name: trimmedName,
          redirect_uris: parsedUris.uris,
          grant_types: ['authorization_code', 'refresh_token'],
          response_types: ['code'],
          token_endpoint_auth_method: authMethod,
          scope: preset.scopes.join(' '),
        }),
      })

      const data = (await response.json().catch(() => null)) as BetterAuthClientResponse | null

      if (!response.ok || !data?.client_id || !data?.client_secret) {
        setError(
          data?.message ||
            data?.error_description ||
            'Não foi possível gerar o Client ID e o Client Secret.',
        )
        return
      }

      const createdClient = mapBetterAuthOAuthClient({
        client_id: data.client_id,
        client_name: data.client_name ?? trimmedName,
        redirect_uris: data.redirect_uris ?? parsedUris.uris,
        scope: data.scope ?? preset.scopes.join(' '),
        token_endpoint_auth_method: data.token_endpoint_auth_method ?? authMethod,
        client_id_issued_at: data.client_id_issued_at ?? Math.floor(Date.now() / 1000),
        disabled: data.disabled ?? false,
      })

      setClients((prev) => [
        createdClient,
        ...prev.filter((c) => c.clientId !== createdClient.clientId),
      ])
      setRevealedCredential({
        clientId: data.client_id,
        clientSecret: data.client_secret,
        mode: 'created',
        name: createdClient.name,
      })
      setShowSecretValue(true)
      toast.success('Credenciais geradas com sucesso. Copie o Client Secret agora.')
    } catch {
      setError('Erro de comunicação ao gerar as credenciais OAuth.')
    } finally {
      setCreating(false)
    }
  }

  const handleRotateSecret = async (client: MuseOAuthClient) => {
    setError(null)
    setRotatingClientId(client.clientId)

    try {
      const response = await fetch('/api/auth/oauth2/client/rotate-secret', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: client.clientId,
        }),
      })

      const data = (await response.json().catch(() => null)) as BetterAuthClientResponse | null

      if (!response.ok || !data?.client_secret) {
        setError(
          data?.message || data?.error_description || 'Não foi possível gerar um novo secret.',
        )
        return
      }

      setRevealedCredential({
        clientId: client.clientId,
        clientSecret: data.client_secret,
        mode: 'rotated',
        name: client.name,
      })
      setShowSecretValue(true)
      toast.success('Novo Client Secret gerado. O segredo anterior foi invalidado.')
    } catch {
      setError('Erro de comunicação ao rotacionar o Client Secret.')
    } finally {
      setRotatingClientId(null)
    }
  }

  const handleRevokeClient = async (clientId: string) => {
    setError(null)
    setRevokingClientId(clientId)

    try {
      const response = await fetch('/api/auth/oauth2/delete-client', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          client_id: clientId,
        }),
      })

      if (!response.ok) {
        const data = (await response.json().catch(() => null)) as BetterAuthClientResponse | null
        setError(
          data?.message || data?.error_description || 'Não foi possível revogar a credencial.',
        )
        return
      }

      setClients((prev) => prev.filter((item) => item.clientId !== clientId))
      setConfirmRevokeId((prev) => (prev === clientId ? null : prev))
      setRevealedCredential((prev) => (prev?.clientId === clientId ? null : prev))
      toast.success('Credencial revogada com sucesso.')
    } catch {
      setError('Erro de comunicação ao revogar a credencial.')
    } finally {
      setRevokingClientId(null)
    }
  }

  return (
    <div className="flex flex-col gap-8">
      {/* Seção 1: Introdução e dados do servidor MCP */}
      <section className="bg-primary-foreground rounded-lg border p-6 md:p-8">
        <div className="mb-6 space-y-2">
          <h1 className="text-3xl font-medium">Integração com Muse AI (MCP)</h1>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Conecte sua conta de administrador da Fazenda Lermen ao <strong>Muse AI</strong> usando
            OAuth 2.1 com PKCE. Gere credenciais individuais abaixo e siga o tutorial passo a passo
            para configurar o conector privado.
          </p>
        </div>

        <div className="space-y-3">
          {serverRows.map((row) => (
            <div
              key={row.label}
              className="bg-background flex flex-col gap-3 rounded-md border p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0 space-y-1">
                <p className="text-muted-foreground text-xs font-medium tracking-wide uppercase">
                  {row.label}
                </p>
                <p className="font-mono text-sm break-all">{row.value}</p>
              </div>
              <CopyButton value={row.value} />
            </div>
          ))}
        </div>
      </section>

      {/* Seção 2: Gerador e gerenciador de Client ID / Client Secret */}
      <section className="bg-primary-foreground space-y-6 rounded-lg border p-6 md:p-8">
        <div className="space-y-2">
          <h2 className="flex items-center gap-2 text-2xl font-medium">
            <KeyRound className="size-5" />
            <span>Gerar Client ID e Client Secret</span>
          </h2>
          <p className="text-muted-foreground text-sm leading-relaxed">
            Crie uma credencial exclusiva para o seu usuário administrador. Nunca compartilhe o{' '}
            <code>Client Secret</code> por WhatsApp, e-mail ou chat.
          </p>
        </div>

        <Message error={error} />

        {revealedCredential ? (
          <div
            className="space-y-4 rounded-lg border border-amber-500/40 bg-amber-50 p-5 text-amber-950"
            data-testid="revealed-credentials"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="mt-0.5 size-5 shrink-0 text-amber-700" />
              <div className="space-y-1">
                <p className="font-semibold">
                  {revealedCredential.mode === 'rotated'
                    ? `Novo Client Secret gerado para "${revealedCredential.name}"`
                    : `Credenciais geradas para "${revealedCredential.name}"`}
                </p>
                <p className="text-sm text-amber-900">
                  Copie o Client Secret agora. Por segurança, ele é exibido apenas uma vez e fica
                  armazenado como hash no servidor. Nunca compartilhe essas credenciais por
                  WhatsApp, e-mail ou chat.
                </p>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex flex-col gap-2 rounded-md border border-amber-300 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-muted-foreground text-xs font-medium uppercase">Client ID</p>
                  <p className="font-mono text-sm break-all" data-testid="revealed-client-id">
                    {revealedCredential.clientId}
                  </p>
                </div>
                <CopyButton label="Copiar Client ID" value={revealedCredential.clientId} />
              </div>

              <div className="flex flex-col gap-2 rounded-md border border-amber-300 bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="text-muted-foreground text-xs font-medium uppercase">
                    Client Secret
                  </p>
                  <p className="font-mono text-sm break-all" data-testid="revealed-client-secret">
                    {showSecretValue
                      ? revealedCredential.clientSecret
                      : '••••••••••••••••••••••••••••••••'}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    onClick={() => setShowSecretValue((prev) => !prev)}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {showSecretValue ? (
                      <EyeOff className="size-3.5" />
                    ) : (
                      <Eye className="size-3.5" />
                    )}
                    <span>{showSecretValue ? 'Mascarar' : 'Mostrar'}</span>
                  </Button>
                  <CopyButton
                    label="Copiar Client Secret"
                    value={revealedCredential.clientSecret}
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <Button
                onClick={() => setRevealedCredential(null)}
                size="sm"
                type="button"
                variant="outline"
              >
                Ocultar credenciais
              </Button>
            </div>
          </div>
        ) : null}

        <form className="space-y-6" onSubmit={handleCreateClient}>
          <div className="space-y-2">
            <Label htmlFor={`${formId}-name`}>Nome da credencial</Label>
            <Input
              id={`${formId}-name`}
              onChange={(event) => setClientName(event.target.value)}
              placeholder="Ex.: Muse AI — Renato"
              type="text"
              value={clientName}
            />
          </div>

          <div className="space-y-3">
            <Label>Nível de permissão</Label>
            <div className="grid gap-3 md:grid-cols-2">
              {(['readOnly', 'fullAccess'] as const).map((key) => {
                const preset = MUSE_SCOPE_PRESETS[key]
                const selected = presetKey === key
                return (
                  <button
                    key={key}
                    className={cn(
                      'rounded-md border p-4 text-left transition-colors',
                      selected
                        ? 'border-primary bg-background ring-primary/20 ring-2'
                        : 'border-border bg-background/60 hover:bg-background',
                    )}
                    onClick={() => setPresetKey(key)}
                    type="button"
                  >
                    <p className="text-sm font-medium">{preset.label}</p>
                    <p className="text-muted-foreground mt-1 text-xs leading-relaxed">
                      {preset.description}
                    </p>
                    <p className="text-muted-foreground mt-2 font-mono text-[11px] break-all">
                      {preset.museScopeString}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor={`${formId}-redirect-uris`}>
              URLs de redirecionamento (Redirect URIs)
            </Label>
            <Textarea
              className="font-mono text-xs"
              id={`${formId}-redirect-uris`}
              onChange={(event) => setRedirectUrisText(event.target.value)}
              rows={3}
              value={redirectUrisText}
            />
            <p className="text-muted-foreground text-xs">
              Informe uma URL por linha, obrigatoriamente em <code>https://</code>. Os endereços
              padrão do Muse AI já estão preenchidos; adicione outra URL caso o Muse exiba um
              callback diferente na configuração do conector.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor={`${formId}-auth-method`}>
              Método de autenticação no endpoint de token
            </Label>
            <select
              className="border-input bg-background flex h-9 w-full max-w-md rounded-md border px-3 py-1 text-sm shadow-xs"
              id={`${formId}-auth-method`}
              onChange={(event) =>
                setAuthMethod(event.target.value as 'client_secret_basic' | 'client_secret_post')
              }
              value={authMethod}
            >
              <option value="client_secret_basic">HTTP Basic (padrão recomendado)</option>
              <option value="client_secret_post">Corpo do formulário (POST)</option>
            </select>
          </div>

          <Button disabled={creating} size="lg" type="submit">
            <KeyRound className="size-4" />
            <span>{creating ? 'Gerando credenciais...' : 'Gerar Client ID e Client Secret'}</span>
          </Button>
        </form>

        <div className="space-y-4 border-t pt-6">
          <h3 className="text-lg font-medium">Credenciais geradas nesta conta</h3>

          {clients.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              Nenhuma credencial OAuth criada nesta conta ainda. Use o botão acima para gerar seu
              primeiro par de Client ID e Client Secret.
            </p>
          ) : (
            <ul className="space-y-4">
              {clients.map((client) => {
                const isRotating = rotatingClientId === client.clientId
                const isConfirmingRevoke = confirmRevokeId === client.clientId
                const isRevoking = revokingClientId === client.clientId

                return (
                  <li
                    key={client.clientId}
                    className="bg-background space-y-3 rounded-md border p-4"
                    data-testid={`oauth-client-${client.clientId}`}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <p className="font-medium">{client.name}</p>
                        <p className="text-muted-foreground text-xs">
                          Criada em: {formatDatePtBR(client.createdAt)} · Autenticação:{' '}
                          {formatAuthMethod(client.tokenEndpointAuthMethod)}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          disabled={isRotating || isRevoking}
                          onClick={() => handleRotateSecret(client)}
                          size="sm"
                          type="button"
                          variant="outline"
                        >
                          <RefreshCw className={cn('size-3.5', isRotating && 'animate-spin')} />
                          <span>{isRotating ? 'Gerando...' : 'Gerar novo secret'}</span>
                        </Button>

                        {isConfirmingRevoke ? (
                          <>
                            <Button
                              disabled={isRevoking}
                              onClick={() => handleRevokeClient(client.clientId)}
                              size="sm"
                              type="button"
                              variant="destructive"
                            >
                              {isRevoking ? 'Revogando...' : 'Confirmar revogação'}
                            </Button>
                            <Button
                              disabled={isRevoking}
                              onClick={() => setConfirmRevokeId(null)}
                              size="sm"
                              type="button"
                              variant="ghost"
                            >
                              Cancelar
                            </Button>
                          </>
                        ) : (
                          <Button
                            disabled={isRotating || isRevoking}
                            onClick={() => setConfirmRevokeId(client.clientId)}
                            size="sm"
                            type="button"
                            variant="outline"
                          >
                            <Trash2 className="size-3.5" />
                            <span>Revogar</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-col gap-2 rounded border p-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <p className="text-muted-foreground text-[11px] uppercase">Client ID</p>
                        <p className="font-mono text-xs break-all">{client.clientId}</p>
                      </div>
                      <CopyButton label="Copiar ID" value={client.clientId} />
                    </div>

                    <div className="grid gap-3 text-xs md:grid-cols-2">
                      <div>
                        <p className="text-muted-foreground mb-1 font-medium">Escopos permitidos</p>
                        <p className="font-mono break-all">
                          {client.scopes.length > 0 ? client.scopes.join(' ') : '—'}
                        </p>
                      </div>
                      <div>
                        <p className="text-muted-foreground mb-1 font-medium">Redirect URIs</p>
                        <ul className="space-y-1 font-mono">
                          {client.redirectUris.map((uri) => (
                            <li key={uri} className="break-all">
                              {uri}
                            </li>
                          ))}
                        </ul>
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Seção 3: Tutorial passo a passo em PT-BR */}
      <section className="bg-primary-foreground space-y-6 rounded-lg border p-6 md:p-8">
        <h2 className="text-2xl font-medium">
          Tutorial passo a passo: como integrar com o Muse AI
        </h2>

        <ol className="space-y-6 text-sm leading-relaxed">
          <li className="space-y-2">
            <h3 className="text-base font-medium">
              1. Gere suas credenciais individuais (ou use CIMD)
            </h3>
            <p className="text-muted-foreground">
              Cada administrador deve usar a própria conta em <code>{authBaseUrl}/entrar</code> e
              gerar um par individual de <strong>Client ID</strong> e <strong>Client Secret</strong>{' '}
              no formulário acima. Assim é possível revogar o acesso de uma pessoa sem afetar os
              demais. Se o seu fluxo do Muse AI suportar{' '}
              <strong>CIMD (Client ID Metadata Document)</strong>, o servidor já anuncia suporte
              automático (<code>client_id_metadata_document_supported: true</code>) sem necessidade
              de secret compartilhado.
            </p>
          </li>

          <li className="space-y-2">
            <h3 className="text-base font-medium">2. Adicione o conector MCP privado no Muse AI</h3>
            <p className="text-muted-foreground">
              No Muse AI, crie um novo conector MCP privado/customizado e preencha os campos abaixo:
            </p>
            <ul className="bg-background list-disc space-y-1 rounded-md border p-4 pl-8 text-xs sm:text-sm">
              <li>
                <strong>Nome:</strong> Fazenda Lermen Admin
              </li>
              <li>
                <strong>MCP URL:</strong> <code>{mcpUrl}</code>
              </li>
              <li>
                <strong>Resource:</strong> <code>{mcpUrl}</code>
              </li>
              <li>
                <strong>Autenticação:</strong> OAuth 2.1 — Authorization Code + PKCE (S256)
              </li>
              <li>
                <strong>Client ID:</strong> o ID exibido ao gerar a credencial acima
              </li>
              <li>
                <strong>Client Secret:</strong> o secret exibido uma única vez na criação/rotação
              </li>
              <li>
                <strong>Escopos:</strong> <code>{MUSE_SCOPE_PRESETS.readOnly.museScopeString}</code>{' '}
                (somente leitura) ou <code>{MUSE_SCOPE_PRESETS.fullAccess.museScopeString}</code>{' '}
                (operação completa)
              </li>
              <li>
                <strong>Redirect URIs permitidas:</strong>{' '}
                <code>{DEFAULT_MUSE_REDIRECT_URIS.join(', ')}</code> (se o Muse mostrar outra URL,
                inclua-a ao gerar a credencial)
              </li>
            </ul>
          </li>

          <li className="space-y-2">
            <h3 className="text-base font-medium">
              3. Faça login com sua conta e aprove o consentimento
            </h3>
            <p className="text-muted-foreground">
              Ao conectar, o Muse AI abrirá <code>{authBaseUrl}/entrar</code> e depois a tela de
              consentimento em <code>{authBaseUrl}/consentimento</code>. Revise as permissões
              solicitadas. Se quiser começar com mais segurança, você pode clicar em{' '}
              <strong>&ldquo;Autorizar somente leitura&rdquo;</strong> mesmo quando o cliente pedir
              escopos de escrita.
            </p>
          </li>

          <li className="space-y-2">
            <h3 className="text-base font-medium">4. Faça o primeiro teste de leitura</h3>
            <p className="text-muted-foreground">
              Antes de criar ou editar qualquer registro, peça ao Muse AI para executar uma consulta
              de leitura, como:
            </p>
            <ul className="text-muted-foreground list-disc space-y-1 pl-6">
              <li>
                <em>&ldquo;Mostre o resumo da loja Fazenda Lermen&rdquo;</em> (
                <code>get_store_summary</code>)
              </li>
              <li>
                <em>&ldquo;Liste os últimos pedidos pendentes&rdquo;</em> (<code>list_orders</code>)
              </li>
              <li>
                <em>&ldquo;Liste os produtos publicados e em rascunho&rdquo;</em> (
                <code>list_products</code>)
              </li>
              <li>
                <em>&ldquo;Envie esta foto e anexe à galeria do anúncio&rdquo;</em> (
                <code>upload_media</code>)
              </li>
            </ul>
          </li>

          <li className="space-y-2">
            <h3 className="text-base font-medium">
              5. Ferramentas disponíveis e boas práticas de segurança
            </h3>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="bg-background rounded-md border p-4">
                <p className="mb-2 font-medium">Leitura (mcp:read)</p>
                <ul className="text-muted-foreground list-disc space-y-1 pl-5 font-mono text-xs">
                  <li>get_store_summary</li>
                  <li>list_products</li>
                  <li>get_product</li>
                  <li>list_categories</li>
                  <li>list_variant_types</li>
                  <li>list_media</li>
                  <li>get_media</li>
                  <li>list_herd_groups</li>
                  <li>list_orders</li>
                  <li>get_order</li>
                  <li>list_form_submissions</li>
                </ul>
              </div>
              <div className="bg-background space-y-3 rounded-md border p-4">
                <div>
                  <p className="mb-2 font-medium">
                    Mídia, catálogo, variantes, categorias e rebanhos (products:write)
                  </p>
                  <ul className="text-muted-foreground list-disc space-y-1 pl-5 font-mono text-xs">
                    <li>upload_media</li>
                    <li>update_media</li>
                    <li>delete_media</li>
                    <li>create_product</li>
                    <li>update_product</li>
                    <li>update_product_gallery</li>
                    <li>delete_product</li>
                    <li>create_variant</li>
                    <li>update_variant</li>
                    <li>delete_variant</li>
                    <li>create_category</li>
                    <li>update_category</li>
                    <li>create_herd_group</li>
                    <li>update_herd_group</li>
                  </ul>
                </div>
                <div>
                  <p className="mb-2 font-medium">Pedidos e reservas (orders:approve)</p>
                  <ul className="text-muted-foreground list-disc space-y-1 pl-5 font-mono text-xs">
                    <li>update_order_status</li>
                    <li>update_order_details</li>
                    <li>expire_stale_reservations</li>
                  </ul>
                </div>
              </div>
            </div>
            <p className="text-muted-foreground">
              Todas as chamadas são auditadas com o ID do administrador autenticado. Em caso de
              suspeita de vazamento, clique em <strong>&ldquo;Gerar novo secret&rdquo;</strong> ou{' '}
              <strong>&ldquo;Revogar&rdquo;</strong> nesta página. Remover o papel{' '}
              <code>admin</code> do usuário também revoga o acesso imediatamente no servidor.
            </p>
          </li>
        </ol>
      </section>
    </div>
  )
}
