import type { Payload } from 'payload'

import { getPayloadPgPool } from '@/lib/auctions/notify'

type RateLimitBucket = {
  count: number
  resetAt: number
}

export type RateLimitResult = {
  allowed: boolean
  remaining: number
  retryAfterSeconds: number
}

export type RateLimiter = {
  check: (key: string, maxRequests: number, windowMs: number) => RateLimitResult
  reset: () => void
}

type PgPoolLike = {
  query: (text: string, values?: unknown[]) => Promise<unknown>
}

const PRUNE_INTERVAL_MS = 5 * 60_000
const initializedPools = new WeakMap<object, Promise<void>>()
let lastPruneAt = 0

export function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

function parseNonNegativeInt(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback
}

/**
 * Extracts the client IP safely behind a reverse proxy.
 * - If RATE_LIMIT_IP_HEADER is set (e.g. "cf-connecting-ip"), uses that header first.
 * - For X-Forwarded-For, selects from the RIGHT using RATE_LIMIT_TRUSTED_PROXY_HOPS
 *   (default 1) so clients cannot spoof earlier leftmost entries.
 * - Set RATE_LIMIT_TRUSTED_PROXY_HOPS=0 to ignore X-Forwarded-For entirely.
 */
export function getClientIpFromHeaders(
  headers: Headers | undefined | null,
  env: Record<string, string | undefined> = process.env,
): string {
  if (!headers) return 'unknown'

  const explicitHeader = env.RATE_LIMIT_IP_HEADER?.trim().toLowerCase()
  if (explicitHeader) {
    const explicitValue = headers.get(explicitHeader)?.trim()
    if (explicitValue) return explicitValue
  }

  const trustedHops = parseNonNegativeInt(env.RATE_LIMIT_TRUSTED_PROXY_HOPS, 1)
  if (trustedHops > 0) {
    const forwarded = headers.get('x-forwarded-for')
    if (forwarded) {
      const entries = forwarded
        .split(',')
        .map((part) => part.trim())
        .filter(Boolean)
      if (entries.length > 0) {
        return entries[Math.max(0, entries.length - trustedHops)]
      }
    }
  }

  const realIp = headers.get('x-real-ip')?.trim()
  return realIp || 'unknown'
}

export function createRateLimiter({ maxBuckets = 1000 }: { maxBuckets?: number } = {}): RateLimiter {
  const buckets = new Map<string, RateLimitBucket>()

  function pruneExpiredBuckets(now: number): void {
    if (buckets.size < maxBuckets) return
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) {
        buckets.delete(key)
      }
    }
  }

  return {
    check(key: string, maxRequests: number, windowMs: number): RateLimitResult {
      const now = Date.now()
      pruneExpiredBuckets(now)

      const existing = buckets.get(key)
      if (!existing || existing.resetAt <= now) {
        buckets.set(key, { count: 1, resetAt: now + windowMs })
        return {
          allowed: true,
          remaining: Math.max(0, maxRequests - 1),
          retryAfterSeconds: Math.ceil(windowMs / 1000),
        }
      }

      if (existing.count >= maxRequests) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
        }
      }

      existing.count += 1
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - existing.count),
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      }
    },
    reset(): void {
      buckets.clear()
    },
  }
}

async function ensureRateLimitTable(pool: PgPoolLike): Promise<void> {
  const key = pool as object
  let pending = initializedPools.get(key)
  if (!pending) {
    pending = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS rate_limit_buckets (
          key varchar PRIMARY KEY NOT NULL,
          count integer NOT NULL,
          reset_at timestamp(3) with time zone NOT NULL
        )
      `)
      await pool.query(`
        CREATE INDEX IF NOT EXISTS rate_limit_buckets_reset_at_idx
        ON rate_limit_buckets USING btree (reset_at)
      `)
    })().catch((error) => {
      initializedPools.delete(key)
      throw error
    })
    initializedPools.set(key, pending)
  }
  await pending
}

function maybePruneExpiredRows(pool: PgPoolLike): void {
  const now = Date.now()
  if (now - lastPruneAt < PRUNE_INTERVAL_MS) return
  lastPruneAt = now
  void pool.query(`DELETE FROM rate_limit_buckets WHERE reset_at <= clock_timestamp()`).catch(
    () => undefined,
  )
}

export async function checkSharedRateLimit(
  payload: Payload | undefined | null,
  fallbackLimiter: RateLimiter,
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<RateLimitResult> {
  if (process.env.RATE_LIMIT_STORE === 'memory') {
    return fallbackLimiter.check(key, maxRequests, windowMs)
  }

  const pool = payload ? (getPayloadPgPool(payload) as PgPoolLike | undefined) : undefined
  if (!pool) {
    return fallbackLimiter.check(key, maxRequests, windowMs)
  }

  try {
    await ensureRateLimitTable(pool)
    maybePruneExpiredRows(pool)
    const windowSeconds = Math.max(1, windowMs / 1000)
    const result = (await pool.query(
      `
        INSERT INTO rate_limit_buckets (key, count, reset_at)
        VALUES ($1, 1, clock_timestamp() + make_interval(secs => $2))
        ON CONFLICT (key) DO UPDATE
        SET
          count = CASE
            WHEN rate_limit_buckets.reset_at <= clock_timestamp() THEN 1
            ELSE rate_limit_buckets.count + 1
          END,
          reset_at = CASE
            WHEN rate_limit_buckets.reset_at <= clock_timestamp() THEN clock_timestamp() + make_interval(secs => $2)
            ELSE rate_limit_buckets.reset_at
          END
        RETURNING
          count,
          GREATEST(1, CEIL(EXTRACT(EPOCH FROM (reset_at - clock_timestamp()))))::int AS retry_after_seconds
      `,
      [key, windowSeconds],
    )) as { rows?: Array<{ count: number | string; retry_after_seconds: number | string }> }

    const row = result.rows?.[0]
    if (!row) {
      return fallbackLimiter.check(key, maxRequests, windowMs)
    }
    const count = Number(row.count)
    const retryAfterSeconds = Math.max(1, Number(row.retry_after_seconds) || Math.ceil(windowMs / 1000))
    return {
      allowed: count <= maxRequests,
      remaining: Math.max(0, maxRequests - count),
      retryAfterSeconds,
    }
  } catch (error) {
    payload?.logger?.warn?.({
      event: 'rate_limit.store_fallback',
      key,
      err: error,
    })
    return fallbackLimiter.check(key, maxRequests, windowMs)
  }
}

export async function resetSharedRateLimit(
  payload: Payload | undefined | null,
  keyPrefix?: string,
): Promise<void> {
  const pool = payload ? (getPayloadPgPool(payload) as PgPoolLike | undefined) : undefined
  if (!pool) return
  try {
    await ensureRateLimitTable(pool)
    if (keyPrefix) {
      await pool.query(`DELETE FROM rate_limit_buckets WHERE key LIKE $1`, [`${keyPrefix}%`])
    } else {
      await pool.query(`DELETE FROM rate_limit_buckets`)
    }
  } catch {
    // Ignore cleanup errors when table or connection is unavailable
  }
}
