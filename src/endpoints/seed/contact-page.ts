import type { Form } from '@/payload-types'

import type { RequiredDataFromCollectionSlug } from 'payload'
import { heading, paragraph, richText } from './richText'

type ContactPageArgs = {
  contactForm: Form
}

export const contactPageData: (
  args: ContactPageArgs,
) => RequiredDataFromCollectionSlug<'pages'> = ({ contactForm }) => {
  return {
    slug: 'contato',
    _status: 'published',
    hero: {
      type: 'lowImpact',
      richText: richText([
        heading('h1', 'Fale com a Fazenda Lermen'),
        paragraph(
          'Atendimento direto para reserva de carneiros reprodutores Texel afixo REAL, lotes de cordeiros Texel, bovinos Angus e Red Angus PO, informações sobre o afixo GILAR e agendamento de visitas.',
        ),
      ]),
    },
    layout: [
      {
        blockType: 'formBlock',
        enableIntro: true,
        form: contactForm,
        introContent: richText([
          heading('h3', 'Envie sua mensagem'),
          paragraph(
            'Informe os animais ou lotes de interesse e retornaremos com genealogia, condições comerciais e logística de entrega.',
          ),
        ]),
      },
    ],
    meta: {
      description:
        'Entre em contato com a Fazenda Lermen para compra de carneiros reprodutores Texel, cordeiros e bovinos Angus e Red Angus PO.',
      title: 'Contato',
    },
    title: 'Contato',
  }
}
