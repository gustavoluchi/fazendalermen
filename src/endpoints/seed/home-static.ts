import type { RequiredDataFromCollectionSlug } from 'payload'
import { heading, paragraph, richText } from './richText'

export const homeStaticData: () => RequiredDataFromCollectionSlug<'pages'> = () => {
  return {
    slug: 'home',
    _status: 'published',
    hero: {
      type: 'lowImpact',
      richText: richText([
        heading('h1', 'Fazenda Lermen'),
        paragraph(
          'Empresa familiar administrada por Renato Lermen, tendo como foco a criação de gado puro de origem Angus e Red-Angus, ovinos Texel de afixo REAL e cavalo Crioulo de afixo GILAR. Agricultura: arroz e soja. Acesse /admin para carregar os dados iniciais.',
        ),
      ]),
    },
    layout: [],
    meta: {
      description:
        'Fazenda Lermen — Cordeiros Texel, carneiros reprodutores afixo REAL, bovinos Angus e Red Angus PO, cavalo Crioulo afixo GILAR e agricultura de arroz e soja.',
      title: 'Fazenda Lermen',
    },
    title: 'Início',
  }
}
