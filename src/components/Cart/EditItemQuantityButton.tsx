'use client'

import { toast } from 'sonner'
import type { CartItem } from '@/components/Cart'
import { trackAddToCart, trackRemoveFromCart } from '@/lib/analytics'
import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import clsx from 'clsx'
import { MinusIcon, PlusIcon } from 'lucide-react'
import type React from 'react'
import { useMemo } from 'react'

export function EditItemQuantityButton({ type, item }: { item: CartItem; type: 'minus' | 'plus' }) {
  const { decrementItem, incrementItem, isLoading } = useCart()

  const disabled = useMemo(() => {
    if (!item.id) return true

    const target =
      item.variant && typeof item.variant === 'object'
        ? item.variant
        : item.product && typeof item.product === 'object'
          ? item.product
          : null

    if (
      target &&
      typeof target === 'object' &&
      target.inventory !== undefined &&
      target.inventory !== null
    ) {
      if (type === 'plus' && item.quantity !== undefined && item.quantity !== null) {
        return item.quantity >= target.inventory
      }
    }

    return false
  }, [item, type])

  return (
    <form>
      <button
        disabled={disabled || isLoading}
        aria-label={type === 'plus' ? 'Aumentar quantidade' : 'Diminuir quantidade'}
        className={clsx(
          'ease hover:border-border flex h-full max-w-[36px] min-w-[36px] flex-none items-center justify-center rounded-full px-2 transition-all duration-200 hover:cursor-pointer hover:opacity-80',
          {
            'cursor-not-allowed': disabled || isLoading,
            'ml-auto': type === 'minus',
          },
        )}
        onClick={async (e: React.FormEvent<HTMLButtonElement>) => {
          e.preventDefault()

          try {
            if (item.id) {
              if (type === 'plus') {
                await incrementItem(item.id)
                if (item.product && typeof item.product === 'object') {
                  trackAddToCart({
                    product: item.product,
                    variant: item.variant,
                    quantity: 1,
                  })
                }
              } else {
                await decrementItem(item.id)
                trackRemoveFromCart(item, 1)
              }
            }
          } catch {
            toast.error('Não foi possível atualizar o carrinho.')
          }
        }}
        type="button"
      >
        {type === 'plus' ? (
          <PlusIcon className="text-muted-foreground hover:text-primary size-4" />
        ) : (
          <MinusIcon className="text-muted-foreground hover:text-primary size-4" />
        )}
      </button>
    </form>
  )
}
