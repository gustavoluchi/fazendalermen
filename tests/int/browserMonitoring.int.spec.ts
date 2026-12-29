import { logs } from '@opentelemetry/api'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { POST } from '@/app/api/browser-telemetry/route'

const origin = 'http://localhost:3000'
const error = { kind: 'error', route: 'admin', source: 'exception', errorType: 'TypeError' }

function request(body: string, headers: Record<string, string> = {}) {
  return new Request(`${origin}/api/browser-telemetry`, {
    method: 'POST',
    body,
    headers: {
      'content-type': 'application/json',
      origin,
      'x-test-client': '192.0.2.1',
      ...headers,
    },
  })
}

describe('browser telemetry ingestion', () => {
  beforeEach(() => {
    vi.stubEnv('BROWSER_MONITORING_ENABLED', 'true')
    vi.stubEnv('NEXT_PUBLIC_SERVER_URL', origin)
    vi.stubEnv('RATE_LIMIT_IP_HEADER', 'x-test-client')
  })

  afterEach(() => {
    vi.unstubAllEnvs()
    vi.restoreAllMocks()
  })

  it('only emits allowlisted error and vital attributes', async () => {
    const emit = vi.fn()
    vi.spyOn(logs, 'getLogger').mockReturnValue({ emit, enabled: () => true })
    const vital = { kind: 'vital', route: 'order_detail', metric: 'CLS', value: 0.05 }
    expect((await POST(request(JSON.stringify(error)))).status).toBe(204)
    expect((await POST(request(JSON.stringify(vital)))).status).toBe(204)
    expect(emit.mock.calls.map(([record]) => record)).toStrictEqual([
      {
        body: 'browser.error',
        severityNumber: 17,
        attributes: {
          route: 'admin',
          source: 'exception',
          errorType: 'TypeError',
          surface: 'admin',
        },
      },
      {
        body: 'browser.vital',
        severityNumber: 9,
        attributes: { route: 'order_detail', metric: 'CLS', value: 0.05, surface: 'storefront' },
      },
    ])
  })

  it('rejects cross-origin, oversized, and unrecognized input without emitting', async () => {
    const emit = vi.fn()
    vi.spyOn(logs, 'getLogger').mockReturnValue({ emit, enabled: () => true })
    const json = JSON.stringify(error)
    expect((await POST(request(json, { origin: 'https://elsewhere.example' }))).status).toBe(403)
    expect((await POST(request(json, { 'sec-fetch-site': 'same-site' }))).status).toBe(403)
    expect((await POST(request(json, { 'content-type': 'text/plain' }))).status).toBe(415)
    expect((await POST(request('x'.repeat(4097)))).status).toBe(413)
    expect((await POST(request('{'))).status).toBe(400)
    expect(
      (await POST(request(JSON.stringify({ ...error, message: 'private@example.com' })))).status,
    ).toBe(400)
    expect((await POST(request(JSON.stringify({ ...error, route: '/pedidos/42' })))).status).toBe(
      400,
    )
    expect(
      (
        await POST(
          request(
            JSON.stringify({
              ...error,
              chunk: '/_next/static/chunks/40lo6khknic8-.js?private',
              line: 1,
              column: 1,
            }),
          ),
        )
      ).status,
    ).toBe(400)
    expect(
      (
        await POST(
          request(JSON.stringify({ kind: 'vital', route: 'admin', metric: 'CLS', value: 500 })),
        )
      ).status,
    ).toBe(400)
    expect(emit).not.toHaveBeenCalled()
  })

  it('rate-limits a client and disables ingestion with the server flag', async () => {
    const body = JSON.stringify(error)
    const headers = { 'x-test-client': '192.0.2.2' }

    for (let attempt = 0; attempt < 20; attempt++) {
      expect((await POST(request(body, headers))).status).toBe(204)
    }

    const limited = await POST(request(body, headers))
    expect(limited.status).toBe(429)
    expect(Number(limited.headers.get('retry-after'))).toBeGreaterThan(0)

    vi.stubEnv('BROWSER_MONITORING_ENABLED', 'false')
    const emit = vi.fn()
    vi.spyOn(logs, 'getLogger').mockReturnValue({ emit, enabled: () => true })
    expect((await POST(request(body))).status).toBe(404)
    expect(emit).not.toHaveBeenCalled()
  })
})
