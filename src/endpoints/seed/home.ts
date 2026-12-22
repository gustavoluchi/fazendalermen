import type { RequiredDataFromCollectionSlug } from 'payload'
import type { Media, Product } from '@/payload-types'
import { homeActivities } from './home-activities'
import { heading, paragraph, richText } from './richText'

export const homeIntroduction =
  'Fazenda familiar administrada por Renato Lermen, dedicada à criação de animais e ao plantio de arroz e soja.'

type HomePageArgs = {
  heroImage: Media
  criouloImage: Media
  agriculturaImage: Media
  featuredProducts: [Product, Product, Product]
}

export const homePageData: (args: HomePageArgs) => RequiredDataFromCollectionSlug<'pages'> = ({
  heroImage,
  criouloImage,
  agriculturaImage,
  featuredProducts,
}) => {
  return {
    slug: 'home',
    _status: 'published',
    hero: {
      type: 'highImpact',
      media: heroImage.id,
      links: [
        {
          link: {
            type: 'custom',
            appearance: 'default',
            label: 'Ver animais e lotes',
            url: '/loja',
          },
        },
        {
          link: {
            type: 'custom',
            appearance: 'outline',
            label: 'Conheça a Fazenda',
            url: '/a-fazenda',
          },
        },
      ],
      richText: richText([heading('h1', 'Fazenda Lermen'), paragraph(homeIntroduction)]),
    },
    layout: [
      {
        blockType: 'content',
        blockName: 'Destaques à Venda',
        columns: [
          {
            size: 'full',
            richText: richText([
              heading('h2', 'Genética disponível para comercialização'),
              paragraph(
                'Carneiros reprodutores Texel PO (afixo REAL), cordeiros Texel de alto rendimento e bovinos Angus e Red Angus Puro de Origem selecionados a campo.',
              ),
            ]),
          },
        ],
      },
      {
        blockType: 'threeItemGrid',
        blockName: 'Grade de Destaques',
        products: featuredProducts.map((p) => p.id),
      },
      homeActivities(),
      {
        blockType: 'carousel',
        blockName: 'Carrossel de Animais',
        populateBy: 'collection',
        relationTo: 'products',
        limit: 10,
      },
      {
        blockType: 'mediaBlock',
        blockName: 'Cavalo Crioulo GILAR',
        media: criouloImage.id,
      },
      {
        blockType: 'mediaBlock',
        blockName: 'Agricultura Arroz e Soja',
        media: agriculturaImage.id,
      },
      {
        blockType: 'cta',
        blockName: 'Chamada para Contato',
        links: [
          {
            link: {
              type: 'custom',
              appearance: 'default',
              label: 'Ir para a Loja',
              url: '/loja',
            },
          },
          {
            link: {
              type: 'custom',
              appearance: 'outline',
              label: 'Fale conosco',
              url: '/contato',
            },
          },
        ],
        richText: richText([
          heading('h3', 'Interessado em lotes fechados ou visitas à cabanha?'),
          paragraph(
            'Converse diretamente com a administração de Renato Lermen para consultar genealogia completa, exames andrológicos e condições de entrega.',
          ),
        ]),
      },
    ],
    meta: {
      description:
        'Fazenda Lermen — Venda de cordeiros Texel, carneiros reprodutores afixo REAL e bovinos Angus e Red Angus PO. Empresa familiar administrada por Renato Lermen.',
      image: heroImage.id,
      title: 'Fazenda Lermen — Genética Angus, Texel REAL & Crioulo GILAR',
    },
    title: 'Início',
  }
}
