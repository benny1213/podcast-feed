// Captures the real demo run (child process) with real output timings,
// then emits demos/recording/events.json consumed by replay.html.
// Usage: node demos/recording/capture-run.mjs
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const outFile = join(here, 'events.json')

const events = []
let lastMs = 0
let lastStepMs = -1000

function push(ms, event) {
  let t = Math.max(lastMs + 8, Math.round(ms))
  if (event.cls === 'step') {
    t = Math.max(t, lastStepMs + 500)
    lastStepMs = t
  }
  lastMs = t
  events.push({ ms: t, ...event })
}

const started = Date.now()
push(0, { kind: 'cmd', text: 'node ./demos/run-demo.mjs' })

const child = spawn(process.execPath, ['./demos/run-demo.mjs'], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] })

let stderr = ''
child.stderr.on('data', (chunk) => { stderr += String(chunk) })

let pending = ''
child.stdout.on('data', (chunk) => {
  const at = Date.now() - started
  pending += String(chunk)
  const lines = pending.split('\n')
  pending = lines.pop()
  if (lines.length === 0) return
  // one burst: distribute lines at 90ms each so large dumps stay readable
  const startMs = at
  lines.forEach((text, i) => push(startMs + i * 90, { kind: 'line', text, ...clsFor(text) }))
})

function clsFor(text) {
  if (/^═{10,}$/.test(text) || /^─{10,}$/.test(text)) return { cls: 'sep' }
  if (/^▶ \d/.test(text)) return { cls: 'step' }
  if (text.trim() === '') return { cls: 'dim' }
  return {}
}

const code = await new Promise((resolve) => {
  child.on('close', (c) => resolve(c))
})

if (pending !== '') push(Date.now() - started, { kind: 'line', text: pending })
if (code !== 0) {
  process.stderr.write(`demo exited with code ${code}\n${stderr}\n`)
  process.exit(1)
}

// tail: show the generated m3u file like a cat command
const catMs = lastMs + 600
push(catMs, { kind: 'cmd', text: 'cat demos/out/demo-playlist.m3u' })
const m3u = await readFile(join(root, 'demos', 'out', 'demo-playlist.m3u'), 'utf8')
const m3uLines = m3u.replace(/\n$/, '').split('\n')
m3uLines.forEach((text, i) => push(catMs + 250 + i * 90, { kind: 'line', text, cls: 'm3u' }))

await mkdir(here, { recursive: true })
await writeFile(outFile, JSON.stringify({ events, totalMs: lastMs + 1500 }, null, 1))
console.log(`captured ${events.length} events, totalMs=${lastMs + 1500}`)
