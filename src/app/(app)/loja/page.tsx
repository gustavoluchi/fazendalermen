import { ViewItemListTracker } from '@/components/analytics/ViewItemListTracker'
import { Grid } from '@/components/Grid'
import { ProductGridItem } from '@/components/ProductGridItem'
import configPromise from '@payload-config'
import { getPayload } from 'payload'

export const metadata = {
  description:
    'Animais e lotes disponíveis na Fazenda Lermen: cordeiros Texel, carneiros reprodutores afixo REAL e bovinos Angus e Red Angus PO.',
  title: 'Loja | Fazenda Lermen',
}

type SearchParams = { [key: string]: string | string[] | undefined }

type Props = {
  searchParams: Promise<SearchParams>
}

export default async function ShopPage({ searchParams }: Props) {
  const { q: searchValue, sort, category } = await searchParams
  const payload = await getPayload({ config: configPromise })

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
      livestock: true,
    },
    ...(sort ? { sort } : { sort: 'title' }),
    ...(searchValue || category
      ? {
          where: {
            and: [
              {
                _status: {
                  equals: 'published',
                },
              },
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
        }
      : {}),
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
