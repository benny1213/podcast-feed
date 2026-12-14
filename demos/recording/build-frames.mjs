// Renders the demo recording: runs the real plugin demo, replays its exact
// output in a headless-Chrome terminal, captures frames, and assembles
// website/assets/demo.mp4 with ffmpeg. Fully deterministic, no desktop needed.
// Usage: node demos/recording/build-frames.mjs
import { spawn, execFileSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..', '..')
const framesDir = join(here, 'frames')
const chrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const FPS = 10
const STEP = 1000 / FPS
const CONCURRENCY = 4
const HOLD_SECONDS = 2.5

// 1. capture the real run (once; reuse events.json if present and fresh)
if (!existsSync(join(here, 'events.json'))) {
  console.log('capturing real demo run…')
  execFileSync(process.execPath, [join(here, 'capture-run.mjs')], { cwd: root, stdio: 'inherit' })
} else {
  console.log('using cached events.json')
}
const { events, totalMs } = JSON.parse(readFileSync(join(here, 'events.json'), 'utf8'))
console.log(`events=${events.length} totalMs=${totalMs} frames≈${Math.ceil(totalMs / STEP) + 2 * HOLD_SECONDS * FPS}`)

// 2. build replay.html
const tpl = readFileSync(join(here, 'replay.tpl.html'), 'utf8')
const replayHtml = tpl.replace('__EVENTS__', JSON.stringify(events)).replace('__TOTAL__', String(totalMs))
writeFileSync(join(here, 'replay.gen.html'), replayHtml)
const replayUrl = 'file://' + join(here, 'replay.gen.html')

rmSync(framesDir, { recursive: true, force: true })
mkdirSync(framesDir, { recursive: true })

let seq = 0
function shot(url, name) {
  const out = join(framesDir, `f-${String(seq++).padStart(5, '0')}.png`)
  execFileSync(chrome, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run',
    '--window-size=1280,720', '--force-device-scale-factor=1', '--virtual-time-budget=1500',
    `--screenshot=${out}`, `${url}${name}`,
  ], { stdio: 'ignore', timeout: 30000 })
  return out
}

// 3. intro + outro cards
const introUrl = 'file://' + join(here, 'card.html')
const introFirst = shot(introUrl, '?kind=intro')
for (let i = 1; i < HOLD_SECONDS * FPS; i++) copyFileSync(introFirst, join(framesDir, `f-${String(seq++).padStart(5, '0')}.png`))

// 4. replay frames
const times = []
for (let t = 0; t <= totalMs; t += STEP) times.push(t)
console.log(`rendering ${times.length} replay frames with concurrency ${CONCURRENCY}…`)
let done = 0
const queue = times.slice()
async function takeShot(url, out) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const done = await new Promise((resolve) => {
      const child = spawn(chrome, [
        '--headless=new', '--disable-gpu', '--hide-scrollbars', '--mute-audio', '--no-first-run',
        '--window-size=1280,720', '--force-device-scale-factor=1', '--virtual-time-budget=1500',
        `--screenshot=${out}`, url,
      ], { stdio: 'ignore' })
      const killer = setTimeout(() => {
        child.kill('SIGKILL')
      }, 25000)
      child.on('exit', () => {
        clearTimeout(killer)
        resolve(true)
      })
    })
    void done
    if (existsSync(out)) return true
  }
  return false
}
async function worker() {
  while (queue.length) {
    const t = queue.shift()
    const out = join(framesDir, `f-${String(seq++).padStart(5, '0')}.png`)
    const ok = await takeShot(`${replayUrl}#t=${t}`, out)
    if (!ok) {
      console.error(`frame failed after retries: t=${t}`)
      process.exitCode = 1
      return
    }
    if (++done % 50 === 0) console.log(`  ${done}/${times.length}`)
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker))
if (process.exitCode) throw new Error('frame capture failed')

const outroFirst = shot(introUrl, '?kind=outro')
for (let i = 1; i < HOLD_SECONDS * FPS; i++) copyFileSync(outroFirst, join(framesDir, `f-${String(seq++).padStart(5, '0')}.png`))

console.log(`total frames: ${seq}`)

// 5. assemble with ffmpeg
const outMp4 = join(root, 'website', 'assets', 'demo.mp4')
execFileSync('ffmpeg', [
  '-y', '-framerate', String(FPS), '-i', join(framesDir, 'f-%05d.png'),
  '-r', String(FPS),
  '-c:v', 'libx264', '-preset', 'medium', '-crf', '21', '-pix_fmt', 'yuv420p',
  '-movflags', '+faststart', outMp4,
], { stdio: 'inherit' })
console.log('wrote', outMp4)
