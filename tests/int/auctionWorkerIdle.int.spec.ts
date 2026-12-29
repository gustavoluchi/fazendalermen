import { describe, expect, it } from 'vitest'

import type { SettleDueAuctionsResult } from '@/lib/auctions/service'
import {
  computeNextPollIntervalMs,
  DEFAULT_BASE_INTERVAL_MS,
  DEFAULT_IDLE_MAX_INTERVAL_MS,
  isWorkerCycleIdle,
} from '@/lib/auctions/worker'

function makeResult(overrides?: Partial<SettleDueAuctionsResult>): SettleDueAuctionsResult {
  return {
    settledCount: 0,
    settledIds: [],
    failedIds: [],
    delayedCount: 0,
    oldestDelaySeconds: 0,
    notifications: { claimed: 0, sent: 0, retried: 0, failed: 0 },
    ...overrides,
  }
}

describe('auction worker idle polling', () => {
  it('detects idle vs active cycles', () => {
    expect(isWorkerCycleIdle(makeResult())).toBe(true)
    expect(isWorkerCycleIdle(makeResult({ settledCount: 1, settledIds: [1] }))).toBe(false)
    expect(isWorkerCycleIdle(makeResult({ failedIds: [2] }))).toBe(false)
    expect(isWorkerCycleIdle(makeResult({ delayedCount: 1 }))).toBe(false)
    expect(
      isWorkerCycleIdle(
        makeResult({ notifications: { claimed: 1, sent: 1, retried: 0, failed: 0 } }),
      ),
    ).toBe(false)
    expect(
      isWorkerCycleIdle(
        makeResult({ notifications: { claimed: 0, sent: 0, retried: 1, failed: 0 } }),
      ),
    ).toBe(false)
  })

  it('backs off from 15s to 30s to 60s when idle and resets immediately on activity', () => {
    const idle = makeResult()
    const step1 = computeNextPollIntervalMs(DEFAULT_BASE_INTERVAL_MS, idle)
    const step2 = computeNextPollIntervalMs(step1, idle)
    const step3 = computeNextPollIntervalMs(step2, idle)

    expect(step1).toBe(30_000)
    expect(step2).toBe(DEFAULT_IDLE_MAX_INTERVAL_MS)
    expect(step3).toBe(DEFAULT_IDLE_MAX_INTERVAL_MS)

    const active = makeResult({ settledCount: 1, settledIds: [42] })
    expect(computeNextPollIntervalMs(step3, active)).toBe(DEFAULT_BASE_INTERVAL_MS)
  })
})
