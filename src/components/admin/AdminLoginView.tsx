import type { AdminViewServerProps } from 'payload'
import { AdminLoginViewClient } from './AdminLoginView.client'

type BetterAuthCustomConfig = {
  authBasePath?: string
  login?: {
    afterLoginPath?: string
    enableForgotPassword?: boolean | 'auto'
    enablePasskey?: boolean | 'auto'
    requiredRole?: string | string[]
    resetPasswordUrl?: string
    title?: string
  }
}

export function AdminLoginView({ initPageResult }: AdminViewServerProps) {
  const { payload } = initPageResult.req
  const betterAuthConfig = payload.config.custom?.betterAuth as BetterAuthCustomConfig | undefined
  const loginConfig = betterAuthConfig?.login ?? {}

  return (
    <AdminLoginViewClient
      afterLoginPath={loginConfig.afterLoginPath ?? '/admin'}
      authBasePath={betterAuthConfig?.authBasePath ?? '/auth'}
      enableForgotPassword={loginConfig.enableForgotPassword !== false}
      enablePasskey={loginConfig.enablePasskey !== false}
      requiredRole={loginConfig.requiredRole ?? 'admin'}
      resetPasswordUrl={loginConfig.resetPasswordUrl ?? '/redefinir-senha'}
      roleField="roles"
      title={loginConfig.title ?? 'Fazenda Lermen — Administração'}
    />
  )
}

export default AdminLoginView
