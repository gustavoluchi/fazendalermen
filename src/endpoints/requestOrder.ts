import type { Endpoint } from 'payload'

import { normalizeBuyerPhone, phoneError } from '@/lib/buyerPhone'
import { parseGAClientId } from '@/lib/ga4MeasurementProtocol'
import {
  type ReservableOrderItem,
  reserveOrderItems,
  restoreOrderItems,
} from '@/lib/inventoryReservation'
import { effectiveInventory } from '@/lib/livestock'
import { orderMessage, type OrderLine } from '@/lib/orderMessage'
import { sendOrderCreatedEmails } from '@/lib/orderNotifications'
import {
  checkSharedRateLimit,
  createRateLimiter,
  getClientIpFromHeaders,
  parsePositiveInt,
} from '@/lib/rateLimit'
import type { Order } from '@/payload-types'

const orderRateLimiter = createRateLimiter()

const invalid = (error: string) => Response.json({ error }, { status: 400 })

export const requestOrder: Endpoint = {
  path: '/request-order',
  method: 'post',
  handler: async (req) => {
    if (req.headers && process.env.DISABLE_ORDER_RATE_LIMIT !== 'true') {
      const defaultMax = process.env.NODE_ENV === 'production' ? 20 : 200
      const maxRequests = parsePositiveInt(process.env.ORDER_RATE_LIMIT_MAX, defaultMax)
      const windowMs = parsePositiveInt(process.env.ORDER_RATE_LIMIT_WINDOW_MS, 60_000)
      const ip = getClientIpFromHeaders(req.headers)
      const rate = await checkSharedRateLimit(
        req.payload,
        orderRateLimiter,
        `order:${ip}`,
        maxRequests,
        windowMs,
      )
      if (!rate.allowed) {
        return Response.json(
          { error: 'Muitas solicitações. Aguarde um instante.' },
          {
            status: 429,
            headers: {
              'Retry-After': String(rate.retryAfterSeconds),
            },
          },
        )
      }
    }

    const data = await req.json?.()
    const name = typeof data?.name === 'string' ? data.name.trim() : ''
    if (!name || name.length > 160) return invalid('Verifique o nome.')
    if (!Number.isSafeInteger(data.cartID)) return invalid('Verifique o carrinho.')

    const rawEmail = req.user?.email ?? data.email ?? ''
    const rawPhone = req.user ? '' : (data.phone ?? '')
    if (typeof rawEmail !== 'string' || typeof rawPhone !== 'string')
      return invalid('Verifique o e-mail e o celular.')
    const email = rawEmail.trim().toLowerCase()
    if (!email && !rawPhone.trim()) return invalid('Informe um e-mail ou celular.')
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return invalid('Verifique o e-mail.')
    const phone = normalizeBuyerPhone(rawPhone)
    if (rawPhone.trim() && !phone) return invalid(phoneError)
    if (typeof data.secret === 'string') req.query.secret = data.secret
    const cart = await req.payload.findByID({
      collection: 'carts',
      id: data.cartID,
      req,
      overrideAccess: false,
      depth: 2,
      disableErrors: true,
      populate: {
        products: {
          title: true,
          _status: true,
          enableVariants: true,
          inventory: true,
          availability: true,
          auctionOnly: true,
          herdGroup: true,
          headCount: true,
          priceInBRL: true,
          priceInBRLEnabled: true,
        },
        variants: {
          title: true,
          _status: true,
          product: true,
          options: true,
          inventory: true,
          headCount: true,
          priceInBRL: true,
          priceInBRLEnabled: true,
        },
      },
    })
    if (!cart) {
      return Response.json(
        {
          error:
            'Você perdeu o acesso a este carrinho. Recarregue a página e confira os itens antes de continuar.',
        },
        { status: 403 },
      )
    }
    if (
      !cart.items?.length ||
      cart.purchasedAt ||
      cart.currency !== 'BRL' ||
      cart.updatedAt !== data.updatedAt
    ) {
      return invalid('Confira o carrinho e atualize a página antes de tentar novamente.')
    }
    const items: NonNullable<Order['items']> = []
    const products: OrderLine[] = []
    const reservableItems: ReservableOrderItem[] = []
    const herdHeadsRequested = new Map<string, { requested: number; available: number }>()
    const seen = new Set<string>()
    let amount = 0
    for (const { product, variant, quantity } of cart.items) {
      if (
        !product ||
        typeof product !== 'object' ||
        product._status !== 'published' ||
        !Number.isSafeInteger(quantity) ||
        quantity < 1 ||
        Boolean(product.enableVariants) !== Boolean(variant)
      ) {
        return invalid('Confira os produtos e as quantidades no carrinho.')
      }
      if (product.auctionOnly) {
        return Response.json(
          { error: 'Retire do carrinho o item vendido por leilão.' },
          { status: 409 },
        )
      }
      if (product.availability === 'reserved' || product.availability === 'sold') {
        return Response.json(
          { error: `O item "${product.title}" não está mais disponível.` },
          { status: 409 },
        )
      }
      if (
        variant != null &&
        (typeof variant !== 'object' ||
          variant._status !== 'published' ||
          (typeof variant.product === 'object' ? variant.product.id : variant.product) !==
            product.id)
      ) {
        return invalid('O lote selecionado está indisponível.')
      }
      const offer = variant || product
      const rawHerd = product.herdGroup
      const herdGroupId =
        rawHerd !== null && rawHerd !== undefined
          ? typeof rawHerd === 'object'
            ? rawHerd.id
            : rawHerd
          : null
      const herdTotalHeads =
        rawHerd && typeof rawHerd === 'object' && typeof rawHerd.totalHeads === 'number'
          ? rawHerd.totalHeads
          : null
      const headCount = Math.max(
        1,
        Math.floor(
          (variant && typeof variant === 'object' && typeof variant.headCount === 'number'
            ? variant.headCount
            : product.headCount) ?? 1,
        ),
      )

      const maxStock = effectiveInventory(
        { inventory: offer.inventory ?? 0, headCount },
        herdTotalHeads,
      )
      const key = [product.id, variant?.id].join('/')
      if (
        seen.has(key) ||
        maxStock < quantity ||
        !offer.priceInBRLEnabled ||
        !offer.priceInBRL
      ) {
        return invalid('Confira os preços e as quantidades disponíveis no carrinho.')
      }

      if (herdGroupId !== null && herdTotalHeads !== null) {
        const herdKey = String(herdGroupId)
        const current = herdHeadsRequested.get(herdKey) ?? {
          requested: 0,
          available: herdTotalHeads,
        }
        const nextRequested = current.requested + quantity * headCount
        if (nextRequested > current.available) {
          return invalid('A quantidade solicitada excede o estoque compartilhado disponível.')
        }
        herdHeadsRequested.set(herdKey, {
          requested: nextRequested,
          available: current.available,
        })
      }

      seen.add(key)
      amount += offer.priceInBRL * quantity
      items.push({ product: product.id, variant: variant?.id, quantity })
      reservableItems.push({
        productId: product.id,
        variantId: variant?.id ?? null,
        quantity,
        herdGroupId,
        headCount,
      })
      const lot =
        variant?.options
          .map((o) => (typeof o === 'object' ? o.label : ''))
          .filter(Boolean)
          .join(', ') || variant?.title
      products.push({
        quantity,
        title: product.title + (lot ? ` (${lot})` : ''),
        unitPrice: offer.priceInBRL,
      })
    }
    if (amount !== cart.subtotal || amount !== data.amount)
      return invalid('Os preços mudaram. Atualize seu carrinho.')

    // Atomically reserve inventory (individual, variant, or shared herd group).
    const reservation = await reserveOrderItems(req.payload, req, reservableItems)
    if (!reservation.ok) {
      return Response.json(
        {
          error:
            'Este animal ou lote acabou de ser reservado por outro comprador. Atualize a página.',
        },
        { status: 409 },
      )
    }

    const ttlHours = parsePositiveInt(process.env.RESERVATION_TTL_HOURS, 48)
    const reservationExpiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000).toISOString()

    // One order per saved cart revision, including concurrent submissions from multiple tabs.
    const checkoutKey = `${cart.id}/${cart.updatedAt}`
    const gaClientId = parseGAClientId(data?.gaClientId)
    let order: Order
    try {
      order = await req.payload.create({
        collection: 'orders',
        req,
        depth: 0,
        overrideAccess: true,
        data: {
          checkoutKey,
          buyerName: name,
          customer: req.user?.id,
          customerEmail: email || undefined,
          buyerPhone: phone ?? undefined,
          items,
          amount,
          currency: 'BRL',
          status: 'pending',
          stockDeducted: reservation.deducted,
          reservationExpiresAt,
          ...(gaClientId ? { gaClientId } : {}),
        },
      })
    } catch (error) {
      if (reservation.deducted) {
        await restoreOrderItems(req.payload, req, items).catch(() => undefined)
      }
      throw error
    }

    req.payload.logger?.info({
      event: 'orders.created',
      itemCount: items.length,
      authenticated: Boolean(req.user),
    })

    await sendOrderCreatedEmails(req.payload, order, { req })

    return Response.json({
      id: order.id,
      accessToken: req.user ? undefined : order.accessToken,
      message: orderMessage(order.id, name, products, amount, new Date(order.createdAt)),
    })
  },
}
