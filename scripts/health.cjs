const { readFileSync } = require('node:fs')

// An unmounted media directory would lose new uploads on the next rollout.
const mounts = readFileSync('/proc/self/mountinfo', 'utf8').split('\n')
if (!mounts.some((line) => line.split(' ')[4] === '/app/public/media')) process.exit(1)

// Exercise server rendering and the published homepage before accepting traffic.
fetch('http://127.0.0.1:3000/', { signal: AbortSignal.timeout(4000), redirect: 'error' })
  .then(async (response) => {
    if (!response.ok || !(await response.text()).includes('<main')) process.exitCode = 1
  })
  .catch(() => {
    process.exitCode = 1
  })
