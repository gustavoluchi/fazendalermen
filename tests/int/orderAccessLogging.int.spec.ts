import { afterEach, expect, it, vi } from 'vitest'
import { sendOrderAccessEmail } from '@/components/forms/FindOrderForm/sendOrderAccessEmail'

const payload = vi.hoisted(() => ({
  find: vi.fn(),
  sendEmail: vi.fn(),
  logger: { info: vi.fn(), error: vi.fn() },
}))
vi.mock('@payload-config', () => ({ default: {} }))
vi.mock('payload', () => ({ getPayload: () => payload }))

const args = { email: 'customer@example.com', orderID: '123' }
const orders = { docs: [{ id: 123, accessToken: 'secret-token' }] }

afterEach(() => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
})

it('sends the access link only to the customer', async () => {
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  payload.find.mockResolvedValue(orders)
  await sendOrderAccessEmail(args)
  expect(payload.sendEmail).toHaveBeenCalledWith(
    expect.objectContaining({ html: expect.stringContaining('secret-token') }),
  )
  expect(log).not.toHaveBeenCalled()
  expect(payload.logger.info.mock.calls).toStrictEqual([[{ event: 'orders.access_email_sent' }]])
})

it('distinguishes lookup and delivery failures without disclosing the outcome to the caller', async () => {
  const err = new Error('offline')
  payload.find.mockRejectedValueOnce(err).mockResolvedValueOnce(orders)
  payload.sendEmail.mockRejectedValueOnce(err)
  for (const stage of ['lookup', 'send']) {
    await expect(sendOrderAccessEmail(args)).resolves.toStrictEqual({ success: true })
    expect(payload.logger.error).toHaveBeenLastCalledWith({
      event: 'orders.access_email_failed',
      stage,
      err,
    })
  }
  expect(payload.logger.info).not.toHaveBeenCalled()
})
