import type { Metadata } from 'next'

import type { Page, Product } from '../payload-types'

import { mergeOpenGraph } from './mergeOpenGraph'

export const generateMeta = async (args: { doc: Page | Product | null }): Promise<Metadata> => {
  const { doc } = args || {}

  const ogImage =
    typeof doc?.meta?.image === 'object' &&
    doc.meta.image !== null &&
    'url' in doc.meta.image &&
    `${process.env.NEXT_PUBLIC_SERVER_URL}${doc.meta.image.url}`

  const slug = typeof doc?.slug === 'string' ? doc.slug : undefined
  const canonical = slug ? (slug === 'home' ? '/' : `/${slug}`) : undefined
  const title = doc?.meta?.title || doc?.title || 'Fazenda Lermen'

  return {
    ...(canonical ? { alternates: { canonical } } : {}),
    description: doc?.meta?.description,
    openGraph: mergeOpenGraph({
      ...(doc?.meta?.description
        ? {
            description: doc?.meta?.description,
          }
        : {}),
      images: ogImage
        ? [
            {
              url: ogImage,
            },
          ]
        : undefined,
      title,
      url: canonical ?? '/',
    }),
    title,
  }
}
