import { Media } from '@/components/Media'
import { Price } from '@/components/Price'
import type { Product, Variant } from '@/payload-types'
import Link from 'next/link'

type Props = {
  product: Product
  style?: 'compact' | 'default'
  variant?: Variant
  quantity?: number
  priceOverride?: number
  /**
   * Force all formatting to a particular currency.
   */
  currencyCode?: string
}

export const ProductItem: React.FC<Props> = ({
  product,
  quantity,
  variant,
  priceOverride,
  currencyCode,
}) => {
  const { title } = product

  const metaImage =
    product.meta?.image && typeof product.meta?.image !== 'string' ? product.meta.image : undefined

  const firstGalleryImage =
    typeof product.gallery?.[0]?.image !== 'string' ? product.gallery?.[0]?.image : undefined

  let image = firstGalleryImage || metaImage

  const isVariant = Boolean(variant) && typeof variant === 'object'

  if (isVariant) {
    const imageVariant = product.gallery?.find((item) => {
      if (!item.variantOption) return false
      const variantOptionID =
        typeof item.variantOption === 'object' ? item.variantOption.id : item.variantOption

      const hasMatch = variant?.options?.some((option) => {
        if (typeof option === 'object') return option.id === variantOptionID
        else return option === variantOptionID
      })

      return hasMatch
    })

    if (imageVariant && typeof imageVariant.image !== 'string') {
      image = imageVariant.image
    }
  }

  const itemPrice = priceOverride ?? (variant?.priceInBRL || product.priceInBRL)
  const itemURL = `/produtos/${product.slug}${variant ? `?variant=${variant.id}` : ''}`

  return (
    <div className="flex items-center gap-4">
      <div className="flex size-20 items-stretch justify-stretch rounded-lg border p-2">
        <div className="relative size-full">
          {image && typeof image !== 'string' && (
            <Media className="" fill imgClassName="rounded-lg object-cover" resource={image} />
          )}
        </div>
      </div>
      <div className="flex grow items-center justify-between">
        <div className="flex flex-col gap-1">
          <p className="text-lg font-medium">
            <Link href={itemURL}>{title}</Link>
          </p>
          {variant ? (
            <p className="text-primary/50 font-mono text-sm tracking-widest">
              {variant.options
                ?.map((option) => {
                  if (typeof option === 'object') return option.label
                  return null
                })
                .join(', ')}
            </p>
          ) : null}
          <div>
            {'x'}
            {quantity}
          </div>
        </div>

        {itemPrice != null && quantity ? (
          <div className="text-right">
            <p className="text-lg font-medium">Subtotal</p>
            <Price
              className="text-primary/50 font-mono text-sm"
              amount={itemPrice * quantity}
              currencyCode={currencyCode}
            />
          </div>
        ) : null}
      </div>
    </div>
  )
}
