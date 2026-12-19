'use client'
import { useSearchParams } from 'next/navigation'
import { useMemo } from 'react'

import { effectiveInventory } from '@/lib/livestock'
import { pricedVariants } from '@/lib/offers'
import type { Product } from '@/payload-types'

type Props = {
  product: Product
}

export const StockIndicator: React.FC<Props> = ({ product }) => {
  const searchParams = useSearchParams()

  const selectedVariant = pricedVariants(product).find(
    (v) => String(v.id) === searchParams.get('variant'),
  )

  const herdTotalHeads =
    product.herdGroup && typeof product.herdGroup === 'object'
      ? product.herdGroup.totalHeads
      : null

  const stockQuantity = useMemo(() => {
    if (product.enableVariants) {
      if (selectedVariant) {
        return effectiveInventory(
          { inventory: selectedVariant.inventory, headCount: selectedVariant.headCount },
          herdTotalHeads,
        )
      }
      return 0
    }
    return effectiveInventory(
      { inventory: product.inventory, headCount: product.headCount },
      herdTotalHeads,
    )
  }, [
    product.enableVariants,
    selectedVariant,
    product.inventory,
    product.headCount,
    herdTotalHeads,
  ])

  if (product.availability === 'sold') {
    return (
      <div className="text-destructive font-mono text-sm font-medium uppercase">
        <p>Vendido</p>
      </div>
    )
  }

  if (product.availability === 'reserved') {
    return (
      <div className="font-mono text-sm font-medium text-amber-700 uppercase">
        <p>Reservado</p>
      </div>
    )
  }

  if (product.enableVariants && !selectedVariant) {
    return null
  }

  return (
    <div className="text-muted-foreground font-mono text-sm font-medium uppercase">
      {stockQuantity < 10 && stockQuantity > 0 && <p>Disponível: {stockQuantity}</p>}
      {(stockQuantity === 0 || !stockQuantity) && <p>Esgotado</p>}
    </div>
  )
}
