'use client'

import { trackAddToCart } from '@/lib/analytics'
import { effectiveInventory } from '@/lib/livestock'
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
    if (product.availability === 'sold' || product.availability === 'reserved') {
      return true
    }

    const herdTotalHeads =
      product.herdGroup && typeof product.herdGroup === 'object'
        ? product.herdGroup.totalHeads
        : null

    const maxStock = product.enableVariants
      ? selectedVariant
        ? effectiveInventory(
            { inventory: selectedVariant.inventory, headCount: selectedVariant.headCount },
            herdTotalHeads,
          )
        : 0
      : effectiveInventory(
          { inventory: product.inventory, headCount: product.headCount },
          herdTotalHeads,
        )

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
      return existingItem.quantity >= maxStock
    }

    if (product.enableVariants && !selectedVariant) {
      return true
    }

    return maxStock <= 0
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
