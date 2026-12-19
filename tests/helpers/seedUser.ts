import type { Payload } from 'payload'
import { getPayload } from 'payload'
import { getBetterAuth } from '../../src/lib/mcp/auth.js'
import config from '../../src/payload.config.js'

export const testUser = {
  email: 'dev@payloadcms.com',
  name: 'Admin Teste',
  password: 'testpassword123',
}

/**
 * Deletes a user and all related Better Auth records (sessions, accounts, passkeys, OAuth rows)
 * before removing the user document so Postgres foreign keys don't abort the transaction.
 */
export async function deleteUserByEmail(payload: Payload, email: string): Promise<void> {
  const { docs } = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 100,
    overrideAccess: true,
  })

  for (const user of docs) {
    const childCollections = [
      'sessions',
      'accounts',
      'passkeys',
      'oauthAccessTokens',
      'oauthRefreshTokens',
      'oauthConsents',
    ] as const

    for (const collection of childCollections) {
      await payload.delete({
        collection,
        where: { user: { equals: user.id } },
        overrideAccess: true,
      })
    }

    const ownedClients = await payload.find({
      collection: 'oauthClients',
      where: { user: { equals: user.id } },
      limit: 100,
      depth: 0,
      overrideAccess: true,
    })

    for (const client of ownedClients.docs) {
      await payload.delete({
        collection: 'oauthClientResources',
        where: { clientId: { equals: client.clientId } },
        overrideAccess: true,
      })
      await payload.delete({
        collection: 'oauthClients',
        id: client.id,
        overrideAccess: true,
      })
    }

    await payload.delete({
      collection: 'users',
      id: user.id,
      overrideAccess: true,
    })
  }
}

/**
 * Seeds a test admin user for e2e admin tests via Better Auth.
 */
export async function seedTestUser(): Promise<void> {
  const payload = await getPayload({ config })

  await deleteUserByEmail(payload, testUser.email)

  const auth = getBetterAuth(payload)
  await auth.api.signUpEmail({
    body: {
      email: testUser.email,
      name: testUser.name,
      password: testUser.password,
    },
  })

  const { docs } = await payload.find({
    collection: 'users',
    where: { email: { equals: testUser.email } },
    limit: 1,
    overrideAccess: true,
  })

  if (docs[0]) {
    await payload.update({
      collection: 'users',
      id: docs[0].id,
      data: { roles: ['admin'] },
      overrideAccess: true,
    })
  }
}

/**
 * Cleans up test user after tests
 */
export async function cleanupTestUser(): Promise<void> {
  const payload = await getPayload({ config })

  await deleteUserByEmail(payload, testUser.email)
}
