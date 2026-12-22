import type { MigrateUpArgs } from '@payloadcms/db-postgres'
import { farmHistory } from '../endpoints/seed/farm-history'
import { homeIntroduction } from '../endpoints/seed/home'
import { homeActivities } from '../endpoints/seed/home-activities'
import { heading, paragraph, richText } from '../endpoints/seed/richText'
import type { Page } from '../payload-types'

function revisePage(page: Page): Pick<Page, 'hero' | 'layout'> {
  const layout = [...page.layout]
  if (page.slug === 'home') {
    const activities = homeActivities()
    const index = layout.findIndex((block) => block.blockName === activities.blockName)
    if (index === -1) layout.push(activities)
    else layout[index] = { ...activities, id: layout[index].id }

    return {
      hero: {
        ...page.hero,
        richText: richText([heading('h1', 'Fazenda Lermen'), paragraph(homeIntroduction)]),
      },
      layout,
    }
  }

  const history = farmHistory()
  return {
    hero: page.hero,
    layout: layout
      .filter(
        (block) =>
          block.blockType !== 'content' ||
          (block.blockName !== 'Pilares da Fazenda' && block.blockName !== 'Crioulo e Agricultura'),
      )
      .map((block) =>
        block.blockType === 'content' && block.blockName === history.blockName
          ? { ...history, id: block.id }
          : block,
      ),
  }
}

export async function up({ payload, req }: MigrateUpArgs): Promise<void> {
  const { docs } = await payload.find({
    collection: 'pages',
    where: { slug: { in: ['home', 'a-fazenda'] }, _status: { equals: 'published' } },
    limit: 2,
    depth: 0,
    draft: false,
    req,
  })

  for (const page of docs) {
    const draft = await payload.findByID({
      collection: 'pages',
      id: page.id,
      draft: true,
      depth: 0,
      req,
    })
    await payload.update({
      collection: 'pages',
      id: page.id,
      data: { ...page, ...revisePage(page), _status: 'published' },
      draft: false,
      depth: 0,
      context: { disableRevalidate: true },
      req,
    })
    if (draft._status === 'draft') {
      await payload.update({
        collection: 'pages',
        id: page.id,
        data: { ...draft, ...revisePage(draft), _status: 'draft' },
        draft: true,
        depth: 0,
        context: { disableRevalidate: true },
        req,
      })
    }
  }
}

export async function down(): Promise<void> {
  // Keep editorial corrections on schema rollback. Earlier text remains in Payload versions.
}
