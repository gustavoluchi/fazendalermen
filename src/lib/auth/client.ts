'use client'

import { passkeyClient } from '@better-auth/passkey/client'
import { createAuthClient } from '@delmaredigital/payload-better-auth/client'
import { inferAdditionalFields } from 'better-auth/client/plugins'

export const authClient = createAuthClient({
  baseURL: process.env.NEXT_PUBLIC_SERVER_URL || undefined,
  plugins: [
    passkeyClient(),
    inferAdditionalFields({
      user: {
        phone: {
          type: 'string',
          required: false,
        },
      },
    }),
  ],
})

export const { useSession, signIn, signUp, signOut, passkey } = authClient
