import { normalizeBuyerPhone, phoneError } from '@/lib/buyerPhone'
import { orderMessage, type OrderLine } from '@/lib/orderMessage'
import type { Endpoint } from 'payload'
import type { Order } from '@/payload-types'

const invalid = (error: string) => Response.json({ error }, { status: 400 })

export const requestOrder: Endpoint = {
  path: '/request-order',
  method: 'post',
  handler: async (req) => {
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
          priceInBRL: true,
          priceInBRLEnabled: true,
        },
        variants: {
          title: true,
          _status: true,
          product: true,
          options: true,
          inventory: true,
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
      const key = [product.id, variant?.id].join('/')
      if (
        seen.has(key) ||
        (offer.inventory ?? 0) < quantity ||
        !offer.priceInBRLEnabled ||
        !offer.priceInBRL
      ) {
        return invalid('Confira os preços e as quantidades disponíveis no carrinho.')
      }
      seen.add(key)
      amount += offer.priceInBRL * quantity
      items.push({ product: product.id, variant: variant?.id, quantity })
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
    // One order per saved cart revision, including concurrent submissions from multiple tabs.
    const checkoutKey = `${cart.id}/${cart.updatedAt}`
    const order = await req.payload.create({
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
      },
    })
    req.payload.logger.info({
      event: 'orders.created',
      itemCount: items.length,
      authenticated: Boolean(req.user),
    })
    return Response.json({
      id: order.id,
      accessToken: req.user ? undefined : order.accessToken,
      message: orderMessage(order.id, name, products, amount, new Date(order.createdAt)),
    })
  },
}
