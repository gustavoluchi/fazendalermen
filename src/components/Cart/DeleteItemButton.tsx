'use client'

import { toast } from 'sonner'
import type { CartItem } from '@/components/Cart'
import { trackRemoveFromCart } from '@/lib/analytics'
import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import clsx from 'clsx'
import { XIcon } from 'lucide-react'
import type React from 'react'

export function DeleteItemButton({ item }: { item: CartItem }) {
  const { isLoading, removeItem } = useCart()
  const itemId = item.id

  return (
    <form>
      <button
        aria-label="Remover do carrinho"
        className={clsx(
          'ease bg-muted-foreground hover:bg-primary flex size-[17px] items-center justify-center rounded-full transition-all duration-200 hover:cursor-pointer',
          {
            'cursor-not-allowed px-0': !itemId || isLoading,
          },
        )}
        disabled={!itemId || isLoading}
        onClick={async (e: React.FormEvent<HTMLButtonElement>) => {
          e.preventDefault()
          try {
            if (itemId) {
              await removeItem(itemId)
              trackRemoveFromCart(item)
            }
          } catch {
            toast.error('Não foi possível atualizar o carrinho.')
          }
        }}
        type="button"
      >
        <XIcon className="text-primary-foreground mx-px size-4" />
      </button>
    </form>
  )
}
