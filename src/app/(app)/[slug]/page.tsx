import configPromise from '@payload-config'
import type { Metadata } from 'next'
import { unstable_cache } from 'next/cache'
import { draftMode } from 'next/headers'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import { cache } from 'react'
import { RenderBlocks } from '@/blocks/RenderBlocks'
import { FarmContact } from '@/components/FarmContact'
import { FarmGallery } from '@/components/FarmGallery'
import { FarmHome } from '@/components/FarmHome'
import { homeStaticData } from '@/endpoints/seed/home-static'
import { RenderHero } from '@/heros/RenderHero'

import type { Page } from '@/payload-types'
import { generateMeta } from '@/utilities/generateMeta'

export async function generateStaticParams() {
  // Dev runs this in separate workers, each initializing another Payload pool and schema sync.
  if (process.env.NODE_ENV === 'development' || process.env.SKIP_STATIC_PAGES === '1') return []

  const payload = await getPayload({ config: configPromise })
  const pages = await payload.find({
    collection: 'pages',
    draft: false,
    limit: 1000,
    overrideAccess: false,
    pagination: false,
    select: {
      slug: true,
    },
  })

  const params = pages.docs
    ?.filter((doc) => {
      return doc.slug !== 'home'
    })
    .map(({ slug }) => {
      return { slug }
    })

  return params
}

type Args = {
  params: Promise<{
    slug?: string
  }>
}

export default async function Page({ params }: Args) {
  const { slug = 'home' } = await params

  let page = await queryPageBySlug({
    slug,
  })

  // Remove this code once your website is seeded
  if (!page && slug === 'home') {
    page = homeStaticData() as Page
  }

  if (!page) {
    return notFound()
  }

  const { hero, layout } = page
  if (slug === 'home' && hero.type === 'highImpact') return <FarmHome hero={hero} layout={layout} />

  const isFarm = slug === 'a-fazenda'
  const rawBlocks = layout
    .filter((block) => !(slug === 'contato' && block.blockType === 'formBlock'))
    .filter((block) => !(isFarm && block.blockType === 'mediaBlock'))
    .map((block) => {
      if (!isFarm || block.blockType !== 'cta') return block
      return {
        ...block,
        links: block.links?.filter(({ link }) => link.label !== 'Falar com Renato Lermen'),
      }
    })

  // Keep `forms` admin-only on the REST API while rendering FormBlocks on published pages without exposing email configs.
  const needsFormLookup = rawBlocks.some(
    (block) => block.blockType === 'formBlock' && typeof block.form === 'number',
  )
  const formPayload = needsFormLookup ? await getPayload({ config: configPromise }) : null
  const blocks = await Promise.all(
    rawBlocks.map(async (block) => {
      if (block.blockType !== 'formBlock') return block
      const formDoc =
        typeof block.form === 'number' && formPayload
          ? await formPayload.findByID({
              collection: 'forms',
              id: block.form,
              depth: 0,
              disableErrors: true,
              overrideAccess: true,
            })
          : block.form && typeof block.form === 'object'
            ? block.form
            : null
      if (!formDoc) return block
      return {
        ...block,
        form: { ...formDoc, emails: undefined },
      }
    }),
  )

  return (
    <article
      className={
        isFarm
          ? 'flow-root pb-24 [&_.my-16]:my-12 [&_.prose_h3:not(:first-child)]:mt-7'
          : 'pt-16 pb-24'
      }
    >
      <RenderHero {...hero} type={isFarm ? 'lowImpact' : hero.type} />
      {slug === 'contato' && <FarmContact />}
      <RenderBlocks blocks={blocks} />
      {isFarm && <FarmGallery />}
    </article>
  )
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { slug = 'home' } = await params

  const page = await queryPageBySlug({
    slug,
  })

  return generateMeta({ doc: page })
}

const fetchPublishedPageBySlug = (slug: string) =>
  unstable_cache(
    async () => {
      const payload = await getPayload({ config: configPromise })

      const result = await payload.find({
        collection: 'pages',
        draft: false,
        limit: 1,
        overrideAccess: false,
        pagination: false,
        where: {
          and: [
            {
              slug: {
                equals: slug,
              },
            },
            {
              _status: {
                equals: 'published',
              },
            },
          ],
        },
      })

      return result.docs?.[0] || null
    },
    ['page', slug],
    {
      revalidate: 60,
      tags: [`page_${slug}`, 'pages'],
    },
  )()

const queryPageBySlug = cache(async ({ slug }: { slug: string }) => {
  const { isEnabled: draft } = await draftMode()

  if (!draft) {
    return fetchPublishedPageBySlug(slug)
  }

  const payload = await getPayload({ config: configPromise })

  const result = await payload.find({
    collection: 'pages',
    draft: true,
    limit: 1,
    overrideAccess: true,
    pagination: false,
    where: {
      slug: {
        equals: slug,
      },
    },
  })

  return result.docs?.[0] || null
})
