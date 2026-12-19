import { context, logs, SeverityNumber, trace } from '@opentelemetry/api'
import type pino from 'pino'
import pinoPretty from 'pino-pretty'

const PINO_LEVEL_TO_OTEL: Record<number, { severityNumber: SeverityNumber; severityText: string }> =
  {
    10: { severityNumber: SeverityNumber.TRACE, severityText: 'TRACE' },
    20: { severityNumber: SeverityNumber.DEBUG, severityText: 'DEBUG' },
    30: { severityNumber: SeverityNumber.INFO, severityText: 'INFO' },
    40: { severityNumber: SeverityNumber.WARN, severityText: 'WARN' },
    50: { severityNumber: SeverityNumber.ERROR, severityText: 'ERROR' },
    60: { severityNumber: SeverityNumber.FATAL, severityText: 'FATAL' },
  }

// Only application-controlled labels and measurements may cross the logging boundary.
// Payload errors may contain SQL parameters, request data or email bodies, even in stacks.
const fields = [
  'event',
  'outcome',
  'reason',
  'tool',
  'clientId',
  'adminId',
  'userId',
  'durationMs',
  'route',
  'routeType',
  'method',
  'itemCount',
  'authenticated',
  'stage',
] as const

function logFields(value: unknown) {
  const data: Record<string, string | number | boolean> = {}
  if (!value || typeof value !== 'object') return data
  const obj = value as Record<string, unknown>
  for (const key of fields) {
    const field = obj[key]
    if (typeof field === 'number' || typeof field === 'boolean') data[key] = field
    if (typeof field === 'string' && /^[a-zA-Z0-9_./()[\]-]{1,160}$/.test(field)) data[key] = field
  }

  const err = value instanceof Error ? value : obj.err
  if (err && typeof err === 'object') {
    const { name, status, code } = err as Record<string, unknown>
    data['error.type'] = typeof name === 'string' && /^[\w.]{1,64}$/.test(name) ? name : 'Error'
    if (err instanceof Error && typeof err.stack === 'string') {
      // Retain only the source location, never the stack header or frame arguments.
      const location = err.stack.match(
        /\n\s+at [^\n]*?\/(src\/[\w./()[\]-]+\.[jt]sx?:\d+:\d+)\)?(?:\n|$)/,
      )
      if (location) data['error.source'] = location[1]
    }
    if (typeof status === 'number') data['http.response.status_code'] = status
    if (typeof code === 'string' && /^[A-Z0-9_]{2,32}$/.test(code)) data['error.code'] = code
  }
  return data
}

function emitToOtel(attributes: ReturnType<typeof logFields>, level: number) {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim()) return
  const severity = PINO_LEVEL_TO_OTEL[level]
  if (!severity) return

  logs.getLogger('payload').emit({
    body: String(
      attributes.event ??
        attributes['error.type'] ??
        `payload.${severity.severityText.toLowerCase()}`,
    ),
    ...severity,
    attributes,
    context: context.active(),
  })
}

export function createPayloadLogger() {
  const options: pino.LoggerOptions = {
    name: 'payload',
    level: process.env.PAYLOAD_LOG_LEVEL || 'info',
    mixin() {
      const spanContext = trace.getActiveSpan()?.spanContext()
      if (!spanContext) return {}
      return {
        trace_id: spanContext.traceId,
        span_id: spanContext.spanId,
      }
    },
    hooks: {
      logMethod(inputArgs, method, level) {
        const first = inputArgs[0]
        const attributes = logFields(first)
        try {
          emitToOtel(attributes, level)
        } catch {
          // Export failures must not interrupt requests or suppress local diagnostics.
        }
        if (typeof first === 'string' && process.env.NODE_ENV === 'development' && level < 40) {
          return method.call(this, first)
        }
        const message = String(attributes.event ?? attributes['error.type'] ?? 'payload.log')
        return method.call(this, attributes, message)
      },
    },
  }

  if (process.env.NODE_ENV === 'production') {
    return { options }
  }

  const destination = pinoPretty({
    colorize: true,
    ignore: 'pid,hostname',
    translateTime: 'SYS:HH:MM:ss',
  })

  return { options, destination }
}
