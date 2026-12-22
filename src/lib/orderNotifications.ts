import type { Payload } from 'payload'

import { email as farmEmail } from '@/lib/farmContact'
import { ORDER_STATUS_LABELS, type OrderStatusValue } from '@/lib/orderStatus'
import type { Order } from '@/payload-types'
import { getServerSideURL } from '@/utilities/getURL'

const brlFormatter = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function formatAmount(cents?: number | null): string {
  if (typeof cents !== 'number' || !Number.isFinite(cents)) return 'Sob consulta'
  return brlFormatter.format(cents / 100)
}

function getStatusLabel(status?: string | null): string {
  if (!status) return 'Atualizado'
  return ORDER_STATUS_LABELS[status as OrderStatusValue] ?? status
}

export async function sendOrderCreatedEmails(
  payload: Payload,
  order: Partial<Order> & { id: number | string },
  options?: { auction: boolean },
): Promise<void> {
  if (process.env.DISABLE_ORDER_EMAILS === 'true') return
  if (typeof payload?.sendEmail !== 'function') return

  const totalText = formatAmount(order.amount)
  const buyerName = order.buyerName?.trim() || 'Cliente'

  // Alert farm team
  try {
    await payload.sendEmail({
      to: farmEmail,
      subject: options?.auction
        ? `Leilão encerrado — Pedido #${order.id}`
        : `Novo pedido #${order.id} — Fazenda Lermen`,
      text: [
        `Novo pedido pendente de aprovação registrado no site.`,
        `Pedido: #${order.id}`,
        `Comprador: ${buyerName}`,
        order.customerEmail ? `E-mail: ${order.customerEmail}` : null,
        order.buyerPhone ? `Celular: ${order.buyerPhone}` : null,
        `Total: ${totalText}`,
      ]
        .filter(Boolean)
        .join('\n'),
    })
  } catch (error) {
    payload.logger?.warn?.(
      { event: 'order.email_failed', kind: 'farm_new_order', orderId: order.id, err: error },
      'Failed to send new order email to farm',
    )
  }

  // Send confirmation to buyer when email is available
  if (order.customerEmail) {
    try {
      await payload.sendEmail({
        to: order.customerEmail,
        subject: options?.auction
          ? `Você venceu o leilão — Pedido #${order.id}`
          : `Pedido #${order.id} registrado — Fazenda Lermen`,
        text: [
          `Olá, ${buyerName}!`,
          options?.auction
            ? `Você venceu o leilão da Fazenda Lermen. Consulte o Pedido #${order.id} para combinar os próximos passos.
${getServerSideURL()}/pedidos/${order.id}`
            : `Recebemos sua solicitação de compra na Fazenda Lermen (Pedido #${order.id}).`,
          `Total do pedido: ${totalText} (frete por conta do comprador).`,
          `Status atual: ${getStatusLabel(order.status)}.`,
          `Em breve entraremos em contato para confirmar a disponibilidade e combinar os próximos passos.`,
        ].join('\n\n'),
      })
    } catch (error) {
      payload.logger?.warn?.(
        { event: 'order.email_failed', kind: 'customer_new_order', orderId: order.id, err: error },
        'Failed to send order confirmation email to customer',
      )
    }
  }
}

export async function sendOrderStatusChangedEmail(
  payload: Payload,
  order: Partial<Order> & { id: number | string },
  previousStatus?: string | null,
): Promise<void> {
  if (process.env.DISABLE_ORDER_EMAILS === 'true') return
  if (typeof payload?.sendEmail !== 'function') return
  if (!order.customerEmail) return

  const newLabel = getStatusLabel(order.status)
  const prevLabel = getStatusLabel(previousStatus)
  const buyerName = order.buyerName?.trim() || 'Cliente'

  try {
    await payload.sendEmail({
      to: order.customerEmail,
      subject: `Atualização do pedido #${order.id}: ${newLabel} — Fazenda Lermen`,
      text: [
        `Olá, ${buyerName}!`,
        `O status do seu pedido #${order.id} na Fazenda Lermen foi atualizado.`,
        `De: ${prevLabel}`,
        `Para: ${newLabel}`,
        `Em caso de dúvidas, responda este e-mail ou fale conosco pelo WhatsApp.`,
      ].join('\n\n'),
    })
  } catch (error) {
    payload.logger?.warn?.(
      {
        event: 'order.email_failed',
        kind: 'customer_status_update',
        orderId: order.id,
        err: error,
      },
      'Failed to send order status update email',
    )
  }
}
