/**
 * Copy the real @podcast-feed/core build (../core/dist) over vendor/core.
 * Skips with a warning while dist does not exist yet, so the plugin keeps
 * testing against the temporary stub.
 */
import { access, cp, rm } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

const pluginRoot = fileURLToPath(new URL('..', import.meta.url))
const dist = join(pluginRoot, '..', 'core', 'dist')
const target = join(pluginRoot, 'vendor', 'core')

try {
  await access(join(dist, 'index.js'))
} catch {
  console.warn(`[vendor] ${dist} not found — keeping the temporary stub in vendor/core`)
  process.exit(0)
}

await rm(target, { recursive: true, force: true })
await cp(dist, target, { recursive: true })
console.log(`[vendor] copied ${dist} -> ${target}`)
