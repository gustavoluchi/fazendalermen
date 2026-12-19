import type { Order } from '@/payload-types'
import type { Metadata } from 'next'

import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'

import { OrderItem } from '@/components/OrderItem'
import { headers as getHeaders } from 'next/headers'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { redirect } from 'next/navigation'

export default async function Orders() {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  let orders: Order[] | null = null

  if (!user) {
    redirect(`/entrar?warning=${encodeURIComponent('Por favor, entre na sua conta para acessar seus pedidos.')}`)
  }

  try {
    const ordersResult = await payload.find({
      collection: 'orders',
      limit: 0,
      pagination: false,
      user,
      overrideAccess: false,
      where: {
        customer: {
          equals: user?.id,
        },
      },
    })

    orders = ordersResult?.docs || []
  } catch (err) {
    payload.logger.error({ event: 'orders.list_failed', err })
  }

  return (
    <div className="bg-primary-foreground w-full rounded-lg border p-8">
        <h1 className="mb-8 text-3xl font-medium">Pedidos</h1>
        {(!orders || !Array.isArray(orders) || orders?.length === 0) && (
          <p className="">Você ainda não possui pedidos.</p>
        )}

        {orders && orders.length > 0 && (
          <ul className="flex flex-col gap-6">
            {orders?.map((order) => (
              <li key={order.id}>
                <OrderItem order={order} />
              </li>
            ))}
          </ul>
        )}
      </div>
  )
}

export const metadata: Metadata = {
  description: 'Seus pedidos na Fazenda Lermen.',
  openGraph: mergeOpenGraph({
    title: 'Pedidos',
    url: '/pedidos',
  }),
  title: 'Pedidos',
}
