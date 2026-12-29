import { type BrowserEvent, browserRoute, chunkPattern, errorTypes } from './events'

const endpoint = '/api/browser-telemetry'
const fingerprints = new Set<string>()
let installed = false
let disabled = false

export function sendBrowserEvent(event: BrowserEvent) {
  if (disabled) return
  void fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(event),
    mode: 'same-origin',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
  })
    .then((response) => {
      if (response.status === 404) disabled = true
    })
    .catch(() => {
      // Monitoring must not affect the page or trigger another browser error.
    })
}

function reportError(
  error: unknown,
  source: Extract<BrowserEvent, { kind: 'error' }>['source'],
  location?: { filename: string; line: number; column: number },
) {
  if (disabled || fingerprints.size >= 12) return
  try {
    if (
      source === 'boundary' &&
      error &&
      typeof error === 'object' &&
      'digest' in error &&
      error.digest
    )
      return
    const name = error instanceof Error ? error.name : undefined
    const errorType = errorTypes.find((type) => type === name) ?? 'Other'
    const route = browserRoute(window.location.pathname)
    const event: BrowserEvent = { kind: 'error', route, source, errorType }
    if (location?.filename) {
      const asset = new URL(location.filename, window.location.origin)
      if (asset.origin === window.location.origin && chunkPattern.test(asset.pathname)) {
        Object.assign(event, {
          chunk: asset.pathname,
          line: location.line,
          column: location.column,
        })
      }
    }
    const fingerprint = JSON.stringify(event)
    if (fingerprints.has(fingerprint)) return
    fingerprints.add(fingerprint)
    sendBrowserEvent(event)
  } catch {
    // Error objects and filenames may be malformed.
  }
}

export function installBrowserErrorListeners() {
  if (installed) return
  installed = true
  window.addEventListener('error', (event) => {
    reportError(event.error, 'exception', {
      filename: event.filename,
      line: event.lineno,
      column: event.colno,
    })
  })
  window.addEventListener('unhandledrejection', (event) => reportError(event.reason, 'rejection'))
}

export function reportBrowserBoundary(error: unknown) {
  reportError(error, 'boundary')
}
