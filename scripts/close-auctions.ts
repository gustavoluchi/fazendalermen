import 'dotenv/config'

import { writeFileSync } from 'node:fs'
import { setTimeout } from 'node:timers/promises'
import { getPayload } from 'payload'
import { settleDueAuctions } from '@/lib/auctions/service'
import config from '../src/payload.config'

const HEARTBEAT_PATH = '/tmp/auction-worker-heartbeat'
const BASE_INTERVAL_MS = 15_000
const MAX_BACKOFF_MS = 15 * 60_000
const once = process.argv.includes('--once')

function writeHeartbeat() {
  writeFileSync(HEARTBEAT_PATH, String(Date.now()), 'utf8')
}

const payload = await getPayload({ config })
const backoff = new Map<number, { attempts: number; nextRetryAt: number }>()

async function runCycle() {
  const now = Date.now()
  const skipIds = new Set<number>()
  for (const [id, entry] of backoff) {
    if (entry.nextRetryAt > now) skipIds.add(id)
  }

  const result = await settleDueAuctions(payload, { skipIds })
  for (const id of result.settledIds) {
    backoff.delete(id)
  }
  for (const id of result.failedIds) {
    const previous = backoff.get(id)?.attempts ?? 0
    const attempts = previous + 1
    const delay = Math.min(BASE_INTERVAL_MS * 2 ** (attempts - 1), MAX_BACKOFF_MS)
    backoff.set(id, { attempts, nextRetryAt: Date.now() + delay })
  }
  return result
}

if (once) {
  const result = await runCycle()
  console.log(
    `Leilões encerrados: ${result.settledCount}${
      result.settledIds.length ? ` (IDs: ${result.settledIds.join(', ')})` : ''
    }${result.failedIds.length ? ` | Falhas: ${result.failedIds.join(', ')}` : ''}`,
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
    await runCycle()
    writeHeartbeat()
  } catch (error) {
    payload.logger.error({ event: 'auction.worker_failed', err: error })
  }
  await setTimeout(BASE_INTERVAL_MS, undefined, { signal: shutdown.signal }).catch((error) => {
    if (error.name !== 'AbortError') throw error
  })
}

await payload.destroy()
