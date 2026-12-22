import type { Order } from '@/payload-types'
import type { Metadata } from 'next'

import { Price } from '@/components/Price'
import { Button } from '@/components/ui/button'
import { formatDateTime } from '@/utilities/formatDateTime'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeftIcon } from 'lucide-react'
import { ProductItem } from '@/components/ProductItem'
import { headers as getHeaders } from 'next/headers.js'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { OrderStatus } from '@/components/OrderStatus'
import { AddressItem } from '@/components/addresses/AddressItem'

export const dynamic = 'force-dynamic'

type PageProps = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ email?: string; accessToken?: string }>
}

export default async function Order({ params, searchParams }: PageProps) {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  const { id } = await params
  const { email = '', accessToken = '' } = await searchParams

  if (!user && (typeof accessToken !== 'string' || !accessToken || typeof email !== 'string'))
    notFound()

  let order: Order | null = null

  try {
    const {
      docs: [orderResult],
    } = await payload.find({
      collection: 'orders',
      user,
      overrideAccess: !user,
      depth: 2,
      where: {
        and: [
          {
            id: {
              equals: id,
            },
          },
          ...(user
            ? [
                {
                  customer: {
                    equals: user.id,
                  },
                },
              ]
            : [
                {
                  accessToken: {
                    equals: accessToken,
                  },
                },
                ...(email
                  ? [
                      {
                        customerEmail: {
                          equals: email,
                        },
                      },
                    ]
                  : []),
              ]),
        ],
      },
      select: {
        amount: true,
        negotiatedAmount: true,
        depositAmount: true,
        depositPaid: true,
        reservationExpiresAt: true,
        freightQuoteAmount: true,
        freightNotes: true,
        currency: true,
        items: true,
        customerEmail: true,
        buyerPhone: true,
        customer: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        shippingAddress: true,
      },
    })

    const canAccessAsGuest =
      !user &&
      accessToken &&
      orderResult &&
      (orderResult.customerEmail
        ? orderResult.customerEmail === email
        : !orderResult.customer && Boolean(orderResult.buyerPhone))
    const canAccessAsUser =
      user &&
      orderResult?.customer &&
      (typeof orderResult.customer === 'object'
        ? orderResult.customer.id
        : orderResult.customer) === user.id

    if (orderResult && (canAccessAsGuest || canAccessAsUser)) {
      order = orderResult
    }
  } catch (error) {
    payload.logger.error({ event: 'orders.detail_failed', err: error })
  }

  if (!order) {
    notFound()
  }

  return (
    <div className="">
      <div className="mb-6 flex items-center justify-between gap-8">
        {user ? (
          <div className="flex gap-4">
            <Button asChild variant="ghost">
              <Link href="/pedidos">
                <ChevronLeftIcon />
                Todos os pedidos
              </Link>
            </Button>
          </div>
        ) : (
          <div></div>
        )}

        <h1 className="bg-primary/10 rounded px-2 font-mono text-sm tracking-[0.07em] uppercase">
          <span className="">{`Pedido #${order.id}`}</span>
        </h1>
      </div>

      <div className="bg-card flex flex-col gap-12 rounded-lg border px-6 py-4">
        <div className="flex flex-col gap-6 lg:flex-row lg:justify-between">
          <div className="">
            <p className="text-primary/50 mb-1 font-mono text-sm uppercase">Data do pedido</p>
            <p className="text-lg">
              <time dateTime={order.createdAt}>
                {formatDateTime({ date: order.createdAt, format: 'dd/MM/yyyy' })}
              </time>
            </p>
          </div>

          <div className="">
            <p className="text-primary/50 mb-1 font-mono text-sm uppercase">Total</p>
            {order.amount != null ? <Price className="text-lg" amount={order.amount} /> : null}
          </div>

          {order.status ? (
            <div className="max-w-1/3 grow">
              <p className="text-primary/50 mb-1 font-mono text-sm uppercase">Status</p>
              <OrderStatus className="text-sm" status={order.status} />
            </div>
          ) : null}
        </div>

        {(order.depositAmount != null ||
          order.negotiatedAmount != null ||
          order.freightQuoteAmount != null ||
          order.reservationExpiresAt) && (
          <div className="bg-muted/40 grid gap-4 rounded-lg border p-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            {order.negotiatedAmount != null && (
              <div>
                <p className="text-primary/50 font-mono text-xs uppercase">Valor negociado</p>
                <Price className="mt-1 font-medium" amount={order.negotiatedAmount} />
              </div>
            )}
            {order.depositAmount != null && (
              <div>
                <p className="text-primary/50 font-mono text-xs uppercase">
                  Sinal {order.depositPaid ? '(pago)' : '(pendente)'}
                </p>
                <Price className="mt-1 font-medium" amount={order.depositAmount} />
              </div>
            )}
            {order.freightQuoteAmount != null && (
              <div>
                <p className="text-primary/50 font-mono text-xs uppercase">Cotação de frete</p>
                <Price className="mt-1 font-medium" amount={order.freightQuoteAmount} />
              </div>
            )}
            {order.reservationExpiresAt ? (
              <div>
                <p className="text-primary/50 font-mono text-xs uppercase">Reserva válida até</p>
                <p className="mt-1 font-medium">
                  {formatDateTime({ date: order.reservationExpiresAt, format: 'dd/MM/yyyy' })}
                </p>
              </div>
            ) : null}
          </div>
        )}

        {order.items ? (
          <div>
            <h2 className="text-primary/50 mb-4 font-mono text-sm uppercase">Itens</h2>
            <ul className="flex flex-col gap-6">
              {order.items?.map((item) => {
                if (typeof item.product === 'string') {
                  return null
                }

                if (!item.product || typeof item.product !== 'object') {
                  return <div key={item.id}>Este item não está mais disponível.</div>
                }

                const variant =
                  item.variant && typeof item.variant === 'object' ? item.variant : undefined

                const isSingleAuctionItem =
                  Boolean(item.product.auctionOnly) &&
                  order.items?.length === 1 &&
                  order.amount != null

                return (
                  <li key={item.id}>
                    <ProductItem
                      product={item.product}
                      quantity={item.quantity}
                      variant={variant}
                      priceOverride={isSingleAuctionItem ? (order.amount ?? undefined) : undefined}
                    />
                  </li>
                )
              })}
            </ul>
          </div>
        ) : null}

        {order.shippingAddress && Object.values(order.shippingAddress).some(Boolean) && (
          <div>
            <h2 className="text-primary/50 mb-4 font-mono text-sm uppercase">
              Endereço de entrega
            </h2>

            {/* @ts-expect-error - some kind of type hell */}
            <AddressItem address={order.shippingAddress} hideActions />
          </div>
        )}
      </div>
    </div>
  )
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params

  return {
    description: `Detalhes do pedido ${id}.`,
    openGraph: mergeOpenGraph({
      title: `Pedido #${id}`,
      url: `/pedidos/${id}`,
    }),
    title: `Pedido #${id}`,
  }
}
