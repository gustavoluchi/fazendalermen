import { importPKCS8, SignJWT } from 'jose'

export type GA4DataApiConfig = {
  propertyId: string
  clientEmail: string
  privateKey: string
}

export type StorefrontAnalyticsSummary = {
  configured: true
  periodDays: number
  overview: {
    sessions: number
    totalUsers: number
    screenPageViews: number
    engagedSessions: number
    engagementRate: number
  }
  funnelEvents: Record<string, { count: number; value: number }>
  topPages: Array<{ path: string; title: string; views: number }>
  trafficSources: Array<{ channel: string; sessions: number; users: number }>
}

export type GA4DataApiDeps = {
  fetchFn?: typeof fetch
  now?: () => number
  config?: GA4DataApiConfig | null
}

export const TRACKED_FUNNEL_EVENTS = [
  'view_item_list',
  'select_item',
  'view_item',
  'add_to_cart',
  'begin_checkout',
  'generate_lead',
  'contact_click',
  'search',
  'filter_catalog',
  'auction_approval_requested',
  'place_bid',
  'auction_won',
  'purchase',
] as const

const TOKEN_SCOPE = 'https://www.googleapis.com/auth/analytics.readonly'
const TOKEN_AUDIENCE = 'https://oauth2.googleapis.com/token'
const REPORT_CACHE_TTL_MS = 5 * 60_000
const TOKEN_REFRESH_BUFFER_MS = 5 * 60_000

let cachedToken: { token: string; expiresAtMs: number; clientEmail: string } | null = null
const reportCache = new Map<string, { summary: StorefrontAnalyticsSummary; expiresAtMs: number }>()

export function resetGA4DataApiCache(): void {
  cachedToken = null
  reportCache.clear()
}

function parseServiceAccountJson(raw: string): { clientEmail: string; privateKey: string } | null {
  const candidates = [raw.trim()]
  if (!raw.trim().startsWith('{')) {
    try {
      candidates.push(Buffer.from(raw.trim(), 'base64').toString('utf8'))
    } catch {
      // Ignore base64 decode errors
    }
  }

  for (const candidate of candidates) {
    try {
      const parsed = JSON.parse(candidate) as Record<string, unknown>
      const clientEmail = typeof parsed.client_email === 'string' ? parsed.client_email.trim() : ''
      const privateKey =
        typeof parsed.private_key === 'string'
          ? parsed.private_key.replace(/\\n/g, '\n').trim()
          : ''
      if (clientEmail && privateKey) {
        return { clientEmail, privateKey }
      }
    } catch {
      // Try next candidate
    }
  }

  return null
}

export function getGA4DataApiConfig(
  env: Record<string, string | undefined> = process.env,
): GA4DataApiConfig | null {
  const propertyId = env.GA4_PROPERTY_ID?.trim()
  if (!propertyId || !/^\d+$/.test(propertyId)) return null

  const jsonRaw = env.GA4_SERVICE_ACCOUNT_JSON?.trim()
  if (jsonRaw) {
    const parsed = parseServiceAccountJson(jsonRaw)
    if (parsed) {
      return { propertyId, ...parsed }
    }
  }

  const clientEmail = env.GA4_CLIENT_EMAIL?.trim()
  const privateKey = env.GA4_PRIVATE_KEY?.replace(/\\n/g, '\n').trim()
  if (clientEmail && privateKey) {
    return { propertyId, clientEmail, privateKey }
  }

  return null
}

export function isGA4DataApiConfigured(): boolean {
  return getGA4DataApiConfig() !== null
}

async function getAccessToken(
  config: GA4DataApiConfig,
  fetchFn: typeof fetch,
  nowMs: number,
  useCache: boolean,
): Promise<string> {
  if (
    useCache &&
    cachedToken &&
    cachedToken.clientEmail === config.clientEmail &&
    cachedToken.expiresAtMs - TOKEN_REFRESH_BUFFER_MS > nowMs
  ) {
    return cachedToken.token
  }

  const key = await importPKCS8(config.privateKey, 'RS256')
  const iat = Math.floor(nowMs / 1000)
  const assertion = await new SignJWT({ scope: TOKEN_SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(config.clientEmail)
    .setAudience(TOKEN_AUDIENCE)
    .setIssuedAt(iat)
    .setExpirationTime(iat + 3600)
    .sign(key)

  const body = new URLSearchParams({
    grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
    assertion,
  })

  const response = await fetchFn(TOKEN_AUDIENCE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
    signal: AbortSignal.timeout(8000),
  })

  if (!response.ok) {
    throw new Error(`GA4 OAuth token exchange failed with status ${response.status}`)
  }

  const data = (await response.json()) as { access_token?: string; expires_in?: number }
  if (!data.access_token) {
    throw new Error('GA4 OAuth token response did not include access_token')
  }

  const expiresInMs = (typeof data.expires_in === 'number' ? data.expires_in : 3600) * 1000
  if (useCache) {
    cachedToken = {
      token: data.access_token,
      expiresAtMs: nowMs + expiresInMs,
      clientEmail: config.clientEmail,
    }
  }
  return data.access_token
}

type RunReportRow = {
  dimensionValues?: Array<{ value?: string }>
  metricValues?: Array<{ value?: string }>
}

type RunReportResponse = {
  rows?: RunReportRow[]
}

function toNumber(raw: string | undefined): number {
  const num = Number(raw)
  return Number.isFinite(num) ? num : 0
}

async function runReport(
  propertyId: string,
  accessToken: string,
  body: Record<string, unknown>,
  fetchFn: typeof fetch,
): Promise<RunReportResponse> {
  const response = await fetchFn(
    `https://analyticsdata.googleapis.com/v1beta/properties/${propertyId}:runReport`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    },
  )

  if (!response.ok) {
    throw new Error(`GA4 Data API runReport failed with status ${response.status}`)
  }

  return (await response.json()) as RunReportResponse
}

export async function getStorefrontAnalyticsSummary(
  options?: { days?: number; topLimit?: number; bypassCache?: boolean },
  deps?: GA4DataApiDeps,
): Promise<StorefrontAnalyticsSummary> {
  const config = deps?.config !== undefined ? deps.config : getGA4DataApiConfig()
  if (!config) {
    throw new Error('GA4 Data API v1 is not configured.')
  }

  const periodDays = Math.min(90, Math.max(1, Math.floor(options?.days ?? 30)))
  const topLimit = Math.min(25, Math.max(1, Math.floor(options?.topLimit ?? 10)))
  const nowMs = (deps?.now ?? Date.now)()
  const useCache = !deps?.fetchFn && !deps?.config && !options?.bypassCache
  const cacheKey = `${config.propertyId}:${periodDays}:${topLimit}`

  if (useCache) {
    const cached = reportCache.get(cacheKey)
    if (cached && cached.expiresAtMs > nowMs) {
      return cached.summary
    }
  }

  const fetchFn = deps?.fetchFn ?? fetch
  const accessToken = await getAccessToken(config, fetchFn, nowMs, useCache)
  const dateRanges = [{ startDate: `${periodDays}daysAgo`, endDate: 'today' }]

  const [overviewRes, eventsRes, pagesRes, sourcesRes] = await Promise.all([
    runReport(
      config.propertyId,
      accessToken,
      {
        dateRanges,
        metrics: [
          { name: 'sessions' },
          { name: 'totalUsers' },
          { name: 'screenPageViews' },
          { name: 'engagedSessions' },
          { name: 'engagementRate' },
        ],
      },
      fetchFn,
    ),
    runReport(
      config.propertyId,
      accessToken,
      {
        dateRanges,
        dimensions: [{ name: 'eventName' }],
        metrics: [{ name: 'eventCount' }, { name: 'eventValue' }],
        dimensionFilter: {
          filter: {
            fieldName: 'eventName',
            inListFilter: { values: [...TRACKED_FUNNEL_EVENTS] },
          },
        },
        orderBys: [{ metric: { metricName: 'eventCount' }, desc: true }],
      },
      fetchFn,
    ),
    runReport(
      config.propertyId,
      accessToken,
      {
        dateRanges,
        dimensions: [{ name: 'pagePath' }, { name: 'pageTitle' }],
        metrics: [{ name: 'screenPageViews' }],
        orderBys: [{ metric: { metricName: 'screenPageViews' }, desc: true }],
        limit: topLimit,
      },
      fetchFn,
    ),
    runReport(
      config.propertyId,
      accessToken,
      {
        dateRanges,
        dimensions: [{ name: 'sessionDefaultChannelGroup' }],
        metrics: [{ name: 'sessions' }, { name: 'totalUsers' }],
        orderBys: [{ metric: { metricName: 'sessions' }, desc: true }],
        limit: topLimit,
      },
      fetchFn,
    ),
  ])

  const overviewMetrics = overviewRes.rows?.[0]?.metricValues ?? []
  const funnelEvents: Record<string, { count: number; value: number }> = {}
  for (const row of eventsRes.rows ?? []) {
    const name = row.dimensionValues?.[0]?.value
    if (!name) continue
    funnelEvents[name] = {
      count: toNumber(row.metricValues?.[0]?.value),
      value: toNumber(row.metricValues?.[1]?.value),
    }
  }

  const topPages = (pagesRes.rows ?? []).map((row) => ({
    path: row.dimensionValues?.[0]?.value ?? '',
    title: row.dimensionValues?.[1]?.value ?? '',
    views: toNumber(row.metricValues?.[0]?.value),
  }))

  const trafficSources = (sourcesRes.rows ?? []).map((row) => ({
    channel: row.dimensionValues?.[0]?.value ?? 'Unassigned',
    sessions: toNumber(row.metricValues?.[0]?.value),
    users: toNumber(row.metricValues?.[1]?.value),
  }))

  const summary: StorefrontAnalyticsSummary = {
    configured: true,
    periodDays,
    overview: {
      sessions: toNumber(overviewMetrics[0]?.value),
      totalUsers: toNumber(overviewMetrics[1]?.value),
      screenPageViews: toNumber(overviewMetrics[2]?.value),
      engagedSessions: toNumber(overviewMetrics[3]?.value),
      engagementRate: toNumber(overviewMetrics[4]?.value),
    },
    funnelEvents,
    topPages,
    trafficSources,
  }

  if (useCache) {
    reportCache.set(cacheKey, { summary, expiresAtMs: nowMs + REPORT_CACHE_TTL_MS })
  }

  return summary
}
