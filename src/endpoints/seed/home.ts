import type { Media, Product } from '@/payload-types'
import type { RequiredDataFromCollectionSlug } from 'payload'
import { heading, paragraph, richText } from './richText'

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
      richText: richText([
        heading('h1', 'Fazenda Lermen'),
        paragraph(
          'Empresa familiar administrada por Renato Lermen, tendo como foco a criação de gado puro de origem Angus e Red-Angus, ovinos Texel de afixo REAL e cavalo Crioulo de afixo GILAR. Agricultura: arroz e soja.',
        ),
      ]),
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
      {
        blockType: 'content',
        blockName: 'Nossas Atividades',
        columns: [
          {
            size: 'half',
            richText: richText([
              heading('h3', 'Bovinos Angus & Red Angus PO'),
              paragraph(
                'Rebanho Puro de Origem com foco em precocidade sexual, fertilidade, habilidade materna e marmoreio de carcaça. Touros reprodutores e matrizes avaliados a pasto.',
              ),
            ]),
            enableLink: true,
            link: {
              type: 'custom',
              appearance: 'outline',
              label: 'Ver bovinos Angus',
              url: '/loja',
            },
          },
          {
            size: 'half',
            richText: richText([
              heading('h3', 'Ovinos Texel — Afixo REAL'),
              paragraph(
                'Tradição na seleção de ovinos Texel sob o afixo REAL. Carneiros reprodutores PO e cordeiros com excelente conformação muscular, ganho de peso e rendimento frigorífico.',
              ),
            ]),
            enableLink: true,
            link: {
              type: 'custom',
              appearance: 'outline',
              label: 'Ver ovinos Texel',
              url: '/loja',
            },
          },
          {
            size: 'half',
            richText: richText([
              heading('h3', 'Cavalo Crioulo — Afixo GILAR'),
              paragraph(
                'Criação de cavalos Crioulos de afixo GILAR, valorizando morfologia, rusticidade, temperamento e função para a lida campeira e provas da raça.',
              ),
            ]),
          },
          {
            size: 'half',
            richText: richText([
              heading('h3', 'Agricultura: Arroz e Soja'),
              paragraph(
                'Lavouras de arroz irrigado e soja conduzidas com tecnologia e integração lavoura-pecuária, garantindo sustentabilidade e alta produtividade safra após safra.',
              ),
            ]),
          },
        ],
      },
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
