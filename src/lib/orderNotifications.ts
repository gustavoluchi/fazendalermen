import type { Payload, PayloadRequest } from 'payload'

import {
  buildOrderCreatedBuyerNotification,
  buildOrderCreatedFarmNotification,
  buildOrderStatusChangedNotification,
  enqueueAuctionNotification,
  extractNumericId,
  processPendingAuctionNotifications,
} from '@/lib/auctions/notifications'
import { getPayloadPgPool } from '@/lib/auctions/notify'
import type { Order } from '@/payload-types'

function scheduleDelivery(
  payload: Payload,
  orderId: number | null,
  req?: Pick<PayloadRequest, 'transactionID'>,
): void {
  const run = () => {
    void processPendingAuctionNotifications(
      payload,
      orderId !== null ? { orderId } : undefined,
    ).catch(() => undefined)
  }

  if (req?.transactionID != null) {
    setTimeout(run, 250).unref?.()
    return
  }

  run()
}

export async function sendOrderCreatedEmails(
  payload: Payload,
  order: Partial<Order> & { id: number | string },
  options?: { auction?: boolean; req?: Pick<PayloadRequest, 'transactionID'> },
): Promise<void> {
  if (process.env.DISABLE_ORDER_EMAILS === 'true') return
  if (!getPayloadPgPool(payload) && typeof payload?.sendEmail !== 'function') return

  const req = options?.req
  const numericOrderId = extractNumericId(order.id)

  try {
    await enqueueAuctionNotification(payload, buildOrderCreatedFarmNotification(order), req)
  } catch (error) {
    payload.logger?.error?.(
      {
        event: 'order.email_enqueue_failed',
        kind: 'order_created_farm',
        orderId: order.id,
        err: error,
      },
      'Failed to enqueue new order notification email for farm',
    )
  }

  const buyerNotification = buildOrderCreatedBuyerNotification(order)
  if (buyerNotification) {
    try {
      await enqueueAuctionNotification(payload, buyerNotification, req)
    } catch (error) {
      payload.logger?.error?.(
        {
          event: 'order.email_enqueue_failed',
          kind: 'order_created_buyer',
          orderId: order.id,
          err: error,
        },
        'Failed to enqueue order confirmation email for customer',
      )
    }
  }

  scheduleDelivery(payload, numericOrderId, req)
}

export async function sendOrderStatusChangedEmail(
  payload: Payload,
  order: Partial<Order> & { id: number | string },
  previousStatus?: string | null,
  req?: Pick<PayloadRequest, 'transactionID'>,
): Promise<void> {
  if (process.env.DISABLE_ORDER_EMAILS === 'true') return
  if (!getPayloadPgPool(payload) && typeof payload?.sendEmail !== 'function') return
  if (!order.customerEmail) return

  const notification = buildOrderStatusChangedNotification(order, previousStatus)
  if (!notification) return

  try {
    await enqueueAuctionNotification(payload, notification, req)
  } catch (error) {
    payload.logger?.error?.(
      {
        event: 'order.email_enqueue_failed',
        kind: 'order_status_changed',
        orderId: order.id,
        err: error,
      },
      'Failed to enqueue order status update email',
    )
    return
  }

  scheduleDelivery(payload, extractNumericId(order.id), req)
}
