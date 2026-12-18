import { whatsappLink } from './farmContact'

export type OrderLine = { title: string; quantity: number; unitPrice: number }

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const money = (cents: number) => brl.format(cents / 100).replace(/\u00a0/g, ' ')

export function orderMessage(
  id: number,
  name: string,
  products: OrderLine[],
  amount: number,
  createdAt: Date,
) {
  const hour = (createdAt.getUTCHours() + 24 - 3) % 24
  const greeting = hour < 6 || hour >= 18 ? 'Boa noite' : hour < 12 ? 'Bom dia' : 'Boa tarde'
  const intro = `${greeting}! Me chamo ${name}, vim pelo site fazendalermen.com.br`
  const total = `Total do pedido — ${money(amount)}\nFrete por conta do comprador.`
  const lines = products.map(({ title, quantity, unitPrice }) => {
    const price = money(unitPrice)
    const subtotal = quantity > 1 ? ` cada = ${money(quantity * unitPrice)}` : ''
    return `• ${quantity}× ${title} — ${price}${subtotal}`
  })
  const full = [
    `${intro} e gostaria de comprar os seguintes itens do pedido #${id}.`,
    lines.join('\n'),
    total,
  ].join('\n\n')
  if (whatsappLink(full).length <= 2000) return full

  const summary = `Gostaria de confirmar minha compra referente ao pedido #${id}.\n\n${total}`
  const short = `${intro}. ${summary}`
  return whatsappLink(short).length <= 2000 ? short : `${greeting}! ${summary}`
}
