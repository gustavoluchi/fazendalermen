import {
  TrackedContactAnchor,
  TrackedProductLink,
} from '@/components/analytics/TrackedLink'
import { whatsappUrl } from '@/components/FarmContact'
import type { Page, Product } from '@/payload-types'
import { Gallery } from './Gallery'
import { RenderBlocks } from '@/blocks/RenderBlocks'
import { CMSLink } from '@/components/Link'
import { Media } from '@/components/Media'
import { Price } from '@/components/Price'
import { getOffers } from '@/lib/offers'
import { RichText } from '@/components/RichText'
import { ArrowDown, ArrowRight, ArrowUpRight } from 'lucide-react'
import Link from 'next/link'
import './home.css'

export function FarmHome({ hero, layout }: Pick<Page, 'hero' | 'layout'>) {
  const grid = layout.find((b) => b.blockType === 'threeItemGrid')
  const products = grid?.products?.filter((p): p is Product => typeof p === 'object') ?? []
  const photos = [
    hero.media,
    ...layout.flatMap((b) => (b.blockType === 'mediaBlock' ? [b.media] : [])),
  ].filter((p) => !!p && typeof p === 'object')
  const [shop, about] = hero.links ?? []
  const story = hero.richText
  const remaining = layout.filter(
    (b) =>
      b !== grid &&
      b.blockType !== 'mediaBlock' &&
      !['Destaques à Venda', 'Carrossel de Animais', 'Chamada para Contato'].includes(
        b.blockName ?? '',
      ),
  )
  return (
    <article className="farm">
      <section className="farm-hero">
        {photos.length > 0 && <Gallery photos={photos} />}
        <div className="farm-copy">
          <p className="farm-kicker">Pecuária e agricultura</p>
          <h1>
            Fazenda <em>Lermen</em>
          </h1>
          <p>Seleção de bovinos Angus e Red&nbsp;Angus PO e ovinos Texel de afixo REAL.</p>
          <div className="farm-actions">
            <CMSLink
              {...(shop?.link ?? { url: '/loja', label: 'Ver animais e lotes' })}
              appearance="inline"
            >
              <ArrowRight />
            </CMSLink>
            <CMSLink
              {...(about?.link ?? { url: '/a-fazenda', label: 'Conheça a Fazenda' })}
              appearance="inline"
            >
              <ArrowUpRight />
            </CMSLink>
          </div>
        </div>
        <a href={products.length ? "#plantel" : "#historia"} className="farm-scroll">
          Explorar <ArrowDown size={17} />
        </a>
      </section>
      {/* biome-ignore lint/correctness/useUniqueElementIds: Page-level anchor target for #plantel navigation and home.css */}
      <section id="plantel" hidden={!products.length}>
        <div className="farm-heading">
          <div>
            <p className="farm-kicker">Nosso plantel</p>
            <h2>Animais em destaque</h2>
          </div>
          <Link href="/loja">
            Ver todos <ArrowRight size={19} />
          </Link>
        </div>
        <div className="farm-stock">
          {products.map((product) => {
            const image = product.gallery?.[0]?.image ?? product.meta?.image
            const { low, high } = getOffers(product)
            return (
              <TrackedProductLink
                key={product.id}
                href={`/produtos/${product.slug}`}
                listName="Destaques da Home"
                product={product}
              >
                <div className="farm-portrait">
                  {image && typeof image === 'object' && (
                    <Media
                      htmlElement={null}
                      resource={image}
                      fill
                      size="(max-width: 720px) 90vw, 30vw"
                    />
                  )}
                </div>
                <h3>
                  {product.title}
                  <ArrowUpRight />
                </h3>
                {low != null && (
                  <div>
                    {low !== high && 'A partir de '}
                    <Price as="span" amount={low} />
                  </div>
                )}
              </TrackedProductLink>
            )
          })}
        </div>
      </section>

      {photos[1] ? (
        // biome-ignore lint/correctness/useUniqueElementIds: Page-level anchor target for #historia navigation
        <section id="historia" className="farm-story">
          <Media resource={photos[1]} fill size="(max-width: 720px) 100vw, 50vw" />
          <div>
            <p className="farm-kicker">A fazenda</p>
            <h2>Um pedacinho do mundo que deu certo!</h2>
            {story ? (
              <RichText
                enableGutter={false}
                enableProse={false}
                data={{
                  ...story,
                  root: {
                    ...story.root,
                    children: story.root.children.filter((n) => n.type !== 'heading'),
                  },
                }}
              />
            ) : null}
            <Link href="/a-fazenda">
              Nossa história <ArrowRight />
            </Link>
          </div>
        </section>
      ) : null}
      <RenderBlocks blocks={remaining} />
      <section className="farm-contact">
        <h2>Alguma dúvida?</h2>
        <TrackedContactAnchor channel="whatsapp" placement="home_cta" href={whatsappUrl}>
          Falar pelo WhatsApp <ArrowUpRight />
        </TrackedContactAnchor>
      </section>
    </article>
  )
}
