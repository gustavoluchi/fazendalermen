import configPromise from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'
import { ViewItemListTracker } from '@/components/analytics/ViewItemListTracker'
import { Grid } from '@/components/Grid'
import { ProductGridItem } from '@/components/ProductGridItem'
import { createUrl } from '@/utilities/createUrl'

type SearchParams = { [key: string]: string | string[] | undefined }

type Props = {
  searchParams: Promise<SearchParams>
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { category } = await searchParams
  const categoryValue = Array.isArray(category) ? category[0] : category

  if (categoryValue) {
    try {
      const payload = await getPayload({ config: configPromise })
      const cat = await payload.findByID({
        collection: 'categories',
        id: categoryValue,
        depth: 0,
        disableErrors: true,
        overrideAccess: false,
      })
      if (cat?.title) {
        return {
          alternates: { canonical: `/loja?category=${cat.id}` },
          description: `Confira ${cat.title} disponíveis na Fazenda Lermen. Consulte genealogia, preços e solicite reserva pelo WhatsApp.`,
          title: `${cat.title} | Loja`,
        }
      }
    } catch {
      // Fallback to default shop metadata
    }
  }

  return {
    alternates: { canonical: '/loja' },
    description:
      'Animais e lotes disponíveis na Fazenda Lermen: cordeiros Texel, carneiros reprodutores afixo REAL e bovinos Angus e Red Angus PO.',
    title: 'Loja',
  }
}

export default async function ShopPage({ searchParams }: Props) {
  const { q: searchValue, ...filters } = await searchParams
  const { sort, category, availability, featured, auction } = filters
  const payload = await getPayload({ config: configPromise })

  const searchQuery = Array.isArray(searchValue) ? searchValue[0] : searchValue
  const availabilityValue = Array.isArray(availability) ? availability[0] : availability
  const featuredValue = Array.isArray(featured) ? featured[0] : featured
  const auctionValue = Array.isArray(auction) ? auction[0] : auction

  const products = await payload.find({
    collection: 'products',
    draft: false,
    overrideAccess: false,
    select: {
      title: true,
      auctionOnly: true,
      slug: true,
      gallery: true,
      categories: true,
      priceInBRL: true,
      enableVariants: true,
      variants: true,
      availability: true,
      featured: true,
      negotiablePrice: true,
      soldAt: true,
      livestock: true,
    },
    ...(sort ? { sort } : { sort: 'title' }),
    where: {
      and: [
        {
          _status: {
            equals: 'published',
          },
        },
        ...(availabilityValue && ['available', 'reserved', 'sold'].includes(availabilityValue)
          ? [{ availability: { equals: availabilityValue } }]
          : []),
        ...(featuredValue === 'true' ? [{ featured: { equals: true } }] : []),
        ...(auctionValue === 'true' ? [{ auctionOnly: { equals: true } }] : []),
        ...(searchQuery
          ? [
              {
                or: [
                  {
                    title: {
                      like: searchQuery,
                    },
                  },
                  {
                    'meta.description': {
                      like: searchQuery,
                    },
                  },
                ],
              },
            ]
          : []),
        ...(category
          ? [
              {
                categories: {
                  contains: category,
                },
              },
            ]
          : []),
      ],
    },
  })

  const count = products.totalDocs
  const resultsText = count === 1 ? 'resultado' : 'resultados'
  const categoryValue = Array.isArray(category) ? category[0] : category
  const listId = categoryValue
    ? `shop_category_${categoryValue}`
    : searchQuery
      ? 'shop_search'
      : 'shop'
  const listName = categoryValue
    ? `Loja: ${categoryValue}`
    : searchQuery
      ? 'Resultados da busca'
      : 'Loja'
  const resetSearchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    for (const entry of Array.isArray(value) ? value : [value]) {
      if (entry !== undefined) resetSearchParams.append(key, entry)
    }
  }

  return (
    <div>
      <ViewItemListTracker listId={listId} listName={listName} products={products.docs} />
      {count > 0 ? (
        <>
          <p className="text-foreground mb-3 text-sm" role="status">
            {products.docs.length < count ? `Exibindo ${products.docs.length} de ` : null}
            {count} {resultsText}
            {searchQuery ? <> para &quot;{searchQuery}&quot;</> : null}
          </p>
          <Grid className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {products.docs.map((product) => {
              return <ProductGridItem key={product.id} product={product} />
            })}
          </Grid>
        </>
      ) : (
        <div className="border-border space-y-3 rounded-lg border p-4">
          <p role="status">
            {searchQuery
              ? `Nenhum animal ou lote encontrado para "${searchQuery}".`
              : 'Nenhum animal ou lote encontrado.'}
          </p>
          {searchQuery ? (
            <Link
              className="font-medium underline underline-offset-4"
              href={createUrl('/loja', resetSearchParams)}
              scroll={false}
            >
              Limpar busca
            </Link>
          ) : resetSearchParams.size > 0 ? (
            <Link className="font-medium underline underline-offset-4" href="/loja" scroll={false}>
              Limpar filtros
            </Link>
          ) : null}
        </div>
      )}
    </div>
  )
}
