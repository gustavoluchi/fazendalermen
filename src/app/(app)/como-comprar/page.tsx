import type { Metadata } from 'next'
import Link from 'next/link'

import { FarmContact } from '@/components/FarmContact'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = {
  alternates: { canonical: '/como-comprar' },
  description:
    'Entenda passo a passo como consultar animais, solicitar reserva e concluir a compra na Fazenda Lermen com atendimento direto pelo WhatsApp.',
  title: 'Como comprar',
}

const steps = [
  {
    title: '1. Consulte os animais e lotes',
    body: 'Navegue pela loja para ver informações zootécnicas, raça, afixo, peso, idade, genealogia e disponibilidade atualizada.',
  },
  {
    title: '2. Selecione o animal ou lote desejado',
    body: 'Adicione os itens ao carrinho ou clique diretamente em “Falar no WhatsApp” na página do produto para tirar dúvidas.',
  },
  {
    title: '3. Registre a solicitação de compra',
    body: 'Informe seu nome e pelo menos um contato (e-mail ou celular com DDD). Não é obrigatório criar conta para solicitar um pedido.',
  },
  {
    title: '4. Envie a mensagem pronta no WhatsApp',
    body: 'Ao registrar o pedido pendente, o site abre o WhatsApp com os itens e o número do pedido prontos para você enviar à fazenda.',
  },
  {
    title: '5. Aprovação e combinação do transporte',
    body: 'Renato Lermen analisa a disponibilidade, aprova a venda e combina os detalhes de pagamento, sinal (quando aplicável) e transporte.',
  },
  {
    title: '6. Documentação e retirada',
    body: 'Confirmada a reserva, organizamos a documentação sanitária, GTA e transferência de registro conforme a categoria do animal.',
  },
]

export default function HowToBuyPage() {
  return (
    <article className="container max-w-4xl py-16">
      <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Como comprar</h1>
      <p className="text-muted-foreground mt-4 text-base leading-relaxed">
        Na Fazenda Lermen cada venda é acompanhada diretamente pela família. O pedido registrado no
        site fica <strong>pendente de aprovação</strong> — nenhum pagamento é cobrado
        automaticamente.
      </p>

      <div className="bg-accent mt-6 rounded-lg p-5 text-sm leading-relaxed">
        <strong>Frete por conta do comprador:</strong> o valor do transporte não está incluído no
        total do pedido e é combinado diretamente após a aprovação.
      </div>

      <ol className="mt-10 grid gap-6 md:grid-cols-2">
        {steps.map((step) => (
          <li key={step.title} className="bg-card rounded-lg border p-6">
            <h2 className="text-lg font-medium">{step.title}</h2>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">{step.body}</p>
          </li>
        ))}
      </ol>

      <div className="mt-10 flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/loja">Ver animais disponíveis</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/perguntas-frequentes">Perguntas frequentes</Link>
        </Button>
      </div>

      <section className="mt-12 border-t pt-8">
        <h2 className="text-xl font-medium">Atendimento direto</h2>
        <FarmContact />
      </section>
    </article>
  )
}
