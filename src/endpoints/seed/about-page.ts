import type { RequiredDataFromCollectionSlug } from 'payload'
import type { Media } from '@/payload-types'
import { farmHistory } from './farm-history'
import { renatoStory } from './renato-story'
import { heading, paragraph, richText } from './richText'

type AboutPageArgs = {
  heroImage: Media
}

export const aboutPageData: (args: AboutPageArgs) => RequiredDataFromCollectionSlug<'pages'> = ({
  heroImage,
}) => {
  return {
    slug: 'a-fazenda',
    _status: 'published',
    hero: {
      type: 'lowImpact',
      richText: richText([
        heading('h1', 'A Fazenda Lermen'),
        paragraph(
          'Administrada por Renato Lermen, a Fazenda Lermen é uma empresa familiar dedicada à seleção genética de animais e ao cultivo de arroz e soja.',
        ),
      ]),
    },
    layout: [
      farmHistory(),
      renatoStory(),
      {
        blockType: 'cta',
        blockName: 'CTA A Fazenda',
        links: [
          {
            link: {
              type: 'custom',
              appearance: 'default',
              label: 'Explorar a Loja',
              url: '/loja',
            },
          },
        ],
        richText: richText([
          heading('h3', 'Conheça nossa genética de perto'),
          paragraph(
            'Entre em contato para consultar lotes disponíveis de cordeiros Texel, carneiros reprodutores REAL e bovinos Angus e Red Angus PO.',
          ),
        ]),
      },
    ],
    meta: {
      description:
        'Conheça a Fazenda Lermen, empresa familiar administrada por Renato Lermen: Angus e Red Angus PO, ovinos Texel afixo REAL, cavalo Crioulo afixo GILAR e agricultura de arroz e soja.',
      image: heroImage.id,
      title: 'A Fazenda',
    },
    title: 'A Fazenda',
  }
}
