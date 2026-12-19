'use server'

import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { getServerSideURL } from '@/utilities/getURL'

type SendOrderAccessEmailArgs = {
  email: string
  orderID: string
}

type SendOrderAccessEmailResult = {
  success: boolean
  error?: string
}

export async function sendOrderAccessEmail({
  email,
  orderID,
}: SendOrderAccessEmailArgs): Promise<SendOrderAccessEmailResult> {
  const payload = await getPayload({ config: configPromise })

  let stage = 'lookup'
  try {
    const { docs: orders } = await payload.find({
      collection: 'orders',
      where: {
        and: [{ id: { equals: orderID } }, { customerEmail: { equals: email } }],
      },
      limit: 1,
      depth: 0,
    })

    const order = orders[0]

    if (!order?.accessToken) {
      return { success: true }
    }

    const serverURL = getServerSideURL()
    const orderURL = `${serverURL}/pedidos/${order.id}?email=${encodeURIComponent(email)}&accessToken=${order.accessToken}`

    const emailBody = `
        <h1>Acompanhe seu pedido</h1>
        <p>Clique no link abaixo para visualizar os detalhes do seu pedido na Fazenda Lermen:</p>
        <p><a href="${orderURL}">Ver Pedido #${order.id}</a></p>
        <p>Ou copie e cole este endereço no seu navegador:</p>
        <p>${orderURL}</p>
        <p>Este link dá acesso aos detalhes do seu pedido.</p>
      `

    stage = 'send'

    await payload.sendEmail({
      to: email,
      subject: `Acesse seu pedido #${order.id} — Fazenda Lermen`,
      html: emailBody,
    })

    payload.logger.info({ event: 'orders.access_email_sent' })
    return { success: true }
  } catch (err) {
    payload.logger.error({ event: 'orders.access_email_failed', stage, err })
    return { success: true }
  }
}
