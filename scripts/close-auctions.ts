import 'dotenv/config'

import { writeFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'
import { getPayload } from 'payload'
import { createAuctionWorkerCycle } from '@/lib/auctions/worker'
import config from '../src/payload.config'

const HEARTBEAT_PATH = '/tmp/auction-worker-heartbeat'
const BASE_INTERVAL_MS = 15_000
const MAX_BACKOFF_MS = 15 * 60_000
const once = process.argv.includes('--once')

function writeHeartbeat() {
  writeFileSync(HEARTBEAT_PATH, String(Date.now()), 'utf8')
}

const payload = await getPayload({ config })
const worker = createAuctionWorkerCycle(payload, {
  baseIntervalMs: BASE_INTERVAL_MS,
  maxBackoffMs: MAX_BACKOFF_MS,
})

if (once) {
  const result = await worker.runCycle()
  console.log(
    `Leilões encerrados: ${result.settledCount}${
      result.settledIds.length ? ` (IDs: ${result.settledIds.join(', ')})` : ''
    }${result.failedIds.length ? ` | Falhas: ${result.failedIds.join(', ')}` : ''}${
      result.delayedCount ? ` | Atrasados: ${result.delayedCount} (${result.oldestDelaySeconds}s)` : ''
    } | Notificações: ${result.notifications.sent} enviadas, ${result.notifications.retried} agendadas, ${result.notifications.failed} falhas definitivas`,
  )
  await payload.destroy()
  process.exit(result.failedIds.length ? 1 : 0)
}

const shutdown = new AbortController()
process.once('SIGTERM', () => shutdown.abort())
process.once('SIGINT', () => shutdown.abort())

writeHeartbeat()
while (!shutdown.signal.aborted) {
  try {
    await worker.runCycle()
    writeHeartbeat()
  } catch (error) {
    payload.logger.error({ event: 'auction.worker_failed', err: error })
  }
  await setTimeout(BASE_INTERVAL_MS, undefined, { signal: shutdown.signal }).catch((error) => {
    if (error.name !== 'AbortError') throw error
  })
}

await payload.destroy()
