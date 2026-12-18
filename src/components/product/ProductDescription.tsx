'use client'
import { trackViewItem } from '@/lib/analytics'
import { getOffers } from '@/lib/offers'
import type { Product } from '@/payload-types'

import { RichText } from '@/components/RichText'
import { AddToCart } from '@/components/Cart/AddToCart'
import { Price } from '@/components/Price'
import { Suspense, useEffect, useRef } from 'react'

import { VariantSelector } from './VariantSelector'
import { StockIndicator } from '@/components/product/StockIndicator'

const BREED_LABELS: Record<string, string> = {
  texel: 'Texel',
  angus: 'Angus',
  'red-angus': 'Red Angus',
  crioulo: 'Crioulo',
}

const CATEGORY_LABELS: Record<string, string> = {
  cordeiro: 'Cordeiro',
  'carneiro-reprodutor': 'Carneiro Reprodutor',
  'borrega-matriz': 'Borrega / Matriz Ovina',
  'touro-reprodutor': 'Touro Reprodutor PO',
  'novilha-matriz': 'Novilha / Matriz Bovina',
  'terneiro-lote': 'Terneiro / Lote Bovino',
}

export function ProductDescription({ product }: { product: Product }) {
  const trackedProductId = useRef<number | string | null>(null)

  useEffect(() => {
    const id = product.id ?? product.slug
    if (!id || trackedProductId.current === id) return
    trackedProductId.current = id
    trackViewItem(product)
  }, [product])

  const { low, high } = getOffers(product)
  const hasVariants = product.enableVariants
  const livestock = product.livestock
  const specs = [
    livestock?.breed && { label: 'Raça', value: BREED_LABELS[livestock.breed] || livestock.breed },
    livestock?.affix && { label: 'Afixo / Cabanha', value: livestock.affix },
    livestock?.animalCategory && {
      label: 'Categoria',
      value: CATEGORY_LABELS[livestock.animalCategory] || livestock.animalCategory,
    },
    livestock?.registration && { label: 'Registro', value: livestock.registration },
    livestock?.tattoo && { label: 'Tatuagem', value: livestock.tattoo },
    typeof livestock?.averageWeightKg === 'number' && {
      label: 'Peso Médio',
      value: `${livestock.averageWeightKg} kg`,
    },
    typeof livestock?.ageMonths === 'number' && {
      label: 'Idade',
      value: `${livestock.ageMonths} meses`,
    },
    livestock?.lineage && { label: 'Linhagem', value: livestock.lineage },
  ].filter(Boolean) as { label: string; value: string }[]

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
        <h1 className="text-2xl font-medium">{product.title}</h1>
        <div className="font-mono text-lg uppercase">
          {low != null && high != null && <Price highestAmount={high} lowestAmount={low} />}
        </div>
      </div>
      {specs.length > 0 && (
        <dl className="bg-background/60 grid grid-cols-2 gap-3 rounded-lg border p-4 text-sm">
          {specs.map((spec) => (
            <div key={spec.label} className={spec.label === 'Linhagem' ? 'col-span-2' : ''}>
              <dt className="text-muted-foreground font-mono text-xs tracking-wider uppercase">
                {spec.label}
              </dt>
              <dd className="mt-0.5 font-medium">{spec.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {product.description ? (
        <RichText className="" data={product.description} enableGutter={false} />
      ) : null}
      <hr />
      {hasVariants ? (
        <>
          <Suspense fallback={null}>
            <VariantSelector product={product} />
          </Suspense>

          <hr />
        </>
      ) : null}
      <div className="flex items-center justify-between">
        <Suspense fallback={null}>
          <StockIndicator product={product} />
        </Suspense>
      </div>

      <div className="flex items-center justify-between">
        <Suspense fallback={null}>
          <AddToCart product={product} />
        </Suspense>
      </div>
    </div>
  )
}
