'use client'

import { useAuth } from '@/providers/Auth'
import Link from 'next/link'
import type React from 'react'
import { Fragment, useEffect, useState } from 'react'

export const LogoutPage: React.FC = () => {
  const { logout } = useAuth()
  const [success, setSuccess] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const performLogout = async () => {
      try {
        await logout()
        setSuccess('Você saiu da sua conta com sucesso.')
      } catch (_) {
        setError('Você já saiu da sua conta.')
      }
    }

    void performLogout()
  }, [logout])

  return (
    <Fragment>
      {error || success ? (
        <div className="prose dark:prose-invert">
          <h1>{error || success}</h1>
          <p>
            O que você gostaria de fazer agora?
            
              {' '}
              <Link href="/search">Clique aqui</Link>
              {` para continuar comprando.`}
            
            {` Para entrar novamente, `}
            <Link href="/entrar">clique aqui</Link>.
          </p>
        </div>
      ) : null}
    </Fragment>
  )
}
