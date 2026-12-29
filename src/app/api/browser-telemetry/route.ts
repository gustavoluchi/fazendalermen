import { logs, SeverityNumber } from '@opentelemetry/api'
import { parseBrowserEvent } from '@/lib/browserMonitoring/events'
import { createRateLimiter, getClientIpFromHeaders } from '@/lib/rateLimit'
import { getServerSideURL } from '@/utilities/getURL'

const maxBytes = 4096
const rateLimit = createRateLimiter()
const minute = 60_000

function respond(status: number, retryAfter?: number) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (retryAfter !== undefined) headers.set('Retry-After', String(retryAfter))
  return new Response(null, { status, headers })
}

export async function POST(request: Request) {
  if (process.env.BROWSER_MONITORING_ENABLED !== 'true') return respond(404)
  if (
    request.headers.get('origin') !== new URL(getServerSideURL()).origin ||
    ![null, 'same-origin'].includes(request.headers.get('sec-fetch-site'))
  )
    return respond(403)
  if (
    request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json'
  )
    return respond(415)
  if (request.headers.has('content-encoding')) return respond(415)
  if (Number(request.headers.get('content-length')) > maxBytes) return respond(413)

  const global = rateLimit.check('global', 300, minute)
  if (!global.allowed) return respond(429, global.retryAfterSeconds)
  const client = rateLimit.check(`client:${getClientIpFromHeaders(request.headers)}`, 20, minute)
  if (!client.allowed) return respond(429, client.retryAfterSeconds)
  if (!request.body) return respond(400)

  const reader = request.body.getReader()
  const bytes = new Uint8Array(maxBytes)
  let size = 0
  let input: unknown
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      if (size + value.length > maxBytes) {
        void reader.cancel().catch(() => {})
        return respond(413)
      }
      bytes.set(value, size)
      size += value.length
    }

    input = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
  } catch {
    return respond(400)
  }

  const event = parseBrowserEvent(input)
  if (!event) return respond(400)

  const { kind, ...attributes } = event
  logs.getLogger('browser-monitoring').emit({
    body: kind === 'error' ? 'browser.error' : 'browser.vital',
    severityNumber: kind === 'error' ? SeverityNumber.ERROR : SeverityNumber.INFO,
    attributes: { ...attributes, surface: event.route === 'admin' ? 'admin' : 'storefront' },
  })
  return respond(204)
}
