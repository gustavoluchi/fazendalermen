import type { RequiredDataFromCollectionSlug } from 'payload'
import { heading, paragraph, richText } from './richText'

export const contactFormData: () => RequiredDataFromCollectionSlug<'forms'> = () => {
  return {
    confirmationMessage: richText([
      heading('h2', 'Mensagem enviada com sucesso!'),
      paragraph(
        'Obrigado pelo contato com a Fazenda Lermen. Nossa equipe retornará em breve para atendimento.',
      ),
    ]),
    confirmationType: 'message',
    emails: [
      {
        emailFrom: '"Fazenda Lermen" <contato@fazendalermen.com.br>',
        emailTo: '{{email}}',
        message: richText([
          paragraph(
            'Recebemos sua mensagem na Fazenda Lermen. Em breve entraremos em contato sobre sua solicitação.',
          ),
        ]),
        subject: 'Recebemos sua mensagem — Fazenda Lermen',
      },
      {
        emailFrom: '"Fazenda Lermen" <contato@fazendalermen.com.br>',
        emailTo: 'fazendalermen@hotmail.com',
        message: richText([
          paragraph('Nova mensagem recebida pelo formulário de contato do site:'),
          paragraph('Nome: {{full-name}}'),
          paragraph('E-mail: {{email}}'),
          paragraph('Telefone / WhatsApp: {{phone}}'),
          paragraph('Interesse principal: {{interest}}'),
          paragraph('Mensagem: {{message}}'),
        ]),
        subject: 'Nova mensagem pelo site — Fazenda Lermen',
      },
    ],
    fields: [
      {
        name: 'full-name',
        blockName: 'full-name',
        blockType: 'text',
        label: 'Nome completo',
        required: true,
        width: 100,
      },
      {
        name: 'email',
        blockName: 'email',
        blockType: 'email',
        label: 'E-mail',
        required: true,
        width: 50,
      },
      {
        name: 'phone',
        blockName: 'phone',
        blockType: 'text',
        label: 'Telefone / WhatsApp',
        required: false,
        width: 50,
      },
      {
        name: 'interest',
        blockName: 'interest',
        blockType: 'select',
        label: 'Interesse principal',
        options: [
          { label: 'Carneiros Reprodutores Texel (Afixo REAL)', value: 'carneiros-texel' },
          { label: 'Cordeiros Texel (Afixo REAL)', value: 'cordeiros-texel' },
          { label: 'Bovinos Angus e Red Angus PO', value: 'bovinos-angus' },
          { label: 'Cavalo Crioulo (Afixo GILAR)', value: 'cavalo-crioulo' },
          { label: 'Visita à Fazenda / Outros Assuntos', value: 'visita' },
        ],
        required: false,
        width: 100,
      },
      {
        name: 'message',
        blockName: 'message',
        blockType: 'textarea',
        label: 'Mensagem',
        required: true,
        width: 100,
      },
    ],
    redirect: undefined,
    submitButtonLabel: 'Enviar mensagem',
    title: 'Contato — Fazenda Lermen',
  }
}
