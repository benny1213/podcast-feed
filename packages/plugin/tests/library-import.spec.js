import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { apply } from '../index.js'
import { createFakeCtx, getTool, makeExec } from './helpers/fake-ctx.js'

const EXEC = makeExec()

async function fixtureOpml(dir) {
  const xml = await readFile(new URL('./fixtures/xiaoyuzhou.opml', import.meta.url), 'utf8')
  const path = join(dir, 'xiaoyuzhou.opml')
  await writeFile(path, xml, 'utf8')
  return path
}

describe('podcast_library_import', () => {
  it('imports an OPML export and deduplicates by feed URL', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'podcast-feed-'))
    const opmlPath = await fixtureOpml(dir)
    const { ctx, tools } = createFakeCtx({
      services: { workingDirectory: { ensure: async () => dir } },
    })
    apply(ctx)
    const importTool = getTool(tools, 'podcast_library_import')

    const first = await importTool.execute({ opmlPath }, EXEC)
    expect(first.error).toBeUndefined()
    expect(first.imported).toBe(4)
    expect(first.duplicates).toBe(0)
    expect(first.total).toBe(4)
    expect(first.librarySize).toBe(4)

    const second = await importTool.execute({ opmlPath }, EXEC)
    expect(second.imported).toBe(0)
    expect(second.duplicates).toBe(4)
    expect(second.total).toBe(4)

    // A relative path resolves against the session cwd.
    const third = await importTool.execute({ opmlPath: 'xiaoyuzhou.opml' }, EXEC)
    expect(third.duplicates).toBe(4)

    const taste = getTool(tools, 'podcast_taste')
    const overview = await taste.execute({}, EXEC)
    expect(overview.libraryShowCount).toBe(4)

    await rm(dir, { recursive: true, force: true })
  })

  it('returns a clear error for a missing file', async () => {
    const { ctx, tools } = createFakeCtx()
    apply(ctx)
    const importTool = getTool(tools, 'podcast_library_import')
    const result = await importTool.execute({ opmlPath: '/no/such/file.opml' }, EXEC)
    expect(result.error).toMatch(/cannot read OPML/)
  })
})
