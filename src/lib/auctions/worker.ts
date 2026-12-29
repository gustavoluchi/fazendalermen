import type { Payload } from 'payload'

import { type SettleDueAuctionsResult, settleDueAuctions } from './service'

export type AuctionWorkerCycleOptions = {
  baseIntervalMs?: number
  maxBackoffMs?: number
  batchSize?: number
  delayedThresholdMs?: number
  repeatedFailureThreshold?: number
  alertWebhookUrl?: string
  alertCooldownMs?: number
  fetchFn?: typeof fetch
  nowFn?: () => number
}

export const DEFAULT_BASE_INTERVAL_MS = 15_000
export const DEFAULT_IDLE_MAX_INTERVAL_MS = 60_000
const DEFAULT_MAX_BACKOFF_MS = 15 * 60_000
const DEFAULT_REPEATED_FAILURE_THRESHOLD = 3
const DEFAULT_ALERT_COOLDOWN_MS = 15 * 60_000

export function isWorkerCycleIdle(result: SettleDueAuctionsResult): boolean {
  return (
    result.settledCount === 0 &&
    result.failedIds.length === 0 &&
    result.delayedCount === 0 &&
    result.notifications.claimed === 0 &&
    result.notifications.retried === 0
  )
}

export function computeNextPollIntervalMs(
  currentIntervalMs: number,
  result: SettleDueAuctionsResult,
  options?: { baseIntervalMs?: number; idleMaxIntervalMs?: number },
): number {
  const baseIntervalMs = options?.baseIntervalMs ?? DEFAULT_BASE_INTERVAL_MS
  const idleMaxIntervalMs = options?.idleMaxIntervalMs ?? DEFAULT_IDLE_MAX_INTERVAL_MS
  if (!isWorkerCycleIdle(result)) {
    return baseIntervalMs
  }
  return Math.min(Math.max(currentIntervalMs, baseIntervalMs) * 2, idleMaxIntervalMs)
}

export function createAuctionWorkerCycle(payload: Payload, options?: AuctionWorkerCycleOptions) {
  const baseIntervalMs = options?.baseIntervalMs ?? DEFAULT_BASE_INTERVAL_MS
  const maxBackoffMs = options?.maxBackoffMs ?? DEFAULT_MAX_BACKOFF_MS
  const repeatedFailureThreshold =
    options?.repeatedFailureThreshold ?? DEFAULT_REPEATED_FAILURE_THRESHOLD
  const alertCooldownMs = options?.alertCooldownMs ?? DEFAULT_ALERT_COOLDOWN_MS
  const fetchFn = options?.fetchFn ?? globalThis.fetch
  const nowFn = options?.nowFn ?? Date.now
  const webhookUrl = options?.alertWebhookUrl ?? process.env.AUCTION_ALERT_WEBHOOK_URL?.trim() ?? ''

  const backoff = new Map<number, { attempts: number; nextRetryAt: number }>()
  const lastAlertSentAt = new Map<string, number>()

  async function maybeSendAlert(alertType: string, body: Record<string, unknown>): Promise<void> {
    if (!webhookUrl || typeof fetchFn !== 'function') return
    const now = nowFn()
    const previous = lastAlertSentAt.get(alertType) ?? 0
    if (now - previous < alertCooldownMs) return
    lastAlertSentAt.set(alertType, now)

    try {
      await fetchFn(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    } catch (error) {
      payload.logger?.warn?.({
        event: 'auction.alert_webhook_failed',
        alertType,
        err: error,
      })
    }
  }

  async function pruneResolvedBackoff(): Promise<void> {
    if (backoff.size === 0) return
    const ids = [...backoff.keys()]
    try {
      const stillScheduled = await payload.find({
        collection: 'auctions',
        depth: 0,
        limit: ids.length,
        select: { status: true },
        where: {
          id: { in: ids },
          status: { equals: 'scheduled' },
        },
      })
      const activeIds = new Set(stillScheduled.docs.map((doc) => doc.id))
      for (const id of ids) {
        if (!activeIds.has(id)) backoff.delete(id)
      }
    } catch {
      // Keep existing backoff entries if pruning query fails transiently
    }
  }

  async function runCycle(): Promise<SettleDueAuctionsResult> {
    await pruneResolvedBackoff()
    const now = nowFn()
    const skipIds = new Set<number>()
    for (const [id, entry] of backoff) {
      if (entry.nextRetryAt > now) skipIds.add(id)
    }

    const result = await settleDueAuctions(payload, {
      skipIds,
      batchSize: options?.batchSize,
      delayedThresholdMs: options?.delayedThresholdMs,
    })

    for (const id of result.settledIds) {
      backoff.delete(id)
    }

    const repeatedFailures: Array<{ auctionId: number; attempts: number }> = []
    for (const id of result.failedIds) {
      const previous = backoff.get(id)?.attempts ?? 0
      const attempts = previous + 1
      const delay = Math.min(baseIntervalMs * 2 ** (attempts - 1), maxBackoffMs)
      backoff.set(id, { attempts, nextRetryAt: nowFn() + delay })

      payload.logger?.warn?.(
        {
          event: 'auction.settlement_retry_backoff',
          auctionId: id,
          attempts,
          retryInSeconds: Math.round(delay / 1000),
        },
        'Auction settlement failed; scheduled retry backoff',
      )

      if (attempts >= repeatedFailureThreshold) {
        repeatedFailures.push({ auctionId: id, attempts })
        payload.logger?.error?.(
          {
            event: 'auction.settlement_repeated_failure',
            auctionId: id,
            attempts,
            retryInSeconds: Math.round(delay / 1000),
          },
          'Auction settlement failed repeatedly and needs operator attention',
        )
      }
    }

    if (repeatedFailures.length > 0) {
      await maybeSendAlert('repeated_failure', {
        event: 'auction.settlement_repeated_failure',
        text: `Fazenda Lermen: falha repetida ao encerrar leilão(ões): ${repeatedFailures
          .map((item) => `#${item.auctionId} (${item.attempts} tentativas)`)
          .join(', ')}.`,
        repeatedFailures,
      })
    }

    if (result.delayedCount > 0) {
      await maybeSendAlert('settlement_delayed', {
        event: 'auction.settlement_delayed',
        text: `Fazenda Lermen: ${result.delayedCount} leilão(ões) com encerramento atrasado (mais antigo: ${result.oldestDelaySeconds}s).`,
        delayedCount: result.delayedCount,
        oldestDelaySeconds: result.oldestDelaySeconds,
      })
    }

    if (result.notifications.failed > 0) {
      await maybeSendAlert('notification_failed', {
        event: 'auction.notification_failed_permanently',
        text: `Fazenda Lermen: ${result.notifications.failed} notificação(ões) de leilão atingiram falha definitiva e exigem revisão no painel.`,
        failedNotifications: result.notifications.failed,
      })
    }

    return result
  }

  return {
    runCycle,
    getBackoffSnapshot: () => new Map(backoff),
  }
}
