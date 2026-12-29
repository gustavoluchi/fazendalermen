const { readFileSync } = require('node:fs')

const HEARTBEAT_PATH = '/tmp/auction-worker-heartbeat'
const MAX_STALE_MS = 150_000

try {
  const raw = readFileSync(HEARTBEAT_PATH, 'utf8').trim()
  const timestamp = Number(raw)
  if (!Number.isFinite(timestamp) || Date.now() - timestamp > MAX_STALE_MS) {
    process.exit(1)
  }
} catch {
  process.exit(1)
}
