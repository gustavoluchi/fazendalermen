'use client'

import { LoadingSpinner } from '@/components/LoadingSpinner'
import { useCart, usePayments } from '@payloadcms/plugin-ecommerce/client/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'

export const ConfirmOrder: React.FC = () => {
  const { confirmOrder } = usePayments()
  const { cart } = useCart()

  const searchParams = useSearchParams()
  const router = useRouter()
  // Ensure we only confirm the order once, even if the component re-renders
  const [failed, setFailed] = useState(false)
  const isConfirming = useRef(false)

  useEffect(() => {
    if (!cart?.items || cart.items?.length === 0) {
      return
    }

    const paymentIntentID = searchParams.get('payment_intent')
    const email = searchParams.get('email')

    if (paymentIntentID) {
      if (!isConfirming.current) {
        isConfirming.current = true

        confirmOrder('stripe', {
          additionalData: {
            paymentIntentID,
          },
        })
          .then((result) => {
            if (result && typeof result === 'object' && 'orderID' in result && result.orderID) {
              const accessToken = 'accessToken' in result ? (result.accessToken as string) : ''
              const queryParams = new URLSearchParams()

              if (email) {
                queryParams.set('email', email)
              }
              if (accessToken) {
                queryParams.set('accessToken', accessToken)
              }

              const queryString = queryParams.toString()
              router.push(`/pedidos/${result.orderID}${queryString ? `?${queryString}` : ''}`)
            } else {
              setFailed(true)
            }
          })
          .catch(() => setFailed(true))
      }
    } else {
      // If no payment intent ID is found, redirect to the home
      router.push('/')
    }
  }, [cart, confirmOrder, router, searchParams])

  if (failed)
    return (
      <p role="alert">
        Não foi possível confirmar o pedido. Verifique seus pedidos antes de tentar novamente.
      </p>
    )

  return (
    <div className="flex w-full flex-col items-center justify-start gap-4 text-center">
      <h1 className="text-2xl">Confirmando pedido</h1>

      <LoadingSpinner className="h-6 w-12" />
    </div>
  )
}
