/**
 * podcast_library_import: import a Xiaoyuzhou OPML export into the library,
 * deduplicated by feed URL.
 * @module
 */
import { readFile } from 'node:fs/promises'
import { isAbsolute, resolve } from 'node:path'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { resolveSessionCwd, presentCall, presentResult, textBlock } from '../util.js'

export function createLibraryImportTool(deps) {
  const { core, services, store } = deps
  return defineTool({
    name: 'podcast_library_import',
    description: 'Import a Xiaoyuzhou OPML export into the podcast library. Shows are keyed by their feed URL, so re-importing the same file is idempotent. Export the OPML from the Xiaoyuzhou app.',
    parameters: {
      opmlPath: {
        type: 'string',
        required: true,
        description: 'Path to the OPML file exported from the Xiaoyuzhou app; relative paths resolve against the session working directory.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          imported: { type: 'integer', description: 'Newly imported shows.' },
          duplicates: { type: 'integer', description: 'Outlines already in the library, skipped.' },
          total: { type: 'integer', description: 'Outlines in the OPML (imported + duplicates).' },
          librarySize: { type: 'integer', description: 'Library size after the import.' },
          error: { type: 'string' },
        },
      },
      render(_args, value) {
        if (value.error) return textBlock(`podcast_library_import failed: ${value.error}`)
        return textBlock(
          `Imported ${value.imported} show(s) (${value.duplicates} duplicate(s) skipped). `
          + `The OPML contained ${value.total} outline(s); the library now holds ${value.librarySize} show(s).`,
        )
      },
    },
    host: 'bound',
    async execute(args, exec) {
      if (typeof args.opmlPath !== 'string' || args.opmlPath.trim() === '') {
        throw new ToolArgsError(['opmlPath is required'])
      }
      const cwd = await resolveSessionCwd(services, exec)
      const filePath = isAbsolute(args.opmlPath) ? resolve(args.opmlPath) : resolve(cwd, args.opmlPath)
      let xml
      try {
        xml = await readFile(filePath, 'utf8')
      } catch (error) {
        return { error: `cannot read OPML file at ${filePath}: ${String(error?.message ?? error)}` }
      }
      let library
      try {
        library = core.xiaoyuzhouImportOpml(xml)
      } catch (error) {
        return { error: `failed to parse OPML: ${String(error?.message ?? error)}` }
      }
      const outlines = Array.isArray(library?.shows) ? library.shows : []
      let imported = 0
      let duplicates = 0
      for (const show of outlines) {
        const id = typeof show?.id === 'string' && show.id !== ''
          ? show.id
          : typeof show?.feedUrl === 'string' ? show.feedUrl : undefined
        if (id === undefined) continue
        if (await store.get('shows', id) !== undefined) {
          duplicates += 1
          continue
        }
        try {
          await store.put('shows', id, show)
        } catch (error) {
          return { error: `failed to persist show "${show.title ?? id}": ${String(error?.message ?? error)}` }
        }
        imported += 1
      }
      const librarySize = await store.size('shows').catch(() => imported)
      return { imported, duplicates, total: imported + duplicates, librarySize }
    },
    presentCall(args) {
      return presentCall('podcast_library_import', `opmlPath=${args.opmlPath}`)
    },
    presentResult,
  })
}
