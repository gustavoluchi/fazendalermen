import type { Metadata } from 'next'

import { RenderParams } from '@/components/RenderParams'

import { headers as getHeaders } from 'next/headers'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { LoginForm } from '@/components/forms/LoginForm'
import { redirect } from 'next/navigation'

export default async function Login() {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  if (user) {
    redirect(`/minha-conta?warning=${encodeURIComponent('Você já está conectado.')}`)
  }

  return (
    <div className="container">
      <div className="mx-auto my-12 max-w-xl">
        <RenderParams />

        <h1 className="mb-4 text-[1.8rem]">Entrar</h1>
        <p className="mb-8">
          Acesse sua conta na Fazenda Lermen para gerenciar seus dados, acompanhar o histórico de
          pedidos e muito mais.
        </p>
        <LoginForm />
      </div>
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Entre na sua conta ou crie uma nova conta na Fazenda Lermen.',
  openGraph: {
    title: 'Entrar',
    url: '/entrar',
  },
  robots: {
    follow: false,
    index: false,
  },
  title: 'Entrar',
}
