import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http'
import { OTLPMetricExporter } from '@opentelemetry/exporter-metrics-otlp-http'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { HttpInstrumentation } from '@opentelemetry/instrumentation-http'
import { PgInstrumentation } from '@opentelemetry/instrumentation-pg'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { BatchLogRecordProcessor } from '@opentelemetry/sdk-logs'
import { PeriodicExportingMetricReader } from '@opentelemetry/sdk-metrics'
import { NodeSDK } from '@opentelemetry/sdk-node'
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions'
import pino from 'pino'
import { createPayloadLogger } from './utilities/logger'

const globalForOtel = globalThis as typeof globalThis & {
  __fazendalermenOtelSdk?: NodeSDK
}

export function registerOpenTelemetry() {
  const rawEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT?.trim()
  if (!rawEndpoint) {
    return
  }

  if (globalForOtel.__fazendalermenOtelSdk) {
    return
  }

  const endpoint = rawEndpoint.replace(/\/+$/, '')
  const serviceName = process.env.OTEL_SERVICE_NAME?.trim() || 'fazendalermen'

  const sdk = new NodeSDK({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: serviceName,
      [ATTR_SERVICE_VERSION]: '1.0.0',
      'deployment.environment.name': process.env.NODE_ENV || 'development',
    }),
    traceExporter: new OTLPTraceExporter({
      url: `${endpoint}/v1/traces`,
    }),
    metricReaders: [
      new PeriodicExportingMetricReader({
        exporter: new OTLPMetricExporter({
          url: `${endpoint}/v1/metrics`,
        }),
        exportIntervalMillis: 15_000,
      }),
    ],
    logRecordProcessors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: `${endpoint}/v1/logs`,
        }),
      }),
    ],
    instrumentations: [
      new HttpInstrumentation({
        ignoreIncomingRequestHook: (req) => {
          const url = req.url || ''
          return (
            url.startsWith('/_next/static') ||
            url === '/favicon.ico' ||
            url === '/api/health' ||
            url.startsWith('/api/health?')
          )
        },
      }),
      new PgInstrumentation(),
    ],
  })

  globalForOtel.__fazendalermenOtelSdk = sdk
  sdk.start()

  const shutdown = () => {
    void sdk.shutdown().catch(() => {
      // Ignore shutdown errors on exit
    })
  }

  process.once('SIGTERM', shutdown)
  process.once('SIGINT', shutdown)
}

// Avoid initializing Payload while reporting an error during application startup.
let requestLogger: pino.Logger | undefined

export function logRequestError(err: unknown, method: string, route: string, routeType: string) {
  if (process.env.DISABLE_LOGGING === 'true') return
  if (!requestLogger) {
    const { options, destination } = createPayloadLogger()
    requestLogger = destination ? pino(options, destination) : pino(options)
  }
  requestLogger.error({ event: 'next.request_failed', err, method, route, routeType })
}
