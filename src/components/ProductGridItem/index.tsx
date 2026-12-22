import clsx from 'clsx'
import type React from 'react'

import { TrackedProductLink } from '@/components/analytics/TrackedLink'
import { Media } from '@/components/Media'
import { Price } from '@/components/Price'
import { AVAILABILITY_LABELS } from '@/lib/livestock'
import { getOffers } from '@/lib/offers'
import type { Product } from '@/payload-types'

type Props = {
  product: Partial<Product>
}

export const ProductGridItem: React.FC<Props> = ({ product }) => {
  const { gallery, title, livestock, availability, featured, negotiablePrice } = product

  const { low: price, high } = getOffers(product)

  const image =
    gallery?.[0]?.image && typeof gallery[0]?.image !== 'string' ? gallery[0]?.image : false

  const statusBadge =
    availability === 'sold' || availability === 'reserved'
      ? AVAILABILITY_LABELS[availability]
      : featured
        ? 'Destaque'
        : null

  return (
    <TrackedProductLink
      className="group relative inline-block size-full"
      href={`/produtos/${product.slug}`}
      listName="Loja"
      product={product}
    >
      <div className="relative">
        {image ? (
          <Media
            className={clsx(
              'bg-primary-foreground relative aspect-4/3 overflow-hidden rounded-2xl border',
            )}
            height={480}
            imgClassName={clsx('size-full object-cover', {
              'transition duration-300 ease-in-out group-hover:scale-105': true,
              'opacity-80': availability === 'sold',
            })}
            resource={image}
            width={640}
          />
        ) : (
          <div className="bg-primary-foreground aspect-4/3 rounded-2xl border" />
        )}
        {statusBadge ? (
          <span
            className={clsx(
              'absolute top-3 left-3 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-medium tracking-wider uppercase',
              availability === 'sold'
                ? 'bg-destructive text-destructive-foreground'
                : availability === 'reserved'
                  ? 'bg-amber-600 text-white'
                  : 'bg-primary text-primary-foreground',
            )}
          >
            {statusBadge}
          </span>
        ) : null}
      </div>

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

          {product.auctionOnly ? (
            <span className="text-right text-sm">Leilão online</span>
          ) : (
            typeof price === 'number' && (
              <div className="shrink-0 text-right font-mono text-sm">
                {high !== price && <span className="block text-xs">A partir de</span>}
                <Price amount={price} />
                {negotiablePrice ? (
                  <span className="text-muted-foreground block text-[11px]">Negociável</span>
                ) : null}
              </div>
            )
          )}
        </div>
      </div>
    </TrackedProductLink>
  )
}
