import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import it from 'node:test'

it('Next.js plugin reports only invalid declarations, stylesheet links and scripts', (t) => {
  const dir = mkdtempSync('biome-fixtures-')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const source = join(dir, 'page.tsx')
  writeFileSync(
    source,
    `import Metadata from 'next/head'
import Loader from 'next/script'
const module = 42
const moduleName = 'ok'
const page = <>
  <link href="/local.css" rel="stylesheet" />
  <link rel='stylesheet' href='local.css'></link>
  <link rel="stylesheet" href="https://example.com/site.css" />
  <link rel="icon" href="/favicon.ico" />
  <link rel="stylesheet" href={url} />
  <Metadata><Loader src="/app.js" /></Metadata>
  <Metadata><Loader id="inline">code</Loader></Metadata>
  <Metadata><title>Title</title></Metadata>
  <Loader src="/app.js" />
  <Head><Script /></Head>
</>`,
  )
  const result = spawnSync('biome', ['lint', '--reporter=json', source], { encoding: 'utf8' })
  assert.equal(result.status, 1, result.stderr)
  const diagnostics = JSON.parse(result.stdout).diagnostics
  assert.deepEqual(
    diagnostics
      .filter((d) => d.category === 'plugin')
      .map((d) => [d.location.start.line, d.severity])
      .sort((a, b) => a[0] - b[0]),
    [
      [3, 'error'],
      [6, 'warning'],
      [7, 'warning'],
      [11, 'error'],
      [12, 'error'],
    ],
  )
})
