import { ViewItemListTracker } from '@/components/analytics/ViewItemListTracker'
import { Grid } from '@/components/Grid'
import { ProductGridItem } from '@/components/ProductGridItem'
import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { getPayload } from 'payload'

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
  const { q: searchValue, sort, category, availability, featured } = await searchParams
  const payload = await getPayload({ config: configPromise })

  const availabilityValue = Array.isArray(availability) ? availability[0] : availability
  const featuredValue = Array.isArray(featured) ? featured[0] : featured

  const products = await payload.find({
    collection: 'products',
    draft: false,
    overrideAccess: false,
    select: {
      title: true,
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
        ...(searchValue
          ? [
              {
                or: [
                  {
                    title: {
                      like: searchValue,
                    },
                  },
                  {
                    'meta.description': {
                      like: searchValue,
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

  const resultsText = products.docs.length > 1 ? 'resultados' : 'resultado'
  const categoryValue = Array.isArray(category) ? category[0] : category
  const searchQuery = Array.isArray(searchValue) ? searchValue[0] : searchValue
  const listId = categoryValue ? `shop_category_${categoryValue}` : searchQuery ? 'shop_search' : 'shop'
  const listName = categoryValue ? `Loja: ${categoryValue}` : searchQuery ? 'Resultados da busca' : 'Loja'

  return (
    <div>
      <ViewItemListTracker listId={listId} listName={listName} products={products.docs} />
      {searchValue ? (
        <p className="mb-4">
          {products.docs?.length === 0
            ? 'Nenhum animal ou lote encontrado para '
            : `Exibindo ${products.docs.length} ${resultsText} para `}
          <span className="font-bold">&quot;{searchValue}&quot;</span>
        </p>
      ) : null}

      {!searchValue && products.docs?.length === 0 && (
        <p className="mb-4">Nenhum item encontrado. Tente ajustar os filtros.</p>
      )}

      {products?.docs.length > 0 ? (
        <Grid className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {products.docs.map((product) => {
            return <ProductGridItem key={product.id} product={product} />
          })}
        </Grid>
      ) : null}
    </div>
  )
}
