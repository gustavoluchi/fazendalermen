import { auctionSnapshot, latestAuction } from '@/lib/auctions/service'
import { getOffers, structuredOffer } from '@/lib/offers'
import { getServerSideURL } from '@/utilities/getURL'
import type { Media, Product } from '@/payload-types'

import { TrackedProductLink } from '@/components/analytics/TrackedLink'
import { RenderBlocks } from '@/blocks/RenderBlocks'
import { GridTileImage } from '@/components/Grid/tile'
import { Gallery } from '@/components/product/Gallery'
import { ProductDescription } from '@/components/product/ProductDescription'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { draftMode } from 'next/headers'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import React, { Suspense } from 'react'
import { Button } from '@/components/ui/button'
import { ChevronLeftIcon } from 'lucide-react'
import type { Metadata } from 'next'

type Args = {
  params: Promise<{
    slug: string
  }>
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { slug } = await params
  const product = await queryProductBySlug({ slug })

  if (!product) return notFound()

  const gallery = product.gallery?.filter((item) => typeof item.image === 'object') || []

  const metaImage = typeof product.meta?.image === 'object' ? product.meta?.image : undefined
  const canIndex = product._status === 'published'

  const seoImage = metaImage || (gallery.length ? (gallery[0]?.image as Media) : undefined)

  return {
    alternates: {
      canonical: `/produtos/${slug}`,
    },
    description: product.meta?.description || '',
    openGraph: seoImage?.url
      ? {
          images: [
            {
              alt: seoImage?.alt,
              height: seoImage.height ?? undefined,
              url: seoImage?.url,
              width: seoImage.width ?? undefined,
            },
          ],
        }
      : null,
    robots: {
      follow: canIndex,
      googleBot: {
        follow: canIndex,
        index: canIndex,
      },
      index: canIndex,
    },
    title: product.meta?.title || product.title,
  }
}

export default async function ProductPage({ params }: Args) {
  const { slug } = await params
  const product = await queryProductBySlug({ slug })

  if (!product) return notFound()

  const gallery =
    product.gallery
      ?.filter((item) => typeof item.image === 'object')
      .map((item) => ({
        ...item,
        image: item.image as Media,
      })) || []

  const baseUrl = getServerSideURL().replace(/\/+$/, '')
  const metaImage = typeof product.meta?.image === 'object' ? product.meta?.image : undefined
  const seoImage = metaImage || (gallery.length ? gallery[0]?.image : undefined)
  const productJsonLd = {
    name: product.title,
    '@context': 'https://schema.org',
    '@type': 'Product',
    url: `${baseUrl}/produtos/${slug}`,
    description: product.meta?.description ?? product.title,
    image: seoImage?.url ? new URL(seoImage.url, baseUrl).toString() : undefined,
    offers: structuredOffer(product),
  }

  const relatedProducts =
    product.relatedProducts?.filter((relatedProduct) => typeof relatedProduct === 'object') ?? []

  let initialAuctionSnapshot: Awaited<ReturnType<typeof auctionSnapshot>> | undefined
  if (product.auctionOnly) {
    const payload = await getPayload({ config: configPromise })
    const auction = await latestAuction(payload, product.id)
    if (auction) {
      initialAuctionSnapshot = await auctionSnapshot(payload, auction, null)
    }
  }

  return (
    <React.Fragment>
      <script
        // biome-ignore lint/security/noDangerouslySetInnerHtml: Escaped JSON-LD structured data for SEO
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(productJsonLd).replace(/</g, '\\u003c'),
        }}
        type="application/ld+json"
      />
      <div className="container py-8">
        <Button asChild variant="ghost" className="mb-4">
          <Link href="/loja">
            <ChevronLeftIcon />
            Todos os lotes e animais
          </Link>
        </Button>
        <div className="bg-primary-foreground flex flex-col gap-12 rounded-lg border p-8 md:py-12 lg:flex-row lg:gap-8">
          <div className="size-full basis-full lg:basis-1/2">
            <Suspense
              fallback={
                <div className="relative aspect-square size-full max-h-[550px] overflow-hidden" />
              }
            >
              {Boolean(gallery?.length) && <Gallery gallery={gallery} />}
            </Suspense>
          </div>

          <div className="basis-full lg:basis-1/2">
            <ProductDescription product={product} initialAuctionSnapshot={initialAuctionSnapshot} />
          </div>
        </div>
      </div>

      {product.layout?.length ? <RenderBlocks blocks={product.layout} /> : null}

      {relatedProducts.length ? (
        <div className="container">
          <RelatedProducts products={relatedProducts as Product[]} />
        </div>
      ) : null}
    </React.Fragment>
  )
}

function RelatedProducts({ products }: { products: Product[] }) {
  if (!products.length) return null

  return (
    <div className="py-8">
      <h2 className="mb-4 text-2xl font-bold">Animais e Lotes Relacionados</h2>
      <ul className="flex w-full gap-4 overflow-x-auto pt-1">
        {products.map((product) => (
          <li
            className="aspect-4/3 w-full flex-none min-[475px]:w-1/2 sm:w-1/3 md:w-1/4"
            key={product.id}
          >
            <TrackedProductLink
              className="relative size-full"
              href={`/produtos/${product.slug}`}
              listName="Animais e Lotes Relacionados"
              product={product}
            >
              <GridTileImage
                label={{
                  amount: product.auctionOnly ? undefined : (getOffers(product).low ?? 0),
                  badge: product.auctionOnly ? 'Leilão online' : undefined,
                  title: product.title,
                }}
                media={product.meta?.image as Media}
              />
            </TrackedProductLink>
          </li>
        ))}
      </ul>
    </div>
  )
}

const queryProductBySlug = async ({ slug }: { slug: string }) => {
  const { isEnabled: draft } = await draftMode()

  const payload = await getPayload({ config: configPromise })

  const result = await payload.find({
    collection: 'products',
    depth: 3,
    draft,
    limit: 1,
    overrideAccess: draft,
    pagination: false,
    where: {
      and: [
        {
          slug: {
            equals: slug,
          },
        },
        ...(draft ? [] : [{ _status: { equals: 'published' } }]),
      ],
    },
    populate: {
      variants: {
        title: true,
        priceInBRL: true,
        priceInBRLEnabled: true,
        inventory: true,
        options: true,
      },
    },
  })

  return result.docs?.[0] || null
}
