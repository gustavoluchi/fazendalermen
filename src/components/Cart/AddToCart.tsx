'use client'

import { trackAddToCart } from '@/lib/analytics'
import { pricedVariants } from '@/lib/offers'
import { Button } from '@/components/ui/button'
import type { Product } from '@/payload-types'

import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import clsx from 'clsx'
import { useRouter, useSearchParams } from 'next/navigation'
import type React from 'react'
import { useCallback, useMemo } from 'react'
import { toast } from 'sonner'
type Props = {
  product: Product
}

export function AddToCart({ product }: Props) {
  const { addItem, cart, isLoading } = useCart()
  const router = useRouter()
  const searchParams = useSearchParams()

  const selectedVariant = pricedVariants(product).find(
    (v) => String(v.id) === searchParams.get('variant'),
  )

  const addToCart = useCallback(
    (e: React.FormEvent<HTMLButtonElement>) => {
      e.preventDefault()

      addItem({
        product: product.id,
        variant: selectedVariant?.id ?? undefined,
      })
        .then(() => {
          trackAddToCart({
            product,
            variant: selectedVariant,
            quantity: 1,
          })
          toast.success('Item adicionado ao carrinho.', {
            action: {
              label: 'Ir ao carrinho',
              onClick: () => router.push('/finalizar-compra'),
            },
          })
        })
        .catch(() => {
          toast.error('Não foi possível adicionar o item ao carrinho.')
        })
    },
    [addItem, product, router, selectedVariant],
  )

  const disabled = useMemo<boolean>(() => {
    const existingItem = cart?.items?.find((item) => {
      const productID = typeof item.product === 'object' ? item.product?.id : item.product
      const variantID = item.variant
        ? typeof item.variant === 'object'
          ? item.variant?.id
          : item.variant
        : undefined

      if (productID === product.id) {
        if (product.enableVariants) {
          return variantID === selectedVariant?.id
        }
        return true
      }
      return false
    })

    if (existingItem) {
      const existingQuantity = existingItem.quantity

      if (product.enableVariants) {
        return existingQuantity >= (selectedVariant?.inventory || 0)
      }
      return existingQuantity >= (product.inventory || 0)
    }

    if (product.enableVariants) {
      if (!selectedVariant) {
        return true
      }

      if ((selectedVariant.inventory ?? 0) <= 0) {
        return true
      }
    } else {
      if ((product.inventory ?? 0) <= 0) {
        return true
      }
    }

    return false
  }, [selectedVariant, cart?.items, product])

  return (
    <Button
      aria-label="Adicionar ao carrinho"
      variant={'outline'}
      className={clsx({
        'hover:opacity-90': true,
      })}
      disabled={disabled || isLoading}
      onClick={addToCart}
      type="submit"
    >
      Adicionar ao carrinho
    </Button>
  )
}
