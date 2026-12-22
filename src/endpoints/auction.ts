import { APIError, type Endpoint } from 'payload'

import { auctionSnapshot, latestAuction, placeBid, requestApproval } from '@/lib/auctions/service'
import { normalizeBuyerPhone, phoneError } from '@/lib/buyerPhone'
import { createRateLimiter } from '@/lib/rateLimit'

const writes = createRateLimiter()
const privateHeaders = { 'Cache-Control': 'private, no-store' }

export const auctionStatus: Endpoint = {
  path: '/auction-status/:product',
  method: 'get',
  handler: async (req) => {
    const id = Number(req.routeParams?.product)
    if (!Number.isSafeInteger(id) || id < 1) return new Response(null, { status: 404 })
    const product = await req.payload.findByID({
      collection: 'products',
      id,
      depth: 0,
      disableErrors: true,
      select: { _status: true },
    })
    const auction =
      product?._status === 'published' ? await latestAuction(req.payload, id) : undefined
    if (!auction) return new Response(null, { status: 404, headers: privateHeaders })
    return Response.json(await auctionSnapshot(req.payload, auction, req.user ?? null), {
      headers: privateHeaders,
    })
  },
}

export const auctionWrite: Endpoint = {
  path: '/auction-action',
  method: 'post',
  handler: async (req) => {
    if (!req.user) return Response.json({ error: 'Entre na sua conta.' }, { status: 401 })
    if (
      req.headers.get('sec-fetch-site') === 'cross-site' ||
      !req.headers.get('content-type')?.startsWith('application/json')
    ) {
      return Response.json({ error: 'Solicitação inválida.' }, { status: 403 })
    }
    const rate = writes.check(`auction:${req.user.id}`, 30, 60_000)
    if (!rate.allowed) {
      return Response.json(
        { error: 'Muitas solicitações. Aguarde um instante.' },
        {
          status: 429,
          headers: { 'Retry-After': String(rate.retryAfterSeconds) },
        },
      )
    }
    try {
      const data = await req.json?.()
      if (data?.action === 'approval') {
        const phone = typeof data.phone === 'string' && normalizeBuyerPhone(data.phone)
        if (!phone) throw new APIError(phoneError, 400)
        await requestApproval(req.payload, req.user.id, phone)
      } else if (
        data?.action === 'bid' &&
        Number.isSafeInteger(data.auction) &&
        data.auction > 0 &&
        Number.isSafeInteger(data.amount) &&
        data.amount > 0 &&
        data.amount <= 1_000_000_000 &&
        typeof data.nonce === 'string' &&
        /^[a-f0-9-]{36}$/i.test(data.nonce)
      ) {
        await placeBid(req.payload, data.auction, req.user.id, data.amount, data.nonce)
      } else {
        throw new APIError('Confira os dados enviados.', 400)
      }
      return Response.json({ ok: true }, { headers: privateHeaders })
    } catch (error) {
      if (error instanceof APIError)
        return Response.json(
          { error: error.message },
          { status: error.status, headers: privateHeaders },
        )
      if (error instanceof SyntaxError)
        return Response.json({ error: 'Solicitação inválida.' }, { status: 400 })
      throw error
    }
  },
}
