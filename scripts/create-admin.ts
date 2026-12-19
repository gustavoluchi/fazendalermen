import 'dotenv/config'
import { getPayload } from 'payload'

import { getBetterAuth } from '@/lib/mcp/auth'
import config from '../src/payload.config'

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase()
  const password = process.env.ADMIN_PASSWORD
  const name = process.env.ADMIN_NAME?.trim()

  if (!email || !password || !name) {
    console.error(
      'Uso: ADMIN_EMAIL=... ADMIN_PASSWORD=... ADMIN_NAME="Nome" pnpm admin:create',
    )
    process.exit(1)
  }

  if (password.length < 10) {
    console.error('ADMIN_PASSWORD deve ter pelo menos 10 caracteres.')
    process.exit(1)
  }

  const payload = await getPayload({ config })

  const existing = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  if (existing.docs[0]) {
    const user = existing.docs[0]
    const currentRoles = Array.isArray(user.roles) ? user.roles : []
    const updatedRoles = currentRoles.includes('admin')
      ? currentRoles
      : ([...currentRoles, 'admin'] as ('admin' | 'customer')[])

    await payload.update({
      collection: 'users',
      id: user.id,
      data: {
        name,
        roles: updatedRoles,
      },
      overrideAccess: true,
    })

    console.log(`Usuário administrador atualizado com sucesso: ${email} (id=${user.id})`)
    process.exit(0)
  }

  const auth = getBetterAuth(payload)
  await auth.api.signUpEmail({
    body: {
      email,
      password,
      name,
    },
  })

  const createdResult = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const created = createdResult.docs[0]
  if (!created) {
    throw new Error('Não foi possível localizar o usuário criado.')
  }

  await payload.update({
    collection: 'users',
    id: created.id,
    data: {
      roles: ['admin'],
    },
    overrideAccess: true,
  })

  console.log(`Usuário administrador criado com sucesso: ${email} (id=${created.id})`)
  process.exit(0)
}

main().catch((error) => {
  console.error('Erro ao criar administrador:', error instanceof Error ? error.message : error)
  process.exit(1)
})
