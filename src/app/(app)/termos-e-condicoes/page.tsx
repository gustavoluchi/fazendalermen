import type { Metadata } from 'next'

import { email } from '@/lib/farmContact'

export const metadata: Metadata = {
  alternates: { canonical: '/termos-e-condicoes' },
  description:
    'Termos e condições de uso do catálogo, reservas, aprovação de pedidos, transporte e documentação de animais da Fazenda Lermen.',
  title: 'Termos e condições',
}

export default function TermsPage() {
  return (
    <article className="prose container max-w-3xl py-16">
      <h1>Termos e condições</h1>
      <p>
        Estes termos regulam o uso do site da <strong>Fazenda Lermen</strong> e as solicitações de
        compra ou reserva registradas pelo catálogo online.
      </p>

      <h2>1. Modelo de venda e aprovação</h2>
      <p>
        O envio de um pedido pelo site registra uma solicitação com status{' '}
        <strong>Pendente de aprovação</strong>. A venda somente é confirmada após análise e
        aprovação expressa da Fazenda Lermen e alinhamento das condições comerciais com o comprador.
      </p>

      <h2>2. Disponibilidade, reservas e sinal</h2>
      <p>
        Animais individuais e lotes estão sujeitos à disponibilidade real no rebanho. Quando houver
        cobrança de sinal, o prazo de expiração da reserva e as regras de cancelamento ou reembolso
        serão informados e confirmados antes do pagamento.
      </p>

      <h2>3. Transporte, GTA e responsabilidade</h2>
      <p>
        Salvo acordo escrito em contrário, o frete é por conta do comprador. A emissão de GTA, nota
        fiscal, documentação sanitária e transferência de registro genealógico segue a legislação
        vigente e as regras das respectivas associações de raça.
      </p>

      <h2>4. Saúde animal e disputas</h2>
      <p>
        Eventuais questões relacionadas à saúde dos animais, inspeção no embarque ou divergências
        pós-venda serão tratadas diretamente entre comprador e vendedor, com base na documentação
        sanitária emitida no momento da entrega e nas condições acordadas.
      </p>

      <h2>5. Contato e revisão jurídica</h2>
      <p>
        Os dados fiscais completos do vendedor e eventuais cláusulas específicas constarão no
        contrato ou recibo de cada negociação. Em caso de dúvida, entre em contato pelo e-mail{' '}
        <a href={`mailto:${email}`}>{email}</a>.
      </p>
    </article>
  )
}
