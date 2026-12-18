import { describe, expect, it } from 'vitest'
import { getOffers, pricedVariants, structuredOffer, resolveLotOption } from '../../src/lib/offers'
import type { Product, Variant } from '../../src/payload-types'

function lot(id: number, priceInBRL: number, inventory: number): Variant {
  return { id, priceInBRL, inventory, product: 1, options: [id], createdAt: '', updatedAt: '' }
}
function lambs(...docs: (number | Variant)[]) {
  return { enableVariants: true, priceInBRL: 115000, variants: { docs } } as Product
}

describe('Livestock offers', () => {
  it('uses available lots regardless of join order and converts centavos only for structured data', () => {
    const product = lambs(lot(3, 1020000, 3), lot(1, 115000, 0), lot(2, 540000, 6))
    expect(getOffers(product)).toStrictEqual({ low: 540000, high: 1020000, inStock: true })
    expect(structuredOffer(product)).toMatchObject({
      '@type': 'AggregateOffer',
      lowPrice: 5400,
      highPrice: 10200,
      priceCurrency: 'BRL',
    })
  })
  it('excludes unresolved, disabled and draft lots and retains sold-out prices', () => {
    const product = lambs(
      9,
      { ...lot(1, 115000, 5), _status: 'draft' },
      { ...lot(2, 540000, 1), priceInBRLEnabled: false },
      lot(3, 1020000, 0),
    )
    expect(pricedVariants(product).map((v) => v.id)).toStrictEqual([3])
    expect(structuredOffer(product)).toMatchObject({
      price: 10200,
      availability: 'https://schema.org/OutOfStock',
    })
  })
  it('prices an individual ram independently of stale variants', () => {
    const product = {
      ...lambs(lot(1, 115000, 4)),
      enableVariants: false,
      inventory: 1,
      priceInBRL: 680000,
    }
    expect(structuredOffer(product)).toMatchObject({
      '@type': 'Offer',
      price: 6800,
      availability: 'https://schema.org/InStock',
    })
  })
  it('hides the shared ten-head option for heifers and distinguishes a sold-out five-head lot', () => {
    const heifers = pricedVariants(lambs(lot(1, 950000, 8), lot(2, 4500000, 0)))
    expect(resolveLotOption(heifers, 3, ['3'])).toBeNull()
    expect(resolveLotOption(heifers, 2, ['2'])).toMatchObject({ isAvailableForSale: false })
    expect(resolveLotOption(heifers, 1, ['1'])).toMatchObject({
      isAvailableForSale: true,
      matchingVariant: { id: 1, priceInBRL: 950000 },
    })
  })
})
