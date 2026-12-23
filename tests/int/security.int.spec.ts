import { describe, expect, it, vi } from 'vitest'

import { POST as seedPost } from '@/app/(app)/next/seed/route'
import { ALLOWED_MEDIA_MIME_TYPES } from '@/collections/Media'
import { createRateLimiter, getClientIpFromHeaders } from '@/lib/rateLimit'
import { isDestructiveSeedAllowed, isFirstUserAdminAllowed } from '@/lib/security'

describe('Security hardening', () => {
  it('disables destructive seed and automatic first-user-admin in production by default', () => {
    expect(isDestructiveSeedAllowed({ NODE_ENV: 'production' })).toBe(false)
    expect(isDestructiveSeedAllowed({ NODE_ENV: 'production', ALLOW_DESTRUCTIVE_SEED: 'true' })).toBe(true)
    expect(isDestructiveSeedAllowed({ NODE_ENV: 'development' })).toBe(true)

    expect(isFirstUserAdminAllowed({ NODE_ENV: 'production' })).toBe(false)
    expect(isFirstUserAdminAllowed({ NODE_ENV: 'production', ALLOW_FIRST_USER_ADMIN: 'true' })).toBe(true)
    expect(isFirstUserAdminAllowed({ NODE_ENV: 'development' })).toBe(true)
  })

  it('returns 403 on POST /next/seed in production', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    vi.stubEnv('ALLOW_DESTRUCTIVE_SEED', '')
    try {
      const response = await seedPost()
      expect(response.status).toBe(403)
      expect(await response.text()).toContain('disabled in production')
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('enforces bounded rate limit windows and resets cleanly', () => {
    vi.useFakeTimers()
    try {
      const limiter = createRateLimiter()
      const first = limiter.check('ip:1', 2, 10_000)
      const second = limiter.check('ip:1', 2, 10_000)
      const third = limiter.check('ip:1', 2, 10_000)

      expect(first.allowed).toBe(true)
      expect(second.allowed).toBe(true)
      expect(third.allowed).toBe(false)
      expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1)

      vi.advanceTimersByTime(10_001)
      const afterWindow = limiter.check('ip:1', 2, 10_000)
      expect(afterWindow.allowed).toBe(true)

      limiter.reset()
      expect(limiter.check('ip:1', 2, 10_000).remaining).toBe(1)
    } finally {
      vi.useRealTimers()
    }
  })

  it('restricts Media uploads to safe image, video, and PDF MIME types', () => {
    expect(ALLOWED_MEDIA_MIME_TYPES).toContain('image/jpeg')
    expect(ALLOWED_MEDIA_MIME_TYPES).toContain('image/webp')
    expect(ALLOWED_MEDIA_MIME_TYPES).toContain('video/mp4')
    expect(ALLOWED_MEDIA_MIME_TYPES).toContain('application/pdf')
    expect(ALLOWED_MEDIA_MIME_TYPES).not.toContain('text/html')
    expect(ALLOWED_MEDIA_MIME_TYPES).not.toContain('image/svg+xml')
  })

  it('extracts client IPs safely from the right of X-Forwarded-For and supports explicit proxy headers', () => {
    const spoofed = new Headers({
      'x-forwarded-for': '198.51.100.1, 203.0.113.5',
      'x-real-ip': '203.0.113.5',
    })
    expect(getClientIpFromHeaders(spoofed, { RATE_LIMIT_TRUSTED_PROXY_HOPS: '1' })).toBe(
      '203.0.113.5',
    )

    const behindCdn = new Headers({
      'x-forwarded-for': '198.51.100.1, 203.0.113.5, 172.68.1.10',
      'cf-connecting-ip': '203.0.113.5',
    })
    expect(getClientIpFromHeaders(behindCdn, { RATE_LIMIT_TRUSTED_PROXY_HOPS: '2' })).toBe(
      '203.0.113.5',
    )
    expect(
      getClientIpFromHeaders(behindCdn, { RATE_LIMIT_IP_HEADER: 'cf-connecting-ip' }),
    ).toBe('203.0.113.5')

    expect(
      getClientIpFromHeaders(spoofed, { RATE_LIMIT_TRUSTED_PROXY_HOPS: '0' }),
    ).toBe('203.0.113.5')
  })
})
