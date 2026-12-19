import type { Metadata } from 'next'

import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'

import { CheckoutPage } from '@/components/checkout/CheckoutPage'

export default function Checkout() {
  return (
    <div className="container flex min-h-[90vh]">
      <h1 className="sr-only">Finalizar compra</h1>

      <CheckoutPage />
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Finalizar compra.',
  openGraph: mergeOpenGraph({
    title: 'Finalizar compra',
    url: '/finalizar-compra',
  }),
  robots: {
    follow: false,
    index: false,
  },
  title: 'Finalizar compra',
}
