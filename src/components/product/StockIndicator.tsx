'use client'
import { pricedVariants } from '@/lib/offers'
import type { Product } from '@/payload-types'
import { useSearchParams } from 'next/navigation'
import { useMemo } from 'react'

type Props = {
  product: Product
}

export const StockIndicator: React.FC<Props> = ({ product }) => {
  const searchParams = useSearchParams()

  const selectedVariant = pricedVariants(product).find(
    (v) => String(v.id) === searchParams.get('variant'),
  )

  const stockQuantity = useMemo(() => {
    if (product.enableVariants) {
      if (selectedVariant) {
        return selectedVariant.inventory || 0
      }
    }
    return product.inventory || 0
  }, [product.enableVariants, selectedVariant, product.inventory])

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
