import type { Metadata } from 'next'

import { Button } from '@/components/ui/button'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import Link from 'next/link'
import { headers as getHeaders } from 'next/headers.js'
import configPromise from '@payload-config'
import { AccountForm } from '@/components/forms/AccountForm'
import type { Order } from '@/payload-types'
import { OrderItem } from '@/components/OrderItem'
import { getPayload } from 'payload'
import { redirect } from 'next/navigation'

export default async function AccountPage() {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  let orders: Order[] | null = null

  if (!user) {
    redirect(
      `/entrar?warning=${encodeURIComponent('Por favor, entre na sua conta para acessar as configurações.')}`,
    )
  }

  try {
    const ordersResult = await payload.find({
      collection: 'orders',
      limit: 5,
      user,
      overrideAccess: false,
      pagination: false,
      where: {
        customer: {
          equals: user?.id,
        },
      },
    })

    orders = ordersResult?.docs || []
  } catch {
    // when deploying this template on Payload Cloud, this page needs to build before the APIs are live
    // so swallow the error here and simply render the page with fallback data where necessary
    // in production you may want to redirect to a 404  page or at least log the error somewhere
    // console.error(error)
  }

  return (
    <>
      <div className="bg-primary-foreground rounded-lg border p-8">
        <h1 className="mb-8 text-3xl font-medium">Configurações da conta</h1>
        <AccountForm />
      </div>

      <div className="bg-primary-foreground rounded-lg border p-8">
        <h2 className="mb-8 text-3xl font-medium">Pedidos recentes</h2>

        <div className="prose dark:prose-invert mb-8">
          <p>
            Estes são os pedidos mais recentes que você realizou. Conforme você fizer novos pedidos,
            eles aparecerão na sua lista de pedidos.
          </p>
        </div>

        {(!orders || !Array.isArray(orders) || orders?.length === 0) && (
          <p className="mb-8">Você ainda não possui pedidos.</p>
        )}

        {orders && orders.length > 0 && (
          <ul className="mb-8 flex flex-col gap-6">
            {orders?.map((order) => (
              <li key={order.id}>
                <OrderItem order={order} />
              </li>
            ))}
          </ul>
        )}

        <Button asChild variant="default">
          <Link href="/pedidos">Ver todos os pedidos</Link>
        </Button>
      </div>
    </>
  )
}

export const metadata: Metadata = {
  description: 'Gerencie sua conta e acompanhe seus pedidos na Fazenda Lermen.',
  openGraph: mergeOpenGraph({
    title: 'Minha conta',
    url: '/minha-conta',
  }),
  title: 'Minha conta',
}
