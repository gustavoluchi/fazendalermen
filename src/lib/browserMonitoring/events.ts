const routes = [
  'home',
  'catalog',
  'product_detail',
  'checkout',
  'orders',
  'order_detail',
  'account',
  'auth',
  'storefront_other',
  'admin',
] as const

export const errorTypes = [
  'Error',
  'TypeError',
  'ReferenceError',
  'SyntaxError',
  'RangeError',
  'URIError',
  'EvalError',
  'AggregateError',
  'Other',
] as const

type Route = (typeof routes)[number]
type ErrorType = (typeof errorTypes)[number]

export type BrowserEvent = { route: Route } & (
  | {
      kind: 'error'
      source: 'exception' | 'rejection' | 'boundary'
      errorType: ErrorType
      chunk?: string
      line?: number
      column?: number
    }
  | { kind: 'vital'; metric: 'LCP' | 'INP' | 'CLS'; value: number }
)

export const chunkPattern = /^\/_next\/static\/chunks\/(?:[a-z0-9_-]{13}|[\w-]*[a-f0-9]{8,})\.js$/

export function browserRoute(pathname: string): Route {
  if (pathname === '/admin' || pathname.startsWith('/admin/')) return 'admin'
  if (pathname === '/') return 'home'
  if (pathname === '/loja') return 'catalog'
  if (pathname.startsWith('/produtos/')) return 'product_detail'
  if (pathname === '/finalizar-compra' || pathname.startsWith('/finalizar-compra/'))
    return 'checkout'
  if (pathname === '/pedidos' || pathname === '/buscar-pedido') return 'orders'
  if (pathname.startsWith('/pedidos/')) return 'order_detail'
  if (pathname === '/minha-conta' || pathname.startsWith('/minha-conta/')) return 'account'
  if (
    [
      '/entrar',
      '/criar-conta',
      '/esqueci-minha-senha',
      '/redefinir-senha',
      '/confirmar-email',
    ].includes(pathname)
  )
    return 'auth'
  return 'storefront_other'
}

function isOneOf<const Options extends readonly string[]>(
  options: Options,
  value: unknown,
): value is Options[number] {
  return typeof value === 'string' && options.includes(value)
}

function sourcePosition(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 10_000_000
}

export function parseBrowserEvent(input: unknown): BrowserEvent | undefined {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) return
  const data = input as Record<string, unknown>
  const { kind, route, metric, value, source, errorType, chunk, line, column } = data
  if (!isOneOf(routes, route)) return
  const keys = Object.keys(data)
  if (kind === 'vital' && keys.length === 4 && isOneOf(['LCP', 'INP', 'CLS'], metric)) {
    if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return
    if (value > (metric === 'CLS' ? 100 : 300_000)) return
    return { kind, route, metric, value }
  }
  if (kind !== 'error' || !isOneOf(['exception', 'rejection', 'boundary'], source)) return
  if (!isOneOf(errorTypes, errorType)) return
  if (
    keys.some(
      (key) => !['kind', 'route', 'source', 'errorType', 'chunk', 'line', 'column'].includes(key),
    )
  )
    return
  if (chunk === undefined && line === undefined && column === undefined) {
    return { kind, route, source, errorType }
  }
  if (
    typeof chunk === 'string' &&
    chunk.length <= 120 &&
    chunkPattern.test(chunk) &&
    sourcePosition(line) &&
    sourcePosition(column)
  ) {
    return { kind, route, source, errorType, chunk, line, column }
  }
}
