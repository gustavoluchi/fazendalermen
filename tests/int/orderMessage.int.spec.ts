import { describe, expect, it } from 'vitest'
import { orderMessage } from '../../src/lib/orderMessage'
import { whatsappUrl } from '../../src/lib/farmContact'

const lot = { title: 'Texel (Lote 5 Cabeças)', quantity: 2, unitPrice: 540000 }
const at = (time: string) => new Date(`2026-12-18T${time}:00Z`)

describe('Mensagem de compra pelo WhatsApp', () => {
  it.each([
    ['08:59', 'Boa noite'],
    ['09:00', 'Bom dia'],
    ['14:59', 'Bom dia'],
    ['15:00', 'Boa tarde'],
    ['20:59', 'Boa tarde'],
    ['21:00', 'Boa noite'],
    ['01:00', 'Boa noite'],
  ])('usa o horário de Brasília às %s UTC', (time, greeting) => {
    expect(orderMessage(123, 'José', [lot], 1080000, at(time))).toMatch(
      new RegExp(`^${greeting}!`),
    )
  })

  it('mostra preços por lote, subtotais e total em reais', () => {
    const lines = [lot, { title: 'Angus', quantity: 1, unitPrice: 1850050 }]
    const message = orderMessage(123, 'José', lines, 2930050, at('10:00'))
    expect(message).not.toContain('Frete por conta do comprador.')
    expect(message).toContain('pedido #123')
    expect(message).toContain('2× Texel (Lote 5 Cabeças) — R$ 5.400,00 cada = R$ 10.800,00')
    expect(message).toContain('1× Angus — R$ 18.500,50')
    expect(message).toContain('Total do pedido — R$ 29.300,50')
  })

  it('limita o link codificado e preserva o número e o total', () => {
    const text = orderMessage(
      123,
      'José',
      [{ ...lot, title: 'ã'.repeat(400) }],
      1080000,
      at('15:00'),
    )
    expect(text).toContain('Boa tarde! Me chamo José')
    expect(text).not.toContain('Frete por conta do comprador.')
    expect(text).toContain('pedido #123')
    expect(text).toContain('R$ 10.800,00')
    expect((`${whatsappUrl}?text=${encodeURIComponent(text)}`).length).toBeLessThanOrEqual(2000)
  })
})
