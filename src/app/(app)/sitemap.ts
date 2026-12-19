import configPromise from '@payload-config'
import type { MetadataRoute } from 'next'
import { getPayload } from 'payload'

import { getServerSideURL } from '@/utilities/getURL'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = getServerSideURL().replace(/\/+$/, '')
  const now = new Date()

  const staticEntries: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now, changeFrequency: 'weekly', priority: 1 },
    { url: `${baseUrl}/loja`, lastModified: now, changeFrequency: 'daily', priority: 0.9 },
    { url: `${baseUrl}/como-comprar`, lastModified: now, changeFrequency: 'monthly', priority: 0.7 },
    {
      url: `${baseUrl}/perguntas-frequentes`,
      lastModified: now,
      changeFrequency: 'monthly',
      priority: 0.6,
    },
    {
      url: `${baseUrl}/termos-e-condicoes`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
    {
      url: `${baseUrl}/politica-de-privacidade`,
      lastModified: now,
      changeFrequency: 'yearly',
      priority: 0.3,
    },
  ]

  if (process.env.SKIP_STATIC_PAGES === '1') {
    return staticEntries
  }

  try {
    const payload = await getPayload({ config: configPromise })

    const [pages, products, categories] = await Promise.all([
      payload.find({
        collection: 'pages',
        draft: false,
        overrideAccess: false,
        pagination: false,
        where: { _status: { equals: 'published' } },
        select: { slug: true, updatedAt: true },
      }),
      payload.find({
        collection: 'products',
        draft: false,
        overrideAccess: false,
        pagination: false,
        where: { _status: { equals: 'published' } },
        select: { slug: true, updatedAt: true },
      }),
      payload.find({
        collection: 'categories',
        overrideAccess: false,
        pagination: false,
        select: { id: true, updatedAt: true },
      }),
    ])

    const pageEntries: MetadataRoute.Sitemap = pages.docs
      .filter((page) => Boolean(page.slug) && page.slug !== 'home')
      .map((page) => ({
        url: `${baseUrl}/${page.slug}`,
        lastModified: page.updatedAt ? new Date(page.updatedAt) : now,
        changeFrequency: 'monthly',
        priority: 0.7,
      }))

    const productEntries: MetadataRoute.Sitemap = products.docs
      .filter((product) => Boolean(product.slug))
      .map((product) => ({
        url: `${baseUrl}/produtos/${product.slug}`,
        lastModified: product.updatedAt ? new Date(product.updatedAt) : now,
        changeFrequency: 'weekly',
        priority: 0.8,
      }))

    const categoryEntries: MetadataRoute.Sitemap = categories.docs.map((category) => ({
      url: `${baseUrl}/loja?category=${category.id}`,
      lastModified: category.updatedAt ? new Date(category.updatedAt) : now,
      changeFrequency: 'weekly',
      priority: 0.6,
    }))

    return [...staticEntries, ...pageEntries, ...categoryEntries, ...productEntries]
  } catch {
    return staticEntries
  }
}
