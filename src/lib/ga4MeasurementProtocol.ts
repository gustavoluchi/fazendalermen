import type { Payload } from 'payload'

import { centavosToBRL, GA_CLIENT_ID_PATTERN, getGAMeasurementId } from '@/lib/analytics'
import type { Order } from '@/payload-types'

export type MeasurementProtocolEvent = {
  name: string
  params?: Record<string, unknown>
}

export type MeasurementProtocolDeps = {
  fetchFn?: typeof fetch
  measurementId?: string
  apiSecret?: string
}

export type MeasurementProtocolResult = {
  ok: boolean
  skipped?: 'unconfigured' | 'invalid_client_id'
  status?: number
}

export function parseGAClientId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  if (!GA_CLIENT_ID_PATTERN.test(trimmed)) return undefined
  return trimmed
}

export async function sendMeasurementProtocolEvent(
  params: { clientId: string; events: MeasurementProtocolEvent[] },
  deps?: MeasurementProtocolDeps,
): Promise<MeasurementProtocolResult> {
  const measurementId = deps?.measurementId ?? getGAMeasurementId()
  const apiSecret = (deps?.apiSecret ?? process.env.GA_MEASUREMENT_PROTOCOL_API_SECRET)?.trim()

  if (!measurementId || !apiSecret) {
    return { ok: false, skipped: 'unconfigured' }
  }

  const clientId = parseGAClientId(params.clientId)
  if (!clientId) {
    return { ok: false, skipped: 'invalid_client_id' }
  }

  const endpoint = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(apiSecret)}`
  const fetchFn = deps?.fetchFn ?? fetch

  try {
    const response = await fetchFn(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_id: clientId,
        events: params.events,
      }),
      signal: AbortSignal.timeout(4000),
    })

    return { ok: response.ok, status: response.status }
  } catch {
    return { ok: false }
  }
}

async function resolveItemNames(
  payload: Payload,
  items: NonNullable<Order['items']>,
): Promise<Map<number, string>> {
  const names = new Map<number, string>()
  const missingIds = new Set<number>()

  for (const item of items) {
    if (item.product && typeof item.product === 'object') {
      if (item.product.title) names.set(item.product.id, item.product.title)
    } else if (typeof item.product === 'number') {
      missingIds.add(item.product)
    }
  }

  if (missingIds.size === 0) return names

  try {
    const found = await payload.find({
      collection: 'products',
      where: { id: { in: Array.from(missingIds) } },
      depth: 0,
      limit: missingIds.size,
      overrideAccess: true,
    })
    for (const product of found.docs) {
      if (product.title) names.set(product.id, product.title)
    }
  } catch {
    // Fallback to ID-based names if lookup fails
  }

  return names
}

export async function sendServerPurchase(
  payload: Payload,
  order: Order,
  deps?: MeasurementProtocolDeps,
): Promise<boolean> {
  if (order.gaPurchaseSent) return false

  const clientId = parseGAClientId(order.gaClientId)
  if (!clientId) return false

  const orderItems = Array.isArray(order.items) ? order.items : []
  const itemNames = await resolveItemNames(payload, orderItems)
  const items = orderItems.map((item) => {
    const productId = typeof item.product === 'object' ? item.product?.id : item.product
    const id = productId !== null && productId !== undefined ? Number(productId) : undefined
    const name =
      (id !== undefined ? itemNames.get(id) : undefined) ??
      (id !== undefined ? `Produto #${id}` : 'Produto')

    return {
      item_id: id !== undefined ? String(id) : 'unknown',
      item_name: name,
      quantity: item.quantity ?? 1,
    }
  })

  const value = centavosToBRL(order.negotiatedAmount ?? order.amount) ?? 0
  const shipping = centavosToBRL(order.freightQuoteAmount)

  const result = await sendMeasurementProtocolEvent(
    {
      clientId,
      events: [
        {
          name: 'purchase',
          params: {
            transaction_id: String(order.id),
            currency: 'BRL',
            value,
            ...(shipping !== undefined ? { shipping } : {}),
            ...(items.length ? { items } : {}),
          },
        },
      ],
    },
    deps,
  )

  if (result.ok) {
    try {
      await payload.update({
        collection: 'orders',
        id: order.id,
        data: { gaPurchaseSent: true },
        context: { skipOrderSideEffects: true },
        overrideAccess: true,
      })
    } catch (error) {
      payload.logger?.warn({
        event: 'ga4.mp_purchase_mark_failed',
        orderId: order.id,
        err: error,
      })
    }
    payload.logger?.info({
      event: 'ga4.mp_purchase_sent',
      orderId: order.id,
      status: result.status,
    })
    return true
  }

  if (!result.skipped) {
    payload.logger?.warn({
      event: 'ga4.mp_purchase_failed',
      orderId: order.id,
      status: result.status,
    })
  }
  return false
}

export async function sendServerAuctionWon(
  payload: Payload,
  params: { auctionId: number; order: Order; productId: number },
  deps?: MeasurementProtocolDeps,
): Promise<boolean> {
  const clientId = parseGAClientId(params.order.gaClientId)
  if (!clientId) return false

  const value = centavosToBRL(params.order.amount)
  const result = await sendMeasurementProtocolEvent(
    {
      clientId,
      events: [
        {
          name: 'auction_won',
          params: {
            auction_id: String(params.auctionId),
            order_id: String(params.order.id),
            item_id: String(params.productId),
            currency: 'BRL',
            ...(value !== undefined ? { value } : {}),
          },
        },
      ],
    },
    deps,
  )

  if (result.ok) {
    payload.logger?.info({
      event: 'ga4.mp_auction_won_sent',
      auctionId: params.auctionId,
      orderId: params.order.id,
      status: result.status,
    })
    return true
  }

  if (!result.skipped) {
    payload.logger?.warn({
      event: 'ga4.mp_auction_won_failed',
      auctionId: params.auctionId,
      orderId: params.order.id,
      status: result.status,
    })
  }
  return false
}
