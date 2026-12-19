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

export function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function getClientIpFromHeaders(headers: Headers | undefined | null): string {
  if (!headers) return 'unknown'
  const forwarded = headers.get('x-forwarded-for')
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim()
    if (first) return first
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
