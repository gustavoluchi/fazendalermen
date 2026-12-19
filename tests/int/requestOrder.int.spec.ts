import { describe, expect, it, vi } from 'vitest'
import { requestOrder } from '../../src/endpoints/requestOrder'

async function submit(
  contact: { name?: string; email?: string; phone?: string },
  loggedIn = false,
) {
  const create = vi.fn().mockResolvedValue({ id: 3, createdAt: new Date(), accessToken: 'token' })
  const req = {
    json: async () => ({ cartID: 1, updatedAt: 'now', amount: 500, name: 'Ana', ...contact }),
    user: loggedIn ? { id: 5, email: 'ana@example.com' } : null,
    query: {},
    payload: {
      logger: { info: vi.fn() },
      create,
      findByID: async () => ({
        id: 1,
        updatedAt: 'now',
        currency: 'BRL',
        subtotal: 500,
        items: [
          {
            quantity: 1,
            product: {
              id: 2,
              title: 'Texel',
              _status: 'published',
              inventory: 1,
              priceInBRLEnabled: true,
              priceInBRL: 500,
            },
          },
        ],
      }),
    },
  }
  const response = await requestOrder.handler(
    req as unknown as Parameters<typeof requestOrder.handler>[0],
  )
  return { response, create, log: req.payload.logger.info }
}

describe('Contato do comprador', () => {
  it.each([
    { email: 'ana@example.com' },
    { phone: '51912345678' },
    { phone: '(51) 91234-5678', email: 'ana@example.com' },
  ])('registra pedido de visitante sem endereço com %o', async (contact) => {
    const { response, create, log } = await submit(contact)
    expect(log.mock.calls).toStrictEqual([
      [{ event: 'orders.created', authenticated: false, itemCount: 1 }],
    ])
    expect(response.status).toBe(200)
    const data = create.mock.calls[0][0].data
    expect(data.status).toBe('pending')
    expect(data.customerEmail).toBe(contact.email)
    expect(data.buyerPhone).toBe(contact.phone ? '(51) 91234-5678' : undefined)
    expect(data).not.toHaveProperty('shippingAddress')
    expect((await response.json()).accessToken).toBe('token')
  })

  it('usa o e-mail da conta sem exigir endereço', async () => {
    const { response, create } = await submit({}, true)
    expect(response.status).toBe(200)
    expect(create.mock.calls[0][0].data).toMatchObject({
      customer: 5,
      customerEmail: 'ana@example.com',
    })
    expect((await response.json()).accessToken).toBeUndefined()
  })

  it.each([
    {},
    { name: ' ', phone: '51912345678' },
    { phone: '00912345678' },
    { phone: '51812345678' },
    { phone: '5191234567' },
    { phone: '519123456789' },
    { phone: '51abc912345678' },
    { phone: '123', email: 'ana@example.com' },
    { phone: '51912345678', email: 'invalido' },
  ])('recusa dados inválidos %o', async (contact) => {
    const { response, create, log } = await submit(contact)
    expect(response.status).toBe(400)
    expect(log).not.toHaveBeenCalled()
    expect(create).not.toHaveBeenCalled()
  })
})
