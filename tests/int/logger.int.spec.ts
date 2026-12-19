// @vitest-environment node
import { logs, SeverityNumber } from '@opentelemetry/api'
import pino from 'pino'
import { afterEach, expect, it, vi } from 'vitest'
import { createPayloadLogger } from '@/utilities/logger'

function setup() {
  vi.stubEnv('NODE_ENV', 'production')
  vi.stubEnv('PAYLOAD_LOG_LEVEL', 'info')
  vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', 'http://localhost:4318')
  const emit = vi.fn<ReturnType<typeof logs.getLogger>['emit']>()
  vi.spyOn(logs, 'getLogger').mockReturnValue({ emit, enabled: () => true })
  const records: string[] = []
  const logger = pino(createPayloadLogger().options, { write: (line) => records.push(line) })
  return { logger, records, emit }
}

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
})

it('correlates a failed request without exporting request data or exception text', () => {
  const { logger, records, emit } = setup()
  const secret = 'private@example.com'
  const err = Object.assign(new Error(secret), { code: 'ECONNRESET', status: 503 })
  err.stack = `Error: ${secret}\n    at load (/project/src/lib/load.ts:3:5)`
  logger.error(
    {
      event: 'next.request_failed',
      route: '/pedidos/[id]',
      email: secret,
      err,
      msg: secret,
      accessToken: secret,
    },
    secret,
  )
  const safe = {
    event: 'next.request_failed',
    route: '/pedidos/[id]',
    'error.type': 'Error',
    'error.code': 'ECONNRESET',
    'error.source': 'src/lib/load.ts:3:5',
    'http.response.status_code': 503,
  }
  expect(JSON.parse(records[0])).toMatchObject(safe)
  expect(emit).toHaveBeenCalledWith(
    expect.objectContaining({
      body: 'next.request_failed',
      severityNumber: SeverityNumber.ERROR,
      attributes: safe,
    }),
  )
  expect(JSON.stringify([records, emit.mock.calls])).not.toContain(secret)
})

it('keeps warnings below the error threshold and respects disabled export', () => {
  const { logger, records, emit } = setup()
  logger.warn({ event: 'mcp.tool_call', outcome: 'rejected', durationMs: 0 })
  vi.stubEnv('OTEL_EXPORTER_OTLP_ENDPOINT', '')
  logger.info({ event: 'orders.created', authenticated: false })
  expect(emit).toHaveBeenCalledTimes(1)
  expect(emit.mock.calls[0][0]).toMatchObject({
    severityNumber: SeverityNumber.WARN,
    attributes: { outcome: 'rejected', durationMs: 0 },
  })
  expect(JSON.parse(records[1])).toMatchObject({ authenticated: false })
})

it('preserves local logging when the exporter throws', () => {
  const { logger, records, emit } = setup()
  emit.mockImplementation(() => {
    throw new Error('offline')
  })
  logger.error(new Error('secret'))
  expect(JSON.parse(records[0])).toMatchObject({ 'error.type': 'Error' })
  expect(records[0]).not.toContain('secret')
})
