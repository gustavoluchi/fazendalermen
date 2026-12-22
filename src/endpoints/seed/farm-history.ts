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
            'Para concretizar a compra, o casal vendeu o apartamento na capital e financiou parte do valor pela Caixa Econômica Estadual, com o incentivo do gerente Zely Trindade. O negócio foi fechado em 26 de outubro de 1970. Arno e Gilda saíram do Hotel Jacu e se instalaram na antiga casa da fazenda. Renato e o irmão se juntaram a eles ao fim do ano letivo.',
          ),
          paragraph(
            'Com a compra da primeira propriedade, Arno transferiu a Álvaro Lewis o arrendamento da Fazenda do Cedro.',
          ),
          heading('h3', 'Fazenda Lermen II — Pantano Grande'),
          paragraph(
            'Em abril de 1986, a convite do pai, Renato voltou a Cachoeira do Sul para administrar a fazenda. Na mesma época, Arno buscava uma segunda propriedade para ampliar a criação de gado. A abertura de capital da Recrusul permitiu que ele vendesse sua participação na empresa e investisse os recursos na expansão da fazenda.',
          ),
          paragraph(
            'Depois de visitar áreas em diferentes municípios, Arno encontrou em Pantano Grande a propriedade de Felipe Noronha. Havia outro comprador interessado, mas, quando a negociação ficou em aberto, Felipe retomou a conversa com Arno. Os dois fecharam a compra em 26 de maio de 1986. Parte dos recursos da venda das ações também serviu para formar o rebanho bovino da Fazenda Lermen II.',
          ),
          heading('h3', 'A contribuição de Arno para Cachoeira do Sul'),
          paragraph(
            'Além de trabalhar na fazenda, Arno atuou como secretário municipal de Administração. Durante sua gestão, Cachoeira do Sul recebeu sua primeira central de inseminação artificial bovina e uma usina de pasteurização de leite da Corlac. Arno também idealizou e implantou o primeiro distrito industrial da cidade, que recebeu seu nome em 2016.',
          ),
        ]),
      },
    ],
  }
}
