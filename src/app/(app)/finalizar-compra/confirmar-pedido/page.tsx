import type { Metadata } from 'next'

import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import { ConfirmOrder } from '@/components/checkout/ConfirmOrder'

export default async function ConfirmOrderPage() {
  return (
    <div className="container flex min-h-[90vh] py-12">
      <ConfirmOrder />
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Confirmar pedido.',
  openGraph: mergeOpenGraph({
    title: 'Confirmando pedido',
    url: '/finalizar-compra/confirmar-pedido',
  }),
  robots: {
    follow: false,
    index: false,
  },
  title: 'Confirmando pedido',
}
