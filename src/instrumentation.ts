import type { Instrumentation } from 'next'

export async function register() {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { registerOpenTelemetry } = await import('./instrumentation.node')
    registerOpenTelemetry()
  }
}

export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return
  const { logRequestError } = await import('./instrumentation.node')
  logRequestError(err, request.method, context.routePath, context.routeType)
}
