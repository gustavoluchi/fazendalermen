import type { Metadata } from 'next'
import Link from 'next/link'

import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'

export const metadata: Metadata = {
  alternates: { canonical: '/perguntas-frequentes' },
  description:
    'Respostas rápidas sobre reservas, aprovação de pedidos, frete, GTA, registros genealógicos e visitas à Fazenda Lermen.',
  title: 'Perguntas frequentes',
}

const faqs = [
  {
    id: 'aprovacao',
    q: 'O pedido feito no site confirma a compra imediatamente?',
    a: 'Não. O pedido é registrado como “Pendente de aprovação” para que Renato Lermen confirme a disponibilidade real do animal ou lote e combine as condições finais pelo WhatsApp.',
  },
  {
    id: 'pagamento',
    q: 'Quais são as formas de pagamento e reserva?',
    a: 'As condições de pagamento e eventual sinal para reserva são combinadas diretamente após a aprovação do pedido. Nenhum cartão é cobrado automaticamente no site.',
  },
  {
    id: 'frete',
    q: 'O frete está incluído no valor exibido?',
    a: 'Não. O frete é por conta do comprador e pode ser organizado por retirada na fazenda ou transporte especializado combinado pelo WhatsApp.',
  },
  {
    id: 'gta',
    q: 'Como funciona a documentação sanitária e a GTA?',
    a: 'A Guia de Trânsito Animal (GTA) e os exames ou documentos sanitários exigidos variam conforme a espécie, finalidade e estado de destino. Os detalhes são confirmados antes da retirada.',
  },
  {
    id: 'registro',
    q: 'Os animais possuem registro e genealogia?',
    a: 'Os animais registrados trazem na página do produto informações de raça, afixo (REAL, GILAR ou Fazenda Lermen), tatuagem, registro e genealogia quando aplicável. A transferência de registro é orientada durante a conclusão da venda.',
  },
  {
    id: 'cadastro',
    q: 'Preciso criar conta para solicitar um pedido?',
    a: 'Não. Você pode fazer o pedido como visitante informando nome e ao menos um contato (e-mail ou celular com DDD). Criar conta é opcional e facilita acompanhar o histórico de pedidos.',
  },
]

export default function FaqPage() {
  return (
    <article className="container max-w-3xl py-16">
      <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Perguntas frequentes</h1>
      <p className="text-muted-foreground mt-4 text-base leading-relaxed">
        Reunimos as dúvidas mais comuns sobre nosso processo de reserva, documentação e entrega de
        animais.
      </p>

      <Accordion type="single" collapsible className="mt-10 w-full">
        {faqs.map((item) => (
          <AccordionItem key={item.id} value={item.id}>
            <AccordionTrigger className="text-left text-base">{item.q}</AccordionTrigger>
            <AccordionContent className="text-muted-foreground leading-relaxed">
              {item.a}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>

      <div className="mt-10 flex flex-wrap gap-3">
        <Button asChild>
          <Link href="/como-comprar">Ver passo a passo</Link>
        </Button>
        <Button asChild variant="outline">
          <Link href="/contato">Falar conosco</Link>
        </Button>
      </div>
    </article>
  )
}
