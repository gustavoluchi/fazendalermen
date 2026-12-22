import 'dotenv/config'

import { setTimeout } from 'node:timers/promises'
import { getPayload } from 'payload'
import { settleDueAuctions } from '@/lib/auctions/service'
import config from '../src/payload.config'

const payload = await getPayload({ config })
const shutdown = new AbortController()
process.once('SIGTERM', () => shutdown.abort())
process.once('SIGINT', () => shutdown.abort())

while (!shutdown.signal.aborted) {
  try {
    await settleDueAuctions(payload)
  } catch (error) {
    payload.logger.error({ event: 'auction.worker_failed', err: error })
  }
  await setTimeout(15_000, undefined, { signal: shutdown.signal }).catch((error) => {
    if (error.name !== 'AbortError') throw error
  })
}

await payload.destroy()
