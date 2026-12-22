import type { RequiredDataFromCollectionSlug } from 'payload'
import { homeIntroduction } from './home'
import { homeActivities } from './home-activities'
import { heading, paragraph, richText } from './richText'

export const homeStaticData: () => RequiredDataFromCollectionSlug<'pages'> = () => {
  return {
    slug: 'home',
    _status: 'published',
    hero: {
      type: 'lowImpact',
      richText: richText([heading('h1', 'Fazenda Lermen'), paragraph(homeIntroduction)]),
    },
    layout: [homeActivities()],
    meta: {
      description:
        'Fazenda Lermen — Cordeiros Texel, carneiros reprodutores afixo REAL, bovinos Angus e Red Angus PO, cavalo Crioulo afixo GILAR e agricultura de arroz e soja.',
      title: 'Fazenda Lermen',
    },
    title: 'Início',
  }
}
