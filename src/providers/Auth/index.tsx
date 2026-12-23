'use client'

import type React from 'react'
import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { authClient } from '@/lib/auth/client'
import type { User } from '@/payload-types'

type ResetPassword = (args: {
  password: string
  passwordConfirm: string
  token: string
}) => Promise<void>

type ForgotPassword = (args: { email: string }) => Promise<void>

type Create = (args: {
  email: string
  name: string
  phone?: string
  password: string
  passwordConfirm: string
  callbackURL?: string
}) => Promise<User>

type Login = (args: { email: string; password: string }) => Promise<User>

type LoginWithPasskey = () => Promise<User>

type Logout = () => Promise<void>

type AuthContext = {
  create: Create
  forgotPassword: ForgotPassword
  login: Login
  loginWithPasskey: LoginWithPasskey
  logout: Logout
  resetPassword: ResetPassword
  setUser: (user: User | null) => void
  status: 'loggedIn' | 'loggedOut' | undefined
  user?: User | null
}

const Context = createContext({} as AuthContext)

async function fetchPayloadUser(): Promise<User | null> {
  const res = await fetch('/api/users/me', {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
    },
    method: 'GET',
  })

  if (!res.ok) return null
  const { user: meUser } = (await res.json()) as { user?: User | null }
  return meUser || null
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>()
  const [status, setStatus] = useState<'loggedIn' | 'loggedOut' | undefined>()

  const syncUser = useCallback(async (): Promise<User | null> => {
    const meUser = await fetchPayloadUser()
    setUser(meUser)
    setStatus(meUser ? 'loggedIn' : undefined)
    return meUser
  }, [])

  const create = useCallback<Create>(
    async (args) => {
      const { error } = await authClient.signUp.email({
        email: args.email,
        name: args.name.trim(),
        password: args.password,
        callbackURL: args.callbackURL,
        ...(args.phone ? { phone: args.phone } : {}),
      })

      if (error) {
        throw new Error(
          error.code === 'USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL'
            ? 'Este e-mail já está cadastrado.'
            : error.message || 'Ocorreu um erro ao criar sua conta.',
        )
      }

      const meUser = await syncUser()
      if (!meUser) {
        throw new Error('Conta criada, mas não foi possível iniciar a sessão.')
      }
      return meUser
    },
    [syncUser],
  )

  const login = useCallback<Login>(
    async (args) => {
      const { error } = await authClient.signIn.email({
        email: args.email,
        password: args.password,
      })

      if (error) {
        throw new Error('E-mail ou senha inválidos.')
      }

      const meUser = await syncUser()
      if (!meUser) {
        throw new Error('Não foi possível carregar os dados da sua conta.')
      }
      return meUser
    },
    [syncUser],
  )

  const loginWithPasskey = useCallback<LoginWithPasskey>(async () => {
    const result = await authClient.signIn.passkey()
    if (result?.error) {
      throw new Error('Não foi possível entrar com chave de acesso.')
    }

    const meUser = await syncUser()
    if (!meUser) {
      throw new Error('Não foi possível carregar os dados da sua conta.')
    }
    return meUser
  }, [syncUser])

  const logout = useCallback<Logout>(async () => {
    const { error } = await authClient.signOut()
    if (error) {
      throw new Error('Ocorreu um erro ao sair da conta.')
    }
    setUser(null)
    setStatus('loggedOut')
  }, [])

  useEffect(() => {
    const init = async () => {
      try {
        await syncUser()
      } catch {
        setUser(null)
      }
    }

    void init()
  }, [syncUser])

  const forgotPassword = useCallback<ForgotPassword>(async (args) => {
    const redirectTo = `${window.location.origin}/redefinir-senha`
    const { error } = await authClient.requestPasswordReset({
      email: args.email,
      redirectTo,
    })

    if (error) {
      throw new Error('Não foi possível solicitar a redefinição de senha.')
    }
  }, [])

  const resetPassword = useCallback<ResetPassword>(async (args) => {
    const { error } = await authClient.resetPassword({
      newPassword: args.password,
      token: args.token,
    })

    if (error) {
      throw new Error('Não foi possível redefinir a senha.')
    }
  }, [])

  return (
    <Context.Provider
      value={{
        create,
        forgotPassword,
        login,
        loginWithPasskey,
        logout,
        resetPassword,
        setUser,
        status,
        user,
      }}
    >
      {children}
    </Context.Provider>
  )
}

export const useAuth = (): AuthContext => useContext(Context)
