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
      {
        blockType: 'content',
        blockName: 'Pilares da Fazenda',
        columns: [
          {
            size: 'half',
            richText: richText([
              heading('h2', 'Gado Angus & Red Angus PO'),
              paragraph(
                'Seleção rigorosa de bovinos Puro de Origem Angus e Red Angus, priorizando precocidade, fertilidade, habilidade materna, rusticidade a campo e qualidade superior de carcaça.',
              ),
            ]),
          },
          {
            size: 'half',
            richText: richText([
              heading('h2', 'Ovinos Texel — Afixo REAL'),
              paragraph(
                'A cabanha de ovinos Texel de afixo REAL produz carneiros reprodutores PO e cordeiros de alto rendimento de carne, conformação muscular destacada e excelente adaptação às pastagens.',
              ),
            ]),
          },
        ],
      },
      {
        blockType: 'content',
        blockName: 'Crioulo e Agricultura',
        columns: [
          {
            size: 'half',
            richText: richText([
              heading('h2', 'Cavalo Crioulo — Afixo GILAR'),
              paragraph(
                'Criação de cavalos Crioulos de afixo GILAR, unindo morfologia, funcionalidade, docilidade e resistência — tanto para o trabalho diário no campo quanto para provas funcionais.',
              ),
            ]),
          },
          {
            size: 'half',
            richText: richText([
              heading('h2', 'Agricultura: Arroz e Soja'),
              paragraph(
                'Produção agrícola tecnificada de arroz irrigado e soja, integrada ao manejo de pastagens da propriedade para conservação do solo, rotação eficiente e sustentabilidade em todas as safras.',
              ),
            ]),
          },
        ],
      },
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
