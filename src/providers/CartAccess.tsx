'use client'

import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import { createContext, useContext, useEffect, useRef, type ReactNode } from 'react'

type CartAccess = { id: string; secret: string }
const CartAccessContext = createContext<() => CartAccess | undefined>(() => undefined)

export function CartAccessProvider({ children }: { children: ReactNode }) {
  const { cart } = useCart()
  const access = useRef<CartAccess | undefined>(undefined)

  // Snapshot the same pair the ecommerce provider restores on mount. Other tabs
  // can replace localStorage while this tab keeps its own cart in memory.
  useEffect(() => {
    const id = localStorage.getItem('cart')
    const secret = localStorage.getItem('cart_secret')
    if (id && secret) access.current = { id, secret }
  }, [])

  // Payload returns the secret only on creation, not on subsequent item updates.
  useEffect(() => {
    if (cart?.secret) access.current = { id: String(cart.id), secret: cart.secret }
  }, [cart?.id, cart?.secret])

  return (
    <CartAccessContext.Provider value={() => access.current}>{children}</CartAccessContext.Provider>
  )
}

export function useCartSecret() {
  const readAccess = useContext(CartAccessContext)
  return (id: number | string) => {
    const access = readAccess()
    return access?.id === String(id) ? access.secret : undefined
  }
}
