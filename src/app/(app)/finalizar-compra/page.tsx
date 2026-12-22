import type { Metadata } from 'next'
import { CheckoutPage } from '@/components/checkout/CheckoutPage'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'

export default function Checkout() {
  return (
    <div className="container flex min-h-[90vh]">
      <CheckoutPage />
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Solicite seu pedido à Fazenda Lermen pelo WhatsApp.',
  openGraph: mergeOpenGraph({
    title: 'Solicitar pedido',
    url: '/finalizar-compra',
  }),
  robots: {
    follow: false,
    index: false,
  },
  title: 'Solicitar pedido',
}
