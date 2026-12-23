import clsx from 'clsx'
import type React from 'react'

import { TrackedProductLink } from '@/components/analytics/TrackedLink'
import { Media } from '@/components/Media'
import { Price } from '@/components/Price'
import type { AuctionCardSummary, AuctionPhase } from '@/lib/auctions/service'
import { AVAILABILITY_LABELS } from '@/lib/livestock'
import { getOffers } from '@/lib/offers'
import type { Product } from '@/payload-types'

type Props = {
  product: Partial<Product>
  auctionSummary?: AuctionCardSummary
}

const AUCTION_PHASE_LABELS: Record<AuctionPhase, string> = {
  upcoming: 'Em breve',
  open: 'Leilão aberto',
  settling: 'Encerrando',
  sold: 'Arrematado',
  noBids: 'Encerrado',
  cancelled: 'Cancelado',
}

const shortDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Sao_Paulo',
})

export const ProductGridItem: React.FC<Props> = ({ product, auctionSummary }) => {
  const { gallery, title, livestock, availability, featured, negotiablePrice } = product

  const { low: price, high } = getOffers(product)

  const image =
    gallery?.[0]?.image && typeof gallery[0]?.image !== 'string' ? gallery[0]?.image : false

  const auctionBadgeLabel =
    product.auctionOnly && auctionSummary ? AUCTION_PHASE_LABELS[auctionSummary.phase] : null

  const statusBadge =
    availability === 'sold' || availability === 'reserved'
      ? AVAILABILITY_LABELS[availability]
      : auctionBadgeLabel
        ? auctionBadgeLabel
        : featured
          ? 'Destaque'
          : null

  const badgeTone =
    availability === 'sold'
      ? 'bg-destructive text-destructive-foreground'
      : availability === 'reserved'
        ? 'bg-amber-600 text-white'
        : auctionBadgeLabel && auctionSummary?.phase === 'open'
          ? 'bg-emerald-700 text-white'
          : auctionBadgeLabel &&
              (auctionSummary?.phase === 'sold' ||
                auctionSummary?.phase === 'noBids' ||
                auctionSummary?.phase === 'cancelled')
            ? 'bg-muted text-muted-foreground'
            : 'bg-primary text-primary-foreground'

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
              badgeTone,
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
            auctionSummary && auctionSummary.phase !== 'cancelled' ? (
              <div className="shrink-0 text-right font-mono text-sm">
                <span className="text-muted-foreground block text-[11px]">
                  {auctionSummary.amount !== null ? 'Maior lance' : 'Lance inicial'}
                </span>
                <Price amount={auctionSummary.amount ?? auctionSummary.openingBid} />
                {auctionSummary.bidCount > 0 ? (
                  <span className="text-muted-foreground block text-[11px]">
                    {auctionSummary.bidCount} {auctionSummary.bidCount === 1 ? 'lance' : 'lances'}
                  </span>
                ) : null}
              </div>
            ) : (
              <span className="text-right text-sm">Leilão online</span>
            )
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
        {product.auctionOnly &&
        auctionSummary &&
        (auctionSummary.phase === 'upcoming' || auctionSummary.phase === 'open') ? (
          <p className="text-muted-foreground text-xs">
            {auctionSummary.phase === 'upcoming'
              ? `Abre em ${shortDateFormatter.format(new Date(auctionSummary.startsAt))}`
              : `Encerra em ${shortDateFormatter.format(new Date(auctionSummary.endsAt))}`}
          </p>
        ) : null}
      </div>
    </TrackedProductLink>
  )
}
