import type { Metadata } from 'next'

import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'

import { ForgotPasswordForm } from '@/components/forms/ForgotPasswordForm'

export default async function ForgotPasswordPage() {
  return (
    <div className="container py-16">
      <ForgotPasswordForm />
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Informe seu endereço de e-mail para recuperar sua senha.',
  openGraph: mergeOpenGraph({
    title: 'Esqueci minha senha',
    url: '/esqueci-minha-senha',
  }),
  robots: {
    follow: false,
    index: false,
  },
  title: 'Esqueci minha senha',
}
