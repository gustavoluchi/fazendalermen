import type { Payload } from 'payload'

import { checkSharedRateLimit, createRateLimiter, resetSharedRateLimit } from '@/lib/rateLimit'

const fallbackLimiter = createRateLimiter()
let lastPayload: Payload | undefined

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback
  const parsed = Number.parseInt(raw, 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export function getMcpRateLimitConfig() {
  const windowMs = parsePositiveInt(process.env.MCP_RATE_LIMIT_WINDOW_MS, 60_000)
  const adminMax = parsePositiveInt(process.env.MCP_RATE_LIMIT_MAX, 60)
  const unauthMax = Math.min(30, adminMax)
  return { windowMs, adminMax, unauthMax }
}

export function checkMcpRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  return fallbackLimiter.check(`mcp:${key}`, maxRequests, windowMs)
}

export async function checkMcpRateLimitShared(
  payload: Payload | undefined | null,
  key: string,
  maxRequests: number,
  windowMs: number,
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  if (payload) lastPayload = payload
  return checkSharedRateLimit(payload, fallbackLimiter, `mcp:${key}`, maxRequests, windowMs)
}

export async function resetMcpRateLimit(payload?: Payload): Promise<void> {
  fallbackLimiter.reset()
  await resetSharedRateLimit(payload ?? lastPayload, 'mcp:')
}
