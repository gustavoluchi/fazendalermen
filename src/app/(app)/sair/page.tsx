import type { Metadata } from 'next'

import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'

import { LogoutPage } from './LogoutPage'

export default async function Logout() {
  return (
    <div className="container my-16 max-w-lg">
      <LogoutPage />
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Você saiu da sua conta.',
  openGraph: mergeOpenGraph({
    title: 'Sair',
    url: '/sair',
  }),
  robots: {
    follow: false,
    index: false,
  },
  title: 'Sair',
}
