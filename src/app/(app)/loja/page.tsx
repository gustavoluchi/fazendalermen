import configPromise from '@payload-config'
import type { Metadata } from 'next'
import Link from 'next/link'
import { getPayload } from 'payload'
import { ViewItemListTracker } from '@/components/analytics/ViewItemListTracker'
import { Grid } from '@/components/Grid'
import { ProductGridItem } from '@/components/ProductGridItem'
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from '@/components/ui/pagination'
import { latestAuctionSummaries } from '@/lib/auctions/service'
import { createUrl } from '@/utilities/createUrl'

const SHOP_PAGE_SIZE = 12
const VALID_BREEDS = ['texel', 'angus', 'red-angus', 'crioulo']
const VALID_SEXES = ['macho', 'femea', 'misto']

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
  const { q: searchValue, page: pageParam, ...filters } = await searchParams
  const { sort, category, availability, featured, auction, breed, sex } = filters
  const payload = await getPayload({ config: configPromise })

  const searchQuery = Array.isArray(searchValue) ? searchValue[0] : searchValue
  const availabilityValue = Array.isArray(availability) ? availability[0] : availability
  const featuredValue = Array.isArray(featured) ? featured[0] : featured
  const auctionValue = Array.isArray(auction) ? auction[0] : auction
  const breedValue = Array.isArray(breed) ? breed[0] : breed
  const sexValue = Array.isArray(sex) ? sex[0] : sex
  const rawPage = Array.isArray(pageParam) ? pageParam[0] : pageParam
  const currentPage = Math.max(1, Number.parseInt(rawPage ?? '1', 10) || 1)

  const products = await payload.find({
    collection: 'products',
    draft: false,
    limit: SHOP_PAGE_SIZE,
    page: currentPage,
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
        ...(breedValue && VALID_BREEDS.includes(breedValue)
          ? [{ 'livestock.breed': { equals: breedValue } }]
          : []),
        ...(sexValue && VALID_SEXES.includes(sexValue)
          ? [{ 'livestock.sex': { equals: sexValue } }]
          : []),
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
                  {
                    'livestock.tattoo': {
                      like: searchQuery,
                    },
                  },
                  {
                    'livestock.registration': {
                      like: searchQuery,
                    },
                  },
                  {
                    'livestock.sire': {
                      like: searchQuery,
                    },
                  },
                  {
                    'livestock.dam': {
                      like: searchQuery,
                    },
                  },
                  {
                    'livestock.lineage': {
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

  const auctionProductIds = products.docs
    .filter((product) => product.auctionOnly)
    .map((product) => product.id)
  const auctionSummaries = await latestAuctionSummaries(payload, auctionProductIds)

  const count = products.totalDocs
  const totalPages = products.totalPages
  const page = products.page ?? currentPage
  const startIndex = count === 0 ? 0 : (page - 1) * SHOP_PAGE_SIZE + 1
  const endIndex = count === 0 ? 0 : startIndex + products.docs.length - 1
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

  const baseParams = new URLSearchParams()
  if (searchQuery) baseParams.set('q', searchQuery)
  for (const [key, value] of Object.entries(filters)) {
    for (const entry of Array.isArray(value) ? value : [value]) {
      if (entry !== undefined) baseParams.append(key, entry)
    }
  }

  const resetSearchParams = new URLSearchParams()
  for (const [key, value] of Object.entries(filters)) {
    for (const entry of Array.isArray(value) ? value : [value]) {
      if (entry !== undefined) resetSearchParams.append(key, entry)
    }
  }

  function pageHref(targetPage: number) {
    const params = new URLSearchParams(baseParams)
    if (targetPage <= 1) params.delete('page')
    else params.set('page', String(targetPage))
    return createUrl('/loja', params)
  }

  function visiblePages(
    current: number,
    total: number,
  ): (number | 'ellipsis-start' | 'ellipsis-end')[] {
    if (total <= 7) return Array.from({ length: total }, (_, idx) => idx + 1)
    const pages: (number | 'ellipsis-start' | 'ellipsis-end')[] = [1]
    if (current > 3) pages.push('ellipsis-start')
    const start = Math.max(2, current - 1)
    const end = Math.min(total - 1, current + 1)
    for (let i = start; i <= end; i += 1) pages.push(i)
    if (current < total - 2) pages.push('ellipsis-end')
    pages.push(total)
    return pages
  }

  return (
    <div>
      <ViewItemListTracker listId={listId} listName={listName} products={products.docs} />
      {count > 0 ? (
        <>
          <p className="text-foreground mb-3 text-sm" role="status">
            {totalPages > 1 ? `Exibindo ${startIndex}–${endIndex} de ` : null}
            {count} {resultsText}
            {searchQuery ? <> para &quot;{searchQuery}&quot;</> : null}
          </p>
          <Grid className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {products.docs.map((product) => {
              return (
                <ProductGridItem
                  key={product.id}
                  product={product}
                  auctionSummary={auctionSummaries.get(product.id)}
                />
              )
            })}
          </Grid>
          {totalPages > 1 && (
            <Pagination className="mt-10">
              <PaginationContent>
                {products.hasPrevPage ? (
                  <PaginationItem>
                    <PaginationPrevious href={pageHref(page - 1)} />
                  </PaginationItem>
                ) : null}
                {visiblePages(page, totalPages).map((entry) =>
                  typeof entry === 'string' ? (
                    <PaginationItem key={entry}>
                      <PaginationEllipsis />
                    </PaginationItem>
                  ) : (
                    <PaginationItem key={entry}>
                      <PaginationLink href={pageHref(entry)} isActive={entry === page}>
                        {entry}
                      </PaginationLink>
                    </PaginationItem>
                  ),
                )}
                {products.hasNextPage ? (
                  <PaginationItem>
                    <PaginationNext href={pageHref(page + 1)} />
                  </PaginationItem>
                ) : null}
              </PaginationContent>
            </Pagination>
          )}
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
