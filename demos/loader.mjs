// Node loader hook: redirect DSH package imports to the plugin's test stubs,
// so demos/run-demo.mjs can drive the real plugin code without a DSH runtime.
// Consumed via registerHooks({ resolve }) in run-demo.mjs.
import { existsSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
const stubDir = join(here, '..', 'packages', 'plugin', 'tests', 'stubs')

const STUBS = {
  '@deepseek-ai/dsh-tools': 'dsh-tools.js',
  '@deepseek-ai/dsh-credentials': 'dsh-credentials.js',
  '@deepseek-ai/dsh-storage-domain': 'dsh-storage-domain.js',
  '@deepseek-ai/schemastery': 'schemastery.js',
}

export function resolve(specifier, context, nextResolve) {
  const stub = STUBS[specifier]
  if (stub) {
    const target = join(stubDir, stub)
    if (!existsSync(target)) {
      throw new Error(`demo loader: stub missing: ${target} (run the plugin tests once first)`)
    }
    return { url: pathToFileURL(target).href, shortCircuit: true }
  }
  // registerHooks sync path requires shortCircuit on every return
  const out = nextResolve(specifier, context)
  if (out && typeof out === 'object' && 'url' in out) return { url: out.url, shortCircuit: true }
  return { url: out, shortCircuit: true }
}
