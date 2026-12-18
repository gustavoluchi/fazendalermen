'use client'

import { useConfig } from '@payloadcms/ui'
import { useRouter } from 'next/navigation'
import { useState } from 'react'

export function AdminLogoutButton() {
  const router = useRouter()
  const { config } = useConfig()
  const adminRoute = config.routes?.admin ?? '/admin'
  const apiRoute = config.routes?.api ?? '/api'
  const custom = config.admin?.custom?.betterAuth as { authBasePath?: string } | undefined
  const authBasePath = custom?.authBasePath ?? '/auth'
  const [isLoading, setIsLoading] = useState(false)

  async function handleLogout() {
    if (isLoading) return
    setIsLoading(true)

    try {
      await Promise.allSettled([
        fetch(`${apiRoute}${authBasePath}/sign-out`, {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }),
        fetch(`${apiRoute}/users/logout`, {
          method: 'POST',
          credentials: 'include',
        }),
      ])
      router.push(`${adminRoute}/login`)
    } catch {
      setIsLoading(false)
    }
  }

  return (
    <button
      onClick={handleLogout}
      disabled={isLoading}
      type="button"
      className="nav__link"
      style={{
        background: 'none',
        border: 'none',
        cursor: isLoading ? 'not-allowed' : 'pointer',
        opacity: isLoading ? 0.7 : 1,
        width: '100%',
        textAlign: 'left',
        padding: 0,
      }}
    >
      <span className="nav__link-label">{isLoading ? 'Saindo...' : 'Sair'}</span>
    </button>
  )
}

export default AdminLogoutButton
