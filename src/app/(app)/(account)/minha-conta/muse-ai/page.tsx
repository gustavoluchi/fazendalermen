import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { headers as getHeaders } from 'next/headers.js'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getPayload } from 'payload'

import { MuseIntegrationManager } from '@/components/account/MuseIntegrationManager'
import { Button } from '@/components/ui/button'
import { getAuthBaseURL, getMcpResourceURL, isAllowedMcpAdmin } from '@/lib/auth/options'
import { mapPayloadOAuthClient } from '@/lib/mcp/museClients'

export default async function MuseAiIntegrationPage() {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  if (!user) {
    redirect(
      `/entrar?warning=${encodeURIComponent(
        'Por favor, entre na sua conta para acessar a integração com o Muse AI.',
      )}&redirect=${encodeURIComponent('/minha-conta/muse-ai')}`,
    )
  }

  if (!isAllowedMcpAdmin(user)) {
    return (
      <div className="bg-primary-foreground space-y-6 rounded-lg border p-8">
        <h1 className="text-2xl font-medium">Acesso restrito a administradores</h1>
        <p className="text-muted-foreground text-sm leading-relaxed">
          Apenas contas com permissão de <strong>administrador</strong> podem gerar credenciais
          OAuth e integrar a Fazenda Lermen ao Muse AI.
        </p>
        <Button asChild variant="outline">
          <Link href="/minha-conta">Voltar para minha conta</Link>
        </Button>
      </div>
    )
  }

  const oauthClientsResult = await payload.find({
    collection: 'oauthClients',
    where: {
      user: {
        equals: user.id,
      },
    },
    sort: '-createdAt',
    depth: 0,
    limit: 50,
    overrideAccess: true,
  })

  const clients = oauthClientsResult.docs.map((doc) => mapPayloadOAuthClient(doc))

  return (
    <MuseIntegrationManager
      authBaseUrl={getAuthBaseURL()}
      initialClients={clients}
      mcpUrl={getMcpResourceURL()}
    />
  )
}

export const metadata: Metadata = {
  title: 'Integração Muse AI | Minha conta',
  description:
    'Tutorial em português e gerador de Client ID e Client Secret para integrar a Fazenda Lermen ao Muse AI via MCP.',
  robots: {
    follow: false,
    index: false,
  },
}
