'use client'

import { pricedVariants, resolveLotOption } from '@/lib/offers'
import { Price } from '@/components/Price'
import { Button } from '@/components/ui/button'
import type { Product } from '@/payload-types'

import { createUrl } from '@/utilities/createUrl'
import clsx from 'clsx'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

export function VariantSelector({ product }: { product: Product }) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const variants = pricedVariants(product)
  const variantTypes = product.variantTypes
  const hasVariants = Boolean(product.enableVariants && variants?.length && variantTypes?.length)

  if (!hasVariants) {
    return null
  }

  return variantTypes?.map((type) => {
    if (!type || typeof type !== 'object') {
      return null
    }

    const options = type.options?.docs

    if (!options || !Array.isArray(options) || !options.length) {
      return null
    }

    return (
      <dl className="" key={type.id}>
        <dt className="mb-4 text-sm">{type.label}</dt>
        <dd className="flex flex-wrap gap-3">
          {options?.map((option) => {
              if (!option || typeof option !== 'object') {
                return null
              }

              const optionID = option.id
              const optionKeyLowerCase = type.name

              // Base option params on current params so we can preserve any other param state in the url.
              const optionSearchParams = new URLSearchParams(searchParams.toString())

              // Remove image and variant ID from this search params so we can loop over it safely.
              optionSearchParams.delete('variant')
              optionSearchParams.delete('image')

              // Update the option params using the current option to reflect how the url *would* change,
              // if the option was clicked.
              optionSearchParams.set(optionKeyLowerCase, String(optionID))

              const selectedOptions = variantTypes.flatMap((t) =>
                typeof t === 'object' ? [optionSearchParams.get(t.name)] : [],
              )
              const result = resolveLotOption(variants, optionID, selectedOptions)
              if (!result) return null
              const { matchingVariant, isAvailableForSale } = result
              if (matchingVariant) optionSearchParams.set('variant', String(matchingVariant.id))

              const optionUrl = createUrl(pathname, optionSearchParams)

              // The option is active if it's in the url params.
              const isActive =
                Boolean(isAvailableForSale) &&
                searchParams.get(optionKeyLowerCase) === String(optionID)

              return (
                <Button
                  variant={'ghost'}
                  aria-pressed={isActive}
                  aria-disabled={!isAvailableForSale}
                  className={clsx('px-2', {
                    'bg-primary/5 text-primary': isActive,
                  })}
                  disabled={!isAvailableForSale}
                  key={option.id}
                  onClick={() => {
                    router.replace(`${optionUrl}`, {
                      scroll: false,
                    })
                  }}
                  title={`${option.label} ${!isAvailableForSale ? ' (Esgotado)' : ''}`}
                >
                  {option.label}
                  {matchingVariant ? <Price as="span" amount={matchingVariant.priceInBRL} /> : null}
                  {!isAvailableForSale && ' · Esgotado'}
                </Button>
              )
            })}
        </dd>
      </dl>
    )
  })
}
