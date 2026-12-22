import type { Product, Variant } from '@/payload-types'

type CatalogProduct = Partial<Product>

export function pricedVariants(product: CatalogProduct) {
  if (!product.enableVariants) return []
  return (product.variants?.docs ?? [])
    .filter(
      (v): v is Variant & { priceInBRL: number } =>
        typeof v === 'object' &&
        typeof v?.priceInBRL === 'number' &&
        v.priceInBRLEnabled !== false &&
        v._status !== 'draft',
    )
    .sort((a, b) => a.priceInBRL - b.priceInBRL)
}

export function getOffers(product: CatalogProduct) {
  const variants = pricedVariants(product)
  const available = variants.filter((v) => (v.inventory ?? 0) > 0)
  const offers = available.length ? available : variants
  const low = offers[0]?.priceInBRL ?? product.priceInBRL
  const high = offers.at(-1)?.priceInBRL ?? low
  const unavailableByStatus = product.availability === 'sold' || product.availability === 'reserved'
  const inStock = unavailableByStatus
    ? false
    : product.enableVariants
      ? available.length > 0
      : (product.inventory ?? 0) > 0
  return { low, high, inStock }
}

export function structuredOffer(product: Product) {
  if (product.auctionOnly) return undefined
  const { low, high, inStock } = getOffers(product)
  if (low == null || high == null) return undefined
  const availability =
    product.availability === 'reserved'
      ? 'https://schema.org/LimitedAvailability'
      : inStock
        ? 'https://schema.org/InStock'
        : 'https://schema.org/OutOfStock'
  return {
    availability,
    priceCurrency: 'BRL',
    ...(low === high
      ? { '@type': 'Offer', price: low / 100 }
      : { '@type': 'AggregateOffer', lowPrice: low / 100, highPrice: high / 100 }),
  }
}

export function resolveLotOption(
  variants: ReturnType<typeof pricedVariants>,
  optionID: number,
  selectedOptions: (string | null)[],
) {
  const candidates = variants.filter((v) =>
    v.options.some((o) => (typeof o === 'object' ? o.id : o) === optionID),
  )
  if (!candidates.length) return null
  const matchingVariant = candidates.find(
    (v) =>
      v.options.length === selectedOptions.length &&
      v.options.every((o) => selectedOptions.includes(String(typeof o === 'object' ? o.id : o))),
  )

  const isAvailableForSale = matchingVariant
    ? (matchingVariant.inventory ?? 0) > 0
    : candidates.some((v) => (v.inventory ?? 0) > 0)

  return { matchingVariant, isAvailableForSale }
}
