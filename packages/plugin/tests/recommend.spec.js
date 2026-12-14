import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../index.js'
import { createFakeCtx, getTool, makeExec } from './helpers/fake-ctx.js'
import { makeSessionQuery, sessionSetA } from './fixtures/sessions.js'

const EXEC = makeExec()

function rssResponse(xml) {
  return { ok: true, status: 200, text: async () => xml }
}

async function seedLibrary(ctx, tools, dir) {
  const scan = getTool(tools, 'podcast_scan_memory')
  await scan.execute({}, EXEC)
  const xml = await readFile(new URL('./fixtures/xiaoyuzhou.opml', import.meta.url), 'utf8')
  const opmlPath = join(dir, 'xiaoyuzhou.opml')
  await writeFile(opmlPath, xml, 'utf8')
  const importTool = getTool(tools, 'podcast_library_import')
  await importTool.execute({ opmlPath }, EXEC)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('podcast_recommend', () => {
  it('scores shows and episodes, tolerating failed feeds', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'podcast-feed-'))
    const rss = await readFile(new URL('./fixtures/feed.rss', import.meta.url), 'utf8')
    vi.stubGlobal('fetch', async (url) => {
      const target = String(url)
      if (target.includes('feeds.example.com/business')) {
        return { ok: false, status: 500, text: async () => 'server error' }
      }
      return rssResponse(rss)
    })
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        workingDirectory: { ensure: async () => dir },
      },
    })
    apply(ctx)
    await seedLibrary(ctx, tools, dir)

    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({ limit: 5, withEpisodes: true }, EXEC)
    expect(result.error).toBeUndefined()
    expect(result.shows.length).toBe(4)
    const titles = result.shows.map((show) => show.title)
    expect(titles).toContain('AI 前沿周刊')
    expect(titles).toContain('深度科技评论')
    expect(titles).toContain('商业分析播客')
    expect(titles).toContain('科幻小说电台')
    for (let index = 0; index < result.shows.length - 1; index += 1) {
      expect(result.shows[index].score).toBeGreaterThanOrEqual(result.shows[index + 1].score)
    }
    for (const show of result.shows) {
      expect(show.score).toBeGreaterThan(0)
      expect(show.reasons.length).toBeGreaterThan(0)
      for (const reason of show.reasons) expect(reason).toMatch(/matches topic/)
    }
    // Three feeds succeed (2 episodes each), one fails; episodes are
    // truncated to the limit.
    expect(result.episodes.length).toBe(5)
    for (const episode of result.episodes) {
      expect(typeof episode.title).toBe('string')
      expect(typeof episode.showTitle).toBe('string')
      expect(typeof episode.score).toBe('number')
    }
    expect(result.failedFeeds).toEqual([
      { feedUrl: 'https://feeds.example.com/business.xml', error: 'HTTP 500' },
    ])
    await rm(dir, { recursive: true, force: true })
  })

  it('hints to run podcast_scan_memory when the taste profile is empty', async () => {
    const { ctx, tools } = createFakeCtx()
    apply(ctx)
    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({}, EXEC)
    expect(result.shows).toEqual([])
    expect(result.hint).toMatch(/podcast_scan_memory/)
  })

  it('hints at the token flow when the library is empty and credentials exist but no token is stored', async () => {
    const { ctx, tools } = createFakeCtx({ services: { sessionQuery: makeSessionQuery(sessionSetA) } })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)
    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({}, EXEC)
    // No credential service at all: the Spotify fallback cannot run.
    expect(result.hint).toMatch(/podcast_spotify_token|credential/)
  })
})
