import { sql } from '@payloadcms/db-postgres'
import { getPayload, type Payload } from 'payload'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { contactFormData } from '@/endpoints/seed/contact-form'
import {
  processPendingAuctionNotifications,
  requeueFailedAuctionNotifications,
} from '@/lib/auctions/notifications'
import { auctionTransaction, transactionSession } from '@/lib/auctions/transaction'
import { email as farmEmail } from '@/lib/farmContact'
import { sendOrderCreatedEmails } from '@/lib/orderNotifications'
import config from '@/payload.config'

let payload: Payload
const orderIds: number[] = []
const formIds: number[] = []
const submissionIds: number[] = []

async function execSQL(query: ReturnType<typeof sql>) {
  await auctionTransaction(payload, async (req) => {
    const db = await transactionSession(payload, req.transactionID)
    await db.execute(query)
  })
}

describe('Durable order notifications and contact form delivery', () => {
  beforeAll(async () => {
    payload = await getPayload({ config })
  })

  afterAll(async () => {
    if (orderIds.length) {
      await execSQL(
        sql`DELETE FROM auction_notifications WHERE order_id IN (${sql.join(
          orderIds.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      ).catch(() => undefined)
      for (const id of orderIds) {
        await payload.delete({ collection: 'orders', id, overrideAccess: true }).catch(() => undefined)
      }
    }
    for (const id of submissionIds) {
      await payload
        .delete({ collection: 'form-submissions', id, overrideAccess: true })
        .catch(() => undefined)
    }
    for (const id of formIds) {
      await payload.delete({ collection: 'forms', id, overrideAccess: true }).catch(() => undefined)
    }
  })

  it('enqueues regular order creation and status change emails durably, retries transient failures, and supports manual retry', async () => {
    const order = await payload.create({
      collection: 'orders',
      overrideAccess: true,
      data: {
        buyerName: 'Comprador Fila Durável',
        buyerPhone: '(51) 99999-1122',
        customerEmail: `durable-order-${crypto.randomUUID()}@example.com`,
        amount: 450_000,
        currency: 'BRL',
        status: 'pending',
        checkoutKey: `durable-order-${crypto.randomUUID()}`,
      },
    })
    orderIds.push(order.id)

    const originalSendEmail = payload.sendEmail
    const originalDisable = process.env.DISABLE_ORDER_EMAILS
    process.env.DISABLE_ORDER_EMAILS = 'false'

    let buyerFailCount = 0
    const sentMessages: Array<{ to?: unknown; subject?: unknown; text?: unknown }> = []
    payload.sendEmail = vi.fn(async (msg) => {
      if (String(msg.subject).startsWith(`Pedido #${order.id} registrado`) && buyerFailCount < 2) {
        buyerFailCount += 1
        throw new Error(`Simulated order SMTP error #${buyerFailCount}`)
      }
      sentMessages.push({ to: msg.to, subject: msg.subject, text: msg.text })
      return { ok: true }
    }) as typeof payload.sendEmail

    try {
      // Enqueue order created emails while farm email succeeds on fast path or worker pass
      await sendOrderCreatedEmails(payload, order)

      // Wait briefly for the fire-and-forget fast path inside sendOrderCreatedEmails to settle
      await new Promise((resolve) => {
        setTimeout(resolve, 100)
      })

      const createdNotifs = await payload.find({
        collection: 'auction-notifications',
        where: { order: { equals: order.id } },
        overrideAccess: true,
      })
      expect(createdNotifs.docs.map((doc) => doc.kind).sort()).toStrictEqual([
        'order_created_buyer',
        'order_created_farm',
      ])

      const farmNotif = createdNotifs.docs.find((d) => d.kind === 'order_created_farm')
      const buyerNotif = createdNotifs.docs.find((d) => d.kind === 'order_created_buyer')
      expect(farmNotif?.recipient).toBe(farmEmail)
      expect(buyerNotif?.recipient).toBe(order.customerEmail)
      if (!buyerNotif) throw new Error('Expected order_created_buyer notification')

      // Force max_attempts = 2 and make due so second failure transitions to failed
      await execSQL(
        sql`UPDATE auction_notifications SET max_attempts = 2, next_attempt_at = clock_timestamp() - interval '1 second' WHERE id = ${buyerNotif.id}`,
      )

      const pass = await processPendingAuctionNotifications(payload, {
        orderId: order.id,
        retryBaseMs: 100,
      })
      expect(pass.failed).toBe(1)

      const failedBuyer = await payload.findByID({
        collection: 'auction-notifications',
        id: buyerNotif.id,
        overrideAccess: true,
      })
      expect(failedBuyer.status).toBe('failed')
      expect(failedBuyer.lastError).toContain('Simulated order SMTP error #2')

      // Manual retry delivers the message
      const requeued = await requeueFailedAuctionNotifications(payload, { ids: [buyerNotif.id] })
      expect(requeued).toBe(1)
      const retriedPass = await processPendingAuctionNotifications(payload, {
        ids: [buyerNotif.id],
      })
      expect(retriedPass).toMatchObject({ claimed: 1, sent: 1, retried: 0, failed: 0 })

      // Status transition pending -> processing enqueues order_status_changed inside afterChange hook
      await payload.update({
        collection: 'orders',
        id: order.id,
        data: { status: 'processing' },
        overrideAccess: true,
      })

      const statusNotifs = await payload.find({
        collection: 'auction-notifications',
        where: {
          and: [
            { order: { equals: order.id } },
            { kind: { equals: 'order_status_changed' } },
          ],
        },
        overrideAccess: true,
      })
      expect(statusNotifs.totalDocs).toBe(1)
      expect(statusNotifs.docs[0].recipient).toBe(order.customerEmail)
      expect(statusNotifs.docs[0].subject).toContain(`Atualização do pedido #${order.id}`)

      // Ensure status notification is delivered
      await processPendingAuctionNotifications(payload, { orderId: order.id })
      const deliveredStatus = await payload.findByID({
        collection: 'auction-notifications',
        id: statusNotifs.docs[0].id,
        overrideAccess: true,
      })
      expect(deliveredStatus.status).toBe('sent')
    } finally {
      payload.sendEmail = originalSendEmail
      if (originalDisable === undefined) {
        delete process.env.DISABLE_ORDER_EMAILS
      } else {
        process.env.DISABLE_ORDER_EMAILS = originalDisable
      }
    }
  })

  it('delivers customer receipt and farm notification on contact form submission and blocks honeypot spam', async () => {
    const form = await payload.create({
      collection: 'forms',
      overrideAccess: true,
      data: {
        ...contactFormData(),
        title: `Contato Teste ${crypto.randomUUID()}`,
      },
    })
    formIds.push(form.id)

    const visitorEmail = `visitante-${crypto.randomUUID()}@example.com`
    const originalSendEmail = payload.sendEmail
    const sentEmails: Array<{ to?: unknown; subject?: unknown; html?: unknown; text?: unknown }> = []
    payload.sendEmail = vi.fn(async (msg) => {
      sentEmails.push({ to: msg.to, subject: msg.subject, html: msg.html, text: msg.text })
      return { ok: true }
    }) as typeof payload.sendEmail

    try {
      // Honeypot spam must be rejected without sending any email
      await expect(
        payload.create({
          collection: 'form-submissions',
          overrideAccess: false,
          data: {
            form: form.id,
            submissionData: [
              { field: 'full-name', value: 'Bot Spam' },
              { field: 'email', value: visitorEmail },
              { field: 'message', value: 'Buy links' },
              { field: 'website', value: 'https://spam.example.com' },
            ],
          },
        }),
      ).rejects.toThrow('Envio bloqueado.')
      expect(sentEmails).toHaveLength(0)

      // Legitimate public submission (with empty honeypot stripped) sends both emails
      const submission = await payload.create({
        collection: 'form-submissions',
        overrideAccess: false,
        data: {
          form: form.id,
          submissionData: [
            { field: 'full-name', value: 'Mariana Souza' },
            { field: 'email', value: visitorEmail },
            { field: 'phone', value: '(51) 99888-7766' },
            { field: 'interest', value: 'carneiros-texel' },
            { field: 'message', value: 'Gostaria de visitar a cabanha.' },
            { field: 'website', value: '' },
          ],
        },
      })
      submissionIds.push(submission.id)

      expect(
        submission.submissionData?.some((entry) => entry.field === 'website'),
      ).toBe(false)

      expect(sentEmails).toHaveLength(2)

      const customerEmail = sentEmails.find((m) => m.to === visitorEmail)
      const farmNotification = sentEmails.find((m) => m.to === farmEmail)

      expect(customerEmail).toBeTruthy()
      expect(customerEmail?.subject).toBe('Recebemos sua mensagem — Fazenda Lermen')

      expect(farmNotification).toBeTruthy()
      expect(farmNotification?.subject).toBe('Nova mensagem pelo site — Fazenda Lermen')
      const farmBody = String(farmNotification?.html ?? farmNotification?.text ?? '')
      expect(farmBody).toContain('Mariana Souza')
      expect(farmBody).toContain(visitorEmail)
      expect(farmBody).toContain('(51) 99888-7766')
      expect(farmBody).toContain('carneiros-texel')
      expect(farmBody).toContain('Gostaria de visitar a cabanha.')
    } finally {
      payload.sendEmail = originalSendEmail
    }
  })
})
