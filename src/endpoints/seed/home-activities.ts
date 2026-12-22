import type { ContentBlock } from '@/payload-types'
import { heading, paragraph, richText } from './richText'

export function homeActivities(): ContentBlock {
  return {
    blockType: 'content',
    blockName: 'Nossas Atividades',
    columns: [
      {
        size: 'half',
        richText: richText([
          heading('h3', 'Bovinos Angus & Red Angus PO'),
          paragraph('Criação de bovinos Angus e Red Angus Puro de Origem.'),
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
          paragraph('Criação de carneiros reprodutores PO e cordeiros Texel.'),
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
          paragraph('Criação de cavalos da raça Crioula.'),
        ]),
      },
      {
        size: 'half',
        richText: richText([
          heading('h3', 'Agricultura: Arroz e Soja'),
          paragraph('Plantio de arroz e soja.'),
        ]),
      },
    ],
  }
}
