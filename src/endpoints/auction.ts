import { APIError, type Endpoint } from 'payload'

import { checkRole } from '@/access/utilities'
import {
  drainAuctionNotifications,
  requeueFailedAuctionNotifications,
} from '@/lib/auctions/notifications'
import {
  auctionSnapshot,
  latestAuction,
  placeBid,
  requestApproval,
  settleDueAuctions,
} from '@/lib/auctions/service'
import { parseGAClientId } from '@/lib/ga4MeasurementProtocol'
import { checkSharedRateLimit, createRateLimiter, getClientIpFromHeaders } from '@/lib/rateLimit'
import { getServerSideURL } from '@/utilities/getURL'

const writes = createRateLimiter()
const reads = createRateLimiter()
const privateHeaders = { 'Cache-Control': 'private, no-store' }

function isAllowedOrigin(headers: Headers): boolean {
  const secFetchSite = headers.get('sec-fetch-site')
  if (secFetchSite === 'cross-site') return false
  if (secFetchSite) return true

  const origin = headers.get('origin')
  if (!origin) return true

  try {
    const parsedOrigin = new URL(origin).origin
    const serverOrigin = new URL(getServerSideURL()).origin
    if (parsedOrigin === serverOrigin) return true
    const host = headers.get('x-forwarded-host') || headers.get('host')
    if (host && new URL(origin).host === host) return true
    return false
  } catch {
    return false
  }
}

export const auctionStatus: Endpoint = {
  path: '/auction-status/:product',
  method: 'get',
  handler: async (req) => {
    if (req.headers && process.env.DISABLE_AUCTION_RATE_LIMIT !== 'true') {
      const ip = getClientIpFromHeaders(req.headers)
      const maxRequests = process.env.NODE_ENV === 'production' ? 120 : 600
      const rate = await checkSharedRateLimit(
        req.payload,
        reads,
        `auction-status:${ip}`,
        maxRequests,
        60_000,
      )
      if (!rate.allowed) {
        return Response.json(
          { error: 'Muitas consultas. Aguarde um instante.' },
          {
            status: 429,
            headers: {
              ...privateHeaders,
              'Retry-After': String(rate.retryAfterSeconds),
            },
          },
        )
      }
    }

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
      !isAllowedOrigin(req.headers) ||
      !req.headers.get('content-type')?.startsWith('application/json')
    ) {
      return Response.json({ error: 'Solicitação inválida.' }, { status: 403 })
    }
    try {
      const data = await req.json?.()
      if (data?.action === 'approval') {
        const rate = await checkSharedRateLimit(
          req.payload,
          writes,
          `auction:approval:${req.user.id}`,
          10,
          60_000,
        )
        if (!rate.allowed) {
          return Response.json(
            { error: 'Muitas solicitações. Aguarde um instante.' },
            {
              status: 429,
              headers: { 'Retry-After': String(rate.retryAfterSeconds) },
            },
          )
        }
        const rawPhone =
          typeof data.phone === 'string' && data.phone.trim()
            ? data.phone
            : (req.user.phone ?? '')
        const savedPhone = await requestApproval(req.payload, req.user.id, rawPhone)
        return Response.json({ ok: true, phone: savedPhone }, { headers: privateHeaders })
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
        const rate = await checkSharedRateLimit(
          req.payload,
          writes,
          `auction:bid:${req.user.id}`,
          30,
          60_000,
        )
        if (!rate.allowed) {
          return Response.json(
            { error: 'Muitas solicitações. Aguarde um instante.' },
            {
              status: 429,
              headers: { 'Retry-After': String(rate.retryAfterSeconds) },
            },
          )
        }
        await placeBid(
          req.payload,
          data.auction,
          req.user.id,
          data.amount,
          data.nonce,
          parseGAClientId(data.gaClientId),
        )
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

export const settleDueAuctionsEndpoint: Endpoint = {
  path: '/auctions/settle-due',
  method: 'post',
  handler: async (req) => {
    if (!req.user || !checkRole(['admin'], req.user)) {
      return Response.json({ error: 'Acesso negado.' }, { status: 403 })
    }
    const result = await settleDueAuctions(req.payload)
    return Response.json(result, { headers: privateHeaders })
  },
}

export const processAuctionNotificationsEndpoint: Endpoint = {
  path: '/auctions/notifications/process',
  method: 'post',
  handler: async (req) => {
    if (!req.user || !checkRole(['admin'], req.user)) {
      return Response.json({ error: 'Acesso negado.' }, { status: 403 })
    }
    const result = await drainAuctionNotifications(req.payload)
    return Response.json(result, { headers: privateHeaders })
  },
}

export const retryAuctionNotificationsEndpoint: Endpoint = {
  path: '/auctions/notifications/retry',
  method: 'post',
  handler: async (req) => {
    if (!req.user || !checkRole(['admin'], req.user)) {
      return Response.json({ error: 'Acesso negado.' }, { status: 403 })
    }
    let ids: number[] | undefined
    try {
      const body = await req.json?.()
      if (Array.isArray(body?.ids)) {
        ids = body.ids.filter(
          (id: unknown): id is number => typeof id === 'number' && Number.isSafeInteger(id) && id > 0,
        )
      }
    } catch {
      // Optional JSON body
    }
    const requeued = await requeueFailedAuctionNotifications(req.payload, { ids })
    const result = await drainAuctionNotifications(req.payload)
    return Response.json({ requeued, ...result }, { headers: privateHeaders })
  },
}
