import config from '@payload-config'
import { getPayload } from 'payload'

import { getAuctionEventHub } from '@/lib/auctions/realtime'
import { latestAuction } from '@/lib/auctions/service'
import { checkSharedRateLimit, createRateLimiter, getClientIpFromHeaders } from '@/lib/rateLimit'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const streamConnectLimiter = createRateLimiter()
const activeStreamsByIp = new Map<string, number>()
let activeStreamsTotal = 0

const HEARTBEAT_INTERVAL_MS = 25_000
const MAX_GLOBAL_STREAMS = 500
const privateNoStore = { 'Cache-Control': 'private, no-store' }

function sseHeaders(): HeadersInit {
  return {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'private, no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  }
}

export async function GET(
  request: Request,
  context: { params: Promise<{ product: string }> },
): Promise<Response> {
  const rateLimitEnabled = process.env.DISABLE_AUCTION_RATE_LIMIT !== 'true'
  const ip = getClientIpFromHeaders(request.headers)
  const isProd = process.env.NODE_ENV === 'production'

  const payload = await getPayload({ config })

  if (rateLimitEnabled) {
    const rate = await checkSharedRateLimit(
      payload,
      streamConnectLimiter,
      `auction-stream:${ip}`,
      isProd ? 30 : 600,
      60_000,
    )
    if (!rate.allowed) {
      return Response.json(
        { error: 'Muitas conexões. Aguarde um instante.' },
        {
          status: 429,
          headers: { ...privateNoStore, 'Retry-After': String(rate.retryAfterSeconds) },
        },
      )
    }

    const ipCount = activeStreamsByIp.get(ip) ?? 0
    if (ipCount >= (isProd ? 20 : 100) || activeStreamsTotal >= MAX_GLOBAL_STREAMS) {
      return Response.json(
        { error: 'Limite de conexões em tempo real atingido.' },
        {
          status: 429,
          headers: { ...privateNoStore, 'Retry-After': '5' },
        },
      )
    }
  }

  const { product: rawProduct } = await context.params
  const id = Number(rawProduct)
  if (!Number.isSafeInteger(id) || id < 1) {
    return new Response(null, { status: 404, headers: privateNoStore })
  }

  const productDoc = await payload.findByID({
    collection: 'products',
    id,
    depth: 0,
    disableErrors: true,
    select: { _status: true },
  })
  const auction =
    productDoc?._status === 'published' ? await latestAuction(payload, id) : undefined
  if (!auction) {
    return new Response(null, { status: 404, headers: privateNoStore })
  }

  const { user } = await payload.auth({ headers: request.headers }).catch(() => ({ user: null }))
  const userId = user?.id ?? null

  if (rateLimitEnabled) {
    activeStreamsTotal += 1
    activeStreamsByIp.set(ip, (activeStreamsByIp.get(ip) ?? 0) + 1)
  }

  const encoder = new TextEncoder()
  let closed = false
  let unsubscribe: (() => void) | undefined
  let heartbeat: ReturnType<typeof setInterval> | undefined

  const releaseSlot = () => {
    if (!rateLimitEnabled) return
    activeStreamsTotal = Math.max(0, activeStreamsTotal - 1)
    const remaining = (activeStreamsByIp.get(ip) ?? 1) - 1
    if (remaining <= 0) {
      activeStreamsByIp.delete(ip)
    } else {
      activeStreamsByIp.set(ip, remaining)
    }
  }

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const cleanup = () => {
        if (closed) return
        closed = true
        if (heartbeat) {
          clearInterval(heartbeat)
          heartbeat = undefined
        }
        request.signal.removeEventListener('abort', cleanup)
        unsubscribe?.()
        unsubscribe = undefined
        releaseSlot()
        try {
          controller.close()
        } catch {
          // Stream already closed or errored
        }
      }

      const sendRaw = (chunk: string) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(chunk))
        } catch {
          cleanup()
        }
      }

      const sendEvent = (event: string, data: unknown) => {
        sendRaw(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      }

      request.signal.addEventListener('abort', cleanup, { once: true })
      if (request.signal.aborted) {
        cleanup()
        return
      }

      sendRaw(': connected\n\n')

      heartbeat = setInterval(() => {
        sendRaw(': ping\n\n')
      }, HEARTBEAT_INTERVAL_MS)
      heartbeat.unref?.()

      void getAuctionEventHub()
        .subscribe(payload, {
          productId: id,
          userId,
          send: sendEvent,
        })
        .then((unsub) => {
          if (closed || request.signal.aborted) {
            unsub()
            cleanup()
            return
          }
          unsubscribe = unsub
        })
        .catch(() => {
          cleanup()
        })
    },
    cancel() {
      if (closed) return
      closed = true
      if (heartbeat) {
        clearInterval(heartbeat)
        heartbeat = undefined
      }
      unsubscribe?.()
      unsubscribe = undefined
      releaseSlot()
    },
  })

  return new Response(stream, { headers: sseHeaders() })
}
