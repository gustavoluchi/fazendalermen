import type { Metadata } from 'next'

import { RenderParams } from '@/components/RenderParams'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import { headers as getHeaders } from 'next/headers'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

import { CreateAccountForm } from '@/components/forms/CreateAccountForm'
import { redirect } from 'next/navigation'

export default async function CreateAccount() {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  if (user) {
    redirect(`/minha-conta?warning=${encodeURIComponent('Você já está conectado.')}`)
  }

  return (
    <div className="container py-16">
      <h1 className="mb-4 text-xl">Criar conta</h1>
      <RenderParams />
      <CreateAccountForm />
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Crie uma conta ou acesse sua conta existente na Fazenda Lermen.',
  openGraph: mergeOpenGraph({
    title: 'Criar conta',
    url: '/criar-conta',
  }),
  robots: {
    follow: false,
    index: false,
  },
  title: 'Criar conta',
}
