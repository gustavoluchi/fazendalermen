import type { Metadata } from 'next'
import { Suspense } from 'react'

import { ResetPasswordForm } from '@/components/forms/ResetPasswordForm'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'

export default function ResetPasswordPage() {
  return (
    <div className="container py-16">
      <Suspense fallback={null}>
        <ResetPasswordForm />
      </Suspense>
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Defina uma nova senha para acessar sua conta na Fazenda Lermen.',
  openGraph: mergeOpenGraph({
    title: 'Redefinir senha',
    url: '/redefinir-senha',
  }),
  robots: {
    follow: false,
    index: false,
  },
  title: 'Redefinir senha',
}
