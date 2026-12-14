/**
 * Recursively `node --check` every .js/.mjs file in this package
 * (node_modules and .git excluded). Fails the run on the first syntax error.
 */
import { readdir } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { extname, join, relative } from 'node:path'

const root = fileURLToPath(new URL('..', import.meta.url))
const EXTS = new Set(['.js', '.mjs'])
const SKIP_DIRS = new Set(['node_modules', '.git'])

async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue
      files.push(...await walk(path))
    } else if (entry.isFile() && EXTS.has(extname(entry.name))) {
      files.push(path)
    }
  }
  return files
}

const files = await walk(root)
let failed = 0
for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' })
  if (result.status !== 0) {
    failed += 1
    console.error(`FAIL ${relative(root, file)}`)
    console.error(result.stderr.trim())
  }
}
if (failed > 0) {
  console.error(`typecheck failed: ${failed} of ${files.length} file(s) have syntax errors`)
  process.exit(1)
}
console.log(`typecheck passed: ${files.length} file(s) checked`)
