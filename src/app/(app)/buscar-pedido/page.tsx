import type { Metadata } from 'next'

import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import { FindOrderForm } from '@/components/forms/FindOrderForm'
import { getPayload } from 'payload'
import { headers as getHeaders } from 'next/headers.js'
import configPromise from '@payload-config'

export default async function FindOrderPage() {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  return (
    <div className="container py-16">
      <FindOrderForm initialEmail={user?.email} />
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Encontre seu pedido usando seu e-mail e o número do pedido.',
  openGraph: mergeOpenGraph({
    title: 'Localizar pedido',
    url: '/buscar-pedido',
  }),
  robots: {
    follow: false,
    index: false,
  },
  title: 'Localizar pedido',
}
