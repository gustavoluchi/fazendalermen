'use client'

import { createAuthClient } from '@delmaredigital/payload-better-auth/client'
import { passkeyClient } from '@better-auth/passkey/client'

export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_SERVER_URL || undefined,
  plugins: [passkeyClient()],
})

export const { useSession, signIn, signUp, signOut, passkey } = authClient
