import type { ContentBlock } from '@/payload-types'
import { heading, paragraph, richText } from './richText'

export function farmHistory(): ContentBlock {
  return {
    blockType: 'content',
    blockName: 'História da Fazenda Lermen',
    columns: [
      {
        size: 'full',
        richText: richText([
          heading('h2', 'A história da Fazenda Lermen'),
          heading('h3', 'Fazenda Lermen I — Cachoeira do Sul'),
          paragraph(
            'Em 1970, Arno Reinoldo Lermen e Gilda Giovannini Lermen se preparavam para morar em Porto Alegre quando surgiu a oportunidade de comprar a fazenda de um amigo, João Brandão Teixeira, no distrito de Cordilheira, em Cachoeira do Sul.',
          ),
          paragraph(
            'O casal vendeu o apartamento que havia comprado na capital e, em 26 de outubro de 1970, adquiriu a primeira fazenda da família. Arno e Gilda se mudaram naquele mesmo dia para a antiga casa da propriedade. Ao fim do ano letivo, Renato e o irmão vieram morar com eles.',
          ),
          heading('h3', 'Fazenda Lermen II — Pantano Grande'),
          paragraph(
            'Em abril de 1986, a convite do pai, Renato voltou a Cachoeira do Sul para administrar a fazenda. No mês seguinte, em 26 de maio de 1986, Arno comprou de Felipe Noronha a Fazenda Lermen II, em Pantano Grande. Com os recursos da venda de sua participação na Recrusul, Arno pagou pela terra e formou o rebanho bovino da nova propriedade.',
          ),
        ]),
      },
    ],
  }
}
