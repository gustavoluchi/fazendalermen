import { TrackedProductLink } from '@/components/analytics/TrackedLink'
import { getOffers } from '@/lib/offers'
import type { Product } from '@/payload-types'

import type React from 'react'
import clsx from 'clsx'
import { Media } from '@/components/Media'
import { Price } from '@/components/Price'

type Props = {
  product: Partial<Product>
}

export const ProductGridItem: React.FC<Props> = ({ product }) => {
  const { gallery, title, livestock } = product

  const { low: price, high } = getOffers(product)

  const image =
    gallery?.[0]?.image && typeof gallery[0]?.image !== 'string' ? gallery[0]?.image : false

  return (
    <TrackedProductLink
      className="group relative inline-block size-full"
      href={`/produtos/${product.slug}`}
      listName="Loja"
      product={product}
    >
      {image ? (
        <Media
          className={clsx(
            'bg-primary-foreground relative aspect-4/3 overflow-hidden rounded-2xl border',
          )}
          height={480}
          imgClassName={clsx('size-full object-cover', {
            'transition duration-300 ease-in-out group-hover:scale-105': true,
          })}
          resource={image}
          width={640}
        />
      ) : null}

      <div className="mt-4 flex flex-col gap-1">
        {livestock?.affix || livestock?.registration ? (
          <div className="text-muted-foreground flex items-center gap-2 font-mono text-xs tracking-wider uppercase">
            {livestock.affix ? <span>Afixo {livestock.affix}</span> : null}
            {livestock.affix && livestock.registration ? <span>•</span> : null}
            {livestock.registration ? <span>{livestock.registration}</span> : null}
          </div>
        ) : null}
        <div className="text-primary/80 group-hover:text-primary flex items-baseline justify-between gap-2 font-medium">
          <div>{title}</div>

          {typeof price === 'number' && (
            <div className="shrink-0 font-mono text-sm">
              {high !== price && <span className="block text-xs">A partir de</span>}
              <Price amount={price} />
            </div>
          )}
        </div>
      </div>
    </TrackedProductLink>
  )
}
