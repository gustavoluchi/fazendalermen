import { context, logs, SeverityNumber, trace } from '@opentelemetry/api'
import pino from 'pino'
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

type OperationalErrorLike = Error & {
  isOperational?: boolean
  status?: number
}

function isOperationalClientError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false
  const e = err as OperationalErrorLike
  return e.isOperational === true && typeof e.status === 'number' && e.status >= 400 && e.status < 500
}

function emitToOtel(args: unknown[], level: number) {
  if (!process.env.OTEL_EXPORTER_OTLP_ENDPOINT) return

  const otelLogger = logs.getLogger('payload')
  const severity = PINO_LEVEL_TO_OTEL[level] ?? {
    severityNumber: SeverityNumber.INFO,
    severityText: 'INFO',
  }

  let body = ''
  const attributes: Record<string, string | number | boolean> = {}

  const [first, second] = args

  if (typeof first === 'string') {
    body = first
  } else if (first && typeof first === 'object') {
    const obj = first as Record<string, unknown>

    if (typeof second === 'string') {
      body = second
    } else if (typeof obj.msg === 'string') {
      body = obj.msg
    }

    if (obj.err && typeof obj.err === 'object') {
      const err = obj.err as OperationalErrorLike
      if (!body && typeof err.message === 'string') {
        body = err.message
      }
      if (typeof err.name === 'string') {
        attributes['error.type'] = err.name
      }
      if (typeof err.status === 'number') {
        attributes['http.response.status_code'] = err.status
      }
      if (!isOperationalClientError(err) && typeof err.stack === 'string') {
        attributes['exception.stacktrace'] = err.stack
      }
    }

    for (const [key, value] of Object.entries(obj)) {
      if (key === 'err' || key === 'msg') continue
      if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
        attributes[key] = value
      }
    }
  }

  otelLogger.emit({
    body: body || severity.severityText,
    severityNumber: severity.severityNumber,
    severityText: severity.severityText,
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
    serializers: {
      err(err: unknown) {
        if (isOperationalClientError(err)) {
          const e = err as OperationalErrorLike
          return {
            name: e.name,
            status: e.status,
            message: e.message,
          }
        }
        return pino.stdSerializers.err(err as Error)
      },
    },
    hooks: {
      logMethod(inputArgs, method, level) {
        emitToOtel(inputArgs, level)
        return method.apply(this, inputArgs)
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
