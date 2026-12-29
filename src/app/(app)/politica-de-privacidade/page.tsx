import type { Metadata } from 'next'

import { email } from '@/lib/farmContact'

export const metadata: Metadata = {
  alternates: { canonical: '/politica-de-privacidade' },
  description:
    'Política de privacidade e tratamento de dados pessoais da Fazenda Lermen em conformidade com a LGPD.',
  title: 'Política de privacidade',
}

export default function PrivacyPolicyPage() {
  return (
    <article className="prose container max-w-3xl py-16">
      <h1>Política de privacidade (LGPD)</h1>
      <p>
        A <strong>Fazenda Lermen</strong> respeita a sua privacidade e trata dados pessoais conforme
        a Lei Geral de Proteção de Dados (Lei nº 13.709/2018 — LGPD).
      </p>

      <h2>1. Dados coletados</h2>
      <ul>
        <li>
          <strong>Pedidos e reservas:</strong> nome, e-mail e/ou telefone/WhatsApp informados para
          identificação do pedido e atendimento comercial.
        </li>
        <li>
          <strong>Conta de cliente (opcional):</strong> nome, e-mail e credenciais protegidas para
          acesso ao histórico de pedidos.
        </li>
        <li>
          <strong>Métricas de acesso (opcional):</strong> cookies de análise são ativados apenas
          após o seu consentimento no banner de cookies.
        </li>
        <li>
          <strong>Diagnóstico de falhas:</strong> recebemos relatórios técnicos do navegador para
          identificar erros na loja e no painel. Eles incluem a categoria da página e o tipo de
          falha, sem mensagens de erro, endereço completo da página ou identificadores da sua conta.
        </li>
        <li>
          <strong>Desempenho (opcional):</strong> com sua autorização, recebemos medições de
          carregamento, resposta às interações e estabilidade visual. Essas medições usam a mesma
          autorização dos cookies de análise. Você pode alterar a preferência no rodapé da loja ou
          no painel administrativo.
        </li>
      </ul>

      <h2>2. Finalidade do uso</h2>
      <p>
        Utilizamos esses dados exclusivamente para registrar solicitações de compra, entrar em
        contato sobre disponibilidade e transporte, enviar notificações sobre o andamento de pedidos,
        cumprir obrigações legais/fiscais e melhorar a experiência no site.
      </p>

      <h2>3. Compartilhamento e retenção</h2>
      <p>
        Não vendemos dados pessoais. Informações estritamente necessárias podem ser compartilhadas
        com provedores de e-mail, hospedagem ou órgãos oficiais quando exigido para emissão de
        documentação fiscal ou sanitária. Os dados são mantidos apenas pelo período necessário para
        atendimento comercial e cumprimento de obrigações legais.
      </p>

      <h2>4. Seus direitos</h2>
      <p>
        Você pode solicitar confirmação de tratamento, acesso, correção ou exclusão de seus dados
        pessoais a qualquer momento enviando um e-mail para{' '}
        <a href={`mailto:${email}`}>{email}</a>.
      </p>
    </article>
  )
}
