import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-postgres'
import type { ContentBlock, Page } from '../../payload-types'

export async function updateStory(
  { payload, req }: MigrateUpArgs | MigrateDownArgs,
  story: ContentBlock,
  add: boolean,
  beforeBlockName?: string,
) {
  const { docs } = await payload.find({
    collection: 'pages',
    where: { slug: { equals: 'a-fazenda' }, _status: { equals: 'published' } },
    draft: false,
    limit: 1,
    depth: 0,
    req,
  })
  const page = docs[0]
  if (!page) return

  const draft = await payload.findByID({
    collection: 'pages',
    id: page.id,
    draft: true,
    depth: 0,
    req,
  })

  async function update(doc: Page, draft: boolean, preserveVersion = false) {
    const layout = [...doc.layout]
    const storyIndex = layout.findIndex(
      (block) => block.blockType === 'content' && block.blockName === story.blockName,
    )
    if (add && storyIndex === -1) {
      const position = layout.findIndex(
        (block) =>
          block.blockType === 'cta' || (beforeBlockName && block.blockName === beforeBlockName),
      )
      layout.splice(position === -1 ? layout.length : position, 0, story)
    } else if (!add && storyIndex !== -1) {
      layout.splice(storyIndex, 1)
    } else if (!preserveVersion) {
      return
    }
    await payload.update({
      collection: 'pages',
      id: doc.id,
      data: { ...doc, layout, _status: draft ? 'draft' : 'published' },
      draft,
      depth: 0,
      context: { disableRevalidate: true },
      req,
    })
  }

  const publishedHasStory = page.layout.some(
    (block) => block.blockType === 'content' && block.blockName === story.blockName,
  )
  await update(page, false)
  if (draft._status === 'draft') await update(draft, true, add !== publishedHasStory)
}
