import type { Metadata } from 'next'

import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import { headers as getHeaders } from 'next/headers.js'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { redirect } from 'next/navigation'
import { AddressListing } from '@/components/addresses/AddressListing'
import { CreateAddressModal } from '@/components/addresses/CreateAddressModal'

export default async function AddressesPage() {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  if (!user) {
    redirect(
      `/entrar?warning=${encodeURIComponent('Por favor, entre na sua conta para acessar seus endereços.')}`,
    )
  }

  return (
    <div className="bg-primary-foreground rounded-lg border p-8">
        <h1 className="mb-8 text-3xl font-medium">Endereços</h1>

        <div className="mb-8">
          <AddressListing />
        </div>

        <CreateAddressModal />
      </div>
  )
}

export const metadata: Metadata = {
  description: 'Gerencie seus endereços cadastrados.',
  openGraph: mergeOpenGraph({
    title: 'Endereços',
    url: '/minha-conta/enderecos',
  }),
  title: 'Endereços',
}
