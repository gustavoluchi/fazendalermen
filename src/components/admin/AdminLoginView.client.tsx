'use client'

import { passkeyClient } from '@better-auth/passkey/client'
import { useConfig } from '@payloadcms/ui'
import { createAuthClient } from 'better-auth/react'
import { useRouter } from 'next/navigation'
import type React from 'react'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { AdminAnalyticsPreference } from '@/components/analytics/AdminAnalyticsPreference'

export type AdminLoginViewClientProps = {
  afterLoginPath?: string
  authBasePath?: string
  enableForgotPassword?: boolean
  enablePasskey?: boolean
  requiredRole?: string | string[]
  resetPasswordUrl?: string
  roleField?: string
  title?: string
}

type ViewMode = 'login' | 'forgotPassword' | 'resetSent'

function hasRequiredRole(
  user: Record<string, unknown>,
  requiredRole: string | string[] | undefined,
  roleField: string,
): boolean {
  if (!requiredRole) return true
  const rawRoles = user[roleField]
  const userRoles = Array.isArray(rawRoles)
    ? rawRoles.filter((r): r is string => typeof r === 'string')
    : typeof rawRoles === 'string'
      ? [rawRoles]
      : []
  const expected = Array.isArray(requiredRole) ? requiredRole : [requiredRole]
  return expected.some((role) => userRoles.includes(role))
}

function createAdminAuthClient(baseURL: string) {
  return createAuthClient({
    baseURL,
    plugins: [passkeyClient()],
  })
}

const cardWrapperStyle: React.CSSProperties = {
  minHeight: '100vh',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  background: 'var(--theme-bg)',
  padding: 'var(--base)',
}

const cardStyle: React.CSSProperties = {
  width: '100%',
  maxWidth: '420px',
  background: 'var(--theme-elevation-50)',
  padding: 'calc(var(--base) * 2)',
  borderRadius: 'var(--style-radius-s)',
  border: '1px solid var(--theme-elevation-150)',
}

const labelStyle: React.CSSProperties = {
  display: 'block',
  color: 'var(--theme-text)',
  fontSize: 'var(--font-size-small)',
  fontWeight: 500,
  marginBottom: 'calc(var(--base) * 0.35)',
}

const inputStyle: React.CSSProperties = {
  width: '100%',
  padding: 'calc(var(--base) * 0.65) calc(var(--base) * 0.75)',
  background: 'var(--theme-bg)',
  border: '1px solid var(--theme-elevation-300)',
  borderRadius: 'var(--style-radius-s)',
  color: 'var(--theme-text)',
  fontSize: 'var(--font-size-base)',
}

const primaryButtonStyle = (disabled: boolean): React.CSSProperties => ({
  width: '100%',
  padding: 'calc(var(--base) * 0.75)',
  background: 'var(--theme-elevation-800)',
  border: 'none',
  borderRadius: 'var(--style-radius-s)',
  color: 'var(--theme-elevation-50)',
  fontSize: 'var(--font-size-base)',
  fontWeight: 500,
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.7 : 1,
})

const secondaryButtonStyle = (disabled: boolean): React.CSSProperties => ({
  width: '100%',
  padding: 'calc(var(--base) * 0.75)',
  background: 'transparent',
  border: '1px solid var(--theme-elevation-300)',
  borderRadius: 'var(--style-radius-s)',
  color: 'var(--theme-text)',
  fontSize: 'var(--font-size-base)',
  fontWeight: 500,
  cursor: disabled ? 'not-allowed' : 'pointer',
  opacity: disabled ? 0.7 : 1,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 'calc(var(--base) * 0.5)',
})

const errorBannerStyle: React.CSSProperties = {
  marginBottom: 'var(--base)',
  padding: 'calc(var(--base) * 0.6) calc(var(--base) * 0.75)',
  borderRadius: 'var(--style-radius-s)',
  color: 'var(--theme-error-500)',
  background: 'var(--theme-error-50)',
  border: '1px solid var(--theme-error-200)',
  fontSize: 'var(--font-size-small)',
}

export function AdminLoginViewClient({
  afterLoginPath = '/admin',
  authBasePath = '/auth',
  enableForgotPassword = true,
  enablePasskey = true,
  requiredRole = 'admin',
  resetPasswordUrl = '/redefinir-senha',
  roleField = 'roles',
  title = 'Fazenda Lermen — Administração',
}: AdminLoginViewClientProps) {
  const router = useRouter()
  const { config } = useConfig()
  const apiRoute = config.routes?.api ?? '/api'
  const forgotEmailId = useId()
  const emailId = useId()
  const passwordId = useId()

  const [viewMode, setViewMode] = useState<ViewMode>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [passkeyLoading, setPasskeyLoading] = useState(false)
  const [checkingSession, setCheckingSession] = useState(true)
  const [accessDenied, setAccessDenied] = useState(false)

  const clientRef = useRef<ReturnType<typeof createAdminAuthClient> | null>(null)

  const getClient = useCallback(() => {
    if (!clientRef.current) {
      const baseURL = `${window.location.origin}${apiRoute}${authBasePath}`
      clientRef.current = createAdminAuthClient(baseURL)
    }
    return clientRef.current
  }, [apiRoute, authBasePath])

  const completeSignIn = useCallback(
    async (client: ReturnType<typeof createAdminAuthClient>) => {
      const sessionResult = await client.getSession()
      const user = sessionResult.data?.user as Record<string, unknown> | undefined
      if (!user) return 'noSession' as const
      if (!hasRequiredRole(user, requiredRole, roleField)) {
        setAccessDenied(true)
        return 'accessDenied' as const
      }
      router.push(afterLoginPath)
      router.refresh()
      return 'redirected' as const
    },
    [afterLoginPath, requiredRole, roleField, router],
  )

  useEffect(() => {
    let ignore = false
    async function checkSession() {
      try {
        const client = getClient()
        const result = await client.getSession()
        if (ignore) return
        const user = result.data?.user as Record<string, unknown> | undefined
        if (user) {
          if (hasRequiredRole(user, requiredRole, roleField)) {
            router.push(afterLoginPath)
            return
          }
          setAccessDenied(true)
        }
      } catch {
        // Sem sessão ativa — exibir formulário de login.
      }
      if (!ignore) setCheckingSession(false)
    }
    void checkSession()
    return () => {
      ignore = true
    }
  }, [afterLoginPath, getClient, requiredRole, roleField, router])

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setAccessDenied(false)

    try {
      const client = getClient()
      const result = await client.signIn.email({ email, password })

      if (result.error) {
        setError('E-mail ou senha inválidos.')
        setLoading(false)
        return
      }

      if (result.data?.user) {
        const outcome = await completeSignIn(client)
        if (outcome === 'noSession') {
          setError('Login realizado, mas não foi possível verificar a sessão.')
          setLoading(false)
        } else if (outcome === 'accessDenied') {
          setLoading(false)
        }
      } else {
        setError('Ocorreu um erro. Tente novamente.')
        setLoading(false)
      }
    } catch {
      setError('Ocorreu um erro. Tente novamente.')
      setLoading(false)
    }
  }

  async function handlePasskeySignIn() {
    if (!enablePasskey) return
    setPasskeyLoading(true)
    setError(null)
    setAccessDenied(false)

    try {
      const client = getClient()
      const result = await client.signIn.passkey()

      if (result?.error) {
        const errorCode = 'code' in result.error ? result.error.code : undefined
        const isCancelled =
          errorCode === 'AUTH_CANCELLED' || result.error.message?.toLowerCase().includes('cancel')
        setError(
          isCancelled
            ? 'O uso da chave de acesso foi cancelado ou negado.'
            : 'Não foi possível entrar com chave de acesso.',
        )
        setPasskeyLoading(false)
        return
      }

      const outcome = await completeSignIn(client)
      if (outcome === 'noSession') {
        setError('Login realizado, mas não foi possível verificar a sessão.')
        setPasskeyLoading(false)
      } else if (outcome === 'accessDenied') {
        setPasskeyLoading(false)
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'NotAllowedError') {
        setError('O uso da chave de acesso foi cancelado ou negado.')
      } else {
        setError('Não foi possível entrar com chave de acesso.')
      }
      setPasskeyLoading(false)
    }
  }

  async function handleForgotPassword(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setLoading(true)
    setError(null)

    try {
      const client = getClient()
      const redirectTo = new URL(
        resetPasswordUrl || '/redefinir-senha',
        window.location.origin,
      ).toString()
      const result = await client.requestPasswordReset({ email, redirectTo })

      if (result.error) {
        setError('Não foi possível enviar o e-mail de redefinição.')
        setLoading(false)
        return
      }

      setViewMode('resetSent')
      setLoading(false)
    } catch {
      setError('Ocorreu um erro. Tente novamente.')
      setLoading(false)
    }
  }

  async function handleSignOut() {
    try {
      const client = getClient()
      await client.signOut()
    } catch {
      // Ignora erro de logout para permitir nova tentativa.
    }
    setAccessDenied(false)
    router.refresh()
  }

  if (checkingSession) {
    return (
      <div style={cardWrapperStyle}>
        <div style={{ color: 'var(--theme-text)', opacity: 0.7 }}>Carregando...</div>
      </div>
    )
  }

  if (accessDenied) {
    return (
      <div style={cardWrapperStyle}>
        <div style={{ ...cardStyle, textAlign: 'center' }}>
          <h1
            style={{
              color: 'var(--theme-error-500)',
              fontSize: 'var(--font-size-h3)',
              fontWeight: 600,
              margin: '0 0 var(--base) 0',
            }}
          >
            Acesso negado
          </h1>
          <p
            style={{
              color: 'var(--theme-text)',
              opacity: 0.8,
              marginBottom: 'calc(var(--base) * 1.5)',
              fontSize: 'var(--font-size-small)',
            }}
          >
            Você não tem permissão para acessar o painel administrativo. Entre em contato com um
            administrador se acreditar que isso é um erro.
          </p>
          <button
            type="button"
            onClick={handleSignOut}
            style={{
              padding: 'calc(var(--base) * 0.75) calc(var(--base) * 1.5)',
              background: 'var(--theme-elevation-150)',
              border: 'none',
              borderRadius: 'var(--style-radius-s)',
              color: 'var(--theme-text)',
              fontSize: 'var(--font-size-base)',
              cursor: 'pointer',
            }}
          >
            Sair e tentar novamente
          </button>
        </div>
      </div>
    )
  }

  if (viewMode === 'resetSent') {
    return (
      <div style={cardWrapperStyle}>
        <div style={{ ...cardStyle, textAlign: 'center' }}>
          <div
            aria-hidden="true"
            style={{
              width: '64px',
              height: '64px',
              background: 'var(--theme-success-100)',
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              margin: '0 auto calc(var(--base) * 1.5)',
              fontSize: '28px',
            }}
          >
            ✓
          </div>
          <h1
            style={{
              color: 'var(--theme-text)',
              fontSize: 'var(--font-size-h3)',
              fontWeight: 600,
              margin: '0 0 calc(var(--base) * 0.5) 0',
            }}
          >
            Confira seu e-mail
          </h1>
          <p
            style={{
              color: 'var(--theme-text)',
              opacity: 0.7,
              fontSize: 'var(--font-size-small)',
              marginBottom: 'var(--base)',
            }}
          >
            Enviamos um link de redefinição de senha para <strong>{email}</strong>.
          </p>
          <p
            style={{
              color: 'var(--theme-text)',
              opacity: 0.6,
              fontSize: 'var(--font-size-small)',
              marginBottom: 'calc(var(--base) * 1.5)',
            }}
          >
            Não recebeu o e-mail? Verifique sua caixa de spam ou tente novamente.
          </p>
          <button
            type="button"
            onClick={() => {
              setError(null)
              setViewMode('login')
            }}
            style={{
              padding: 'calc(var(--base) * 0.75) calc(var(--base) * 1.5)',
              background: 'var(--theme-elevation-150)',
              border: 'none',
              borderRadius: 'var(--style-radius-s)',
              color: 'var(--theme-text)',
              fontSize: 'var(--font-size-base)',
              cursor: 'pointer',
            }}
          >
            Voltar para o login
          </button>
        </div>
      </div>
    )
  }

  if (viewMode === 'forgotPassword') {
    return (
      <div style={cardWrapperStyle}>
        <div style={cardStyle}>
          <h1
            style={{
              color: 'var(--theme-text)',
              fontSize: 'var(--font-size-h3)',
              fontWeight: 600,
              margin: '0 0 calc(var(--base) * 0.5) 0',
              textAlign: 'center',
            }}
          >
            Redefinir senha
          </h1>
          <p
            style={{
              color: 'var(--theme-text)',
              opacity: 0.7,
              fontSize: 'var(--font-size-small)',
              textAlign: 'center',
              marginBottom: 'calc(var(--base) * 1.5)',
            }}
          >
            Informe seu e-mail e enviaremos um link para redefinir sua senha.
          </p>

          <form onSubmit={handleForgotPassword}>
            <div style={{ marginBottom: 'calc(var(--base) * 1.5)' }}>
              <label htmlFor={forgotEmailId} style={labelStyle}>
                E-mail
              </label>
              <input
                id={forgotEmailId}
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                autoComplete="email"
                style={inputStyle}
              />
            </div>

            {error ? (
              <div role="alert" aria-live="polite" style={errorBannerStyle}>
                {error}
              </div>
            ) : null}

            <button type="submit" disabled={loading} style={primaryButtonStyle(loading)}>
              {loading ? 'Enviando...' : 'Enviar link de redefinição'}
            </button>
          </form>

          <button
            type="button"
            onClick={() => {
              setError(null)
              setViewMode('login')
            }}
            style={{
              width: '100%',
              marginTop: 'var(--base)',
              padding: 'calc(var(--base) * 0.5)',
              background: 'transparent',
              border: 'none',
              color: 'var(--theme-text)',
              opacity: 0.7,
              fontSize: 'var(--font-size-small)',
              cursor: 'pointer',
            }}
          >
            ← Voltar para o login
          </button>
        </div>
      </div>
    )
  }

  const actionsDisabled = loading || passkeyLoading

  return (
    <div style={cardWrapperStyle}>
      <div style={cardStyle}>
        <h1
          style={{
            color: 'var(--theme-text)',
            fontSize: 'var(--font-size-h3)',
            fontWeight: 600,
            textAlign: 'center',
            margin: '0 0 calc(var(--base) * 0.5) 0',
          }}
        >
          {title}
        </h1>
        <p
          style={{
            color: 'var(--theme-text)',
            opacity: 0.7,
            fontSize: 'var(--font-size-small)',
            textAlign: 'center',
            margin: '0 0 calc(var(--base) * 1.5) 0',
          }}
        >
          Área restrita para administradores. Clientes devem{' '}
          <a href="/entrar" style={{ color: 'inherit', textDecoration: 'underline' }}>
            acessar pelo login do site
          </a>
          .
        </p>

        <p style={{ fontSize: 'var(--font-size-small)', marginBottom: 'var(--base)' }}>
          <AdminAnalyticsPreference />
        </p>
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 'var(--base)' }}>
            <label htmlFor={emailId} style={labelStyle}>
              E-mail
            </label>
            <input
              id={emailId}
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              style={inputStyle}
            />
          </div>

          <div
            style={{
              marginBottom: enableForgotPassword ? 'calc(var(--base) * 0.5)' : 'var(--base)',
            }}
          >
            <label htmlFor={passwordId} style={labelStyle}>
              Senha
            </label>
            <input
              id={passwordId}
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              style={inputStyle}
            />
          </div>

          {enableForgotPassword ? (
            <div style={{ marginBottom: 'calc(var(--base) * 1.5)', textAlign: 'right' }}>
              <button
                type="button"
                onClick={() => {
                  setError(null)
                  setPassword('')
                  setViewMode('forgotPassword')
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--theme-text)',
                  opacity: 0.7,
                  cursor: 'pointer',
                  fontSize: 'var(--font-size-small)',
                  padding: 0,
                  textDecoration: 'underline',
                }}
              >
                Esqueci minha senha
              </button>
            </div>
          ) : null}

          {error ? (
            <div role="alert" aria-live="polite" style={errorBannerStyle}>
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={actionsDisabled}
            style={primaryButtonStyle(actionsDisabled)}
          >
            {loading ? 'Entrando...' : 'Entrar'}
          </button>
        </form>

        {enablePasskey ? (
          <>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 'calc(var(--base) * 0.75)',
                margin: 'var(--base) 0',
                color: 'var(--theme-text)',
                opacity: 0.5,
                fontSize: 'var(--font-size-small)',
              }}
            >
              <span style={{ flex: 1, height: '1px', background: 'var(--theme-elevation-150)' }} />
              <span>ou</span>
              <span style={{ flex: 1, height: '1px', background: 'var(--theme-elevation-150)' }} />
            </div>

            <button
              type="button"
              disabled={actionsDisabled}
              onClick={handlePasskeySignIn}
              style={secondaryButtonStyle(actionsDisabled)}
            >
              <span aria-hidden="true" style={{ fontSize: '18px' }}>
                🔐
              </span>
              <span>
                {passkeyLoading ? 'Verificando chave de acesso...' : 'Entrar com chave de acesso'}
              </span>
            </button>
          </>
        ) : null}
      </div>
    </div>
  )
}

export default AdminLoginViewClient
