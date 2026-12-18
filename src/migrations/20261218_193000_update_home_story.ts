import type { MigrateDownArgs, MigrateUpArgs } from '@payloadcms/db-postgres'
import { heading, paragraph, richText } from '../endpoints/seed/richText'

const OLD_STORY =
  'Empresa familiar administrada por Renato Lermen. Seleção de gado Puro de Origem Angus e Red Angus, ovinos Texel de afixo REAL, cavalo Crioulo de afixo GILAR e agricultura de arroz e soja.'

const NEW_STORY =
  'Empresa familiar administrada por Renato Lermen, tendo como foco a criação de gado puro de origem Angus e Red-Angus, ovinos Texel de afixo REAL e cavalo Crioulo de afixo GILAR. Agricultura: arroz e soja.'

async function setHomeStory({ payload, req }: Pick<MigrateUpArgs, 'payload' | 'req'>, text: string) {
  const { docs } = await payload.find({
    collection: 'pages',
    where: { slug: { equals: 'home' } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
    req,
  })
  const home = docs[0]
  if (!home) return

  await payload.update({
    collection: 'pages',
    id: home.id,
    data: {
      hero: {
        ...home.hero,
        richText: richText([heading('h1', 'Fazenda Lermen'), paragraph(text)]),
      },
    },
    depth: 0,
    overrideAccess: true,
    context: { disableRevalidate: true },
    req,
  })
}

export async function up(args: MigrateUpArgs): Promise<void> {
  await setHomeStory(args, NEW_STORY)
}

export async function down(args: MigrateDownArgs): Promise<void> {
  await setHomeStory(args, OLD_STORY)
}
