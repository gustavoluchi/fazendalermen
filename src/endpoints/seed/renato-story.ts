import type { ContentBlock } from '@/payload-types'
import { heading, paragraph, richText } from './richText'

export function renatoStory(): ContentBlock {
  return {
    blockType: 'content',
    blockName: 'História de Renato Lermen',
    columns: [
      {
        size: 'full',
        richText: richText([
          heading('h2', 'A história de Renato Lermen'),
          paragraph(
            'Filho de Arno Reinoldo Lermen e Gilda Giovannini Lermen, Renato nasceu em 21 de fevereiro de 1957, em Marcelino Ramos (RS). Iniciou os estudos no Colégio Barão do Rio Branco, em Cachoeira do Sul, e concluiu o ginásio no Colégio Champagnat, em Porto Alegre. Seu primeiro emprego foi como estagiário na fábrica de refrigeração Recrusul, em Sapucaia do Sul.',
          ),
          paragraph(
            'Na década de 1980, foi kartista e piloto de Fórmula Ford em competições nacionais. Formou-se pela UFRGS em Administração de Empresas no segundo semestre de 1985 e em Administração Pública no primeiro semestre de 1986.',
          ),
          heading('h3', 'A volta para Cachoeira do Sul'),
          paragraph(
            'Em abril de 1986, a convite do pai, Renato voltou para Cachoeira do Sul para administrar as Fazendas Lermen, em Cachoeira do Sul e Rio Pardo. Desde então, atua como agropecuarista à frente da propriedade da família. É casado com Maria Fernanda Salerno Lermen e pai de Victoria Salerno Lermen e Lorenzo S. Lermen.',
          ),
          heading('h3', 'Atuação no setor rural'),
          paragraph(
            'Foi um dos membros mais jovens da diretoria da UDR/RS na década de 1980 e presidiu o NCCCC de 2002 a 2004. Presidiu também a Atelencruz (Associação de Telefonia Rural) até o encerramento da entidade, em 2010.',
          ),
          paragraph(
            'Foi vice-presidente da Coopec (Cooperativa Sul Carnes, de Cachoeira do Sul) de 1997 a 2002 e do Sindicato Rural de Cachoeira do Sul por três gestões.',
          ),
        ]),
      },
    ],
  }
}
