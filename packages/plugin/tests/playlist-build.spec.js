import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../index.js'
import { createFakeCtx, getTool, makeExec } from './helpers/fake-ctx.js'
import { createFakeCredentials } from './helpers/fake-credentials.js'
import { makeSessionQuery, sessionSetA } from './fixtures/sessions.js'
import { localDate } from '../src/util.js'

const EXEC = makeExec()

function rssResponse(xml) {
  return { ok: true, status: 200, text: async () => xml }
}

function jsonResponse(data) {
  return { ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) }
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

describe('podcast_playlist_build (m3u)', () => {
  it('writes an M3U file into the session working directory', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'podcast-feed-'))
    const rss = await readFile(new URL('./fixtures/feed.rss', import.meta.url), 'utf8')
    vi.stubGlobal('fetch', async () => rssResponse(rss))
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        workingDirectory: { ensure: async () => dir },
      },
    })
    apply(ctx)
    await seedLibrary(ctx, tools, dir)

    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({ target: 'm3u', limit: 4 }, EXEC)
    expect(result.error).toBeUndefined()
    const expectedPath = join(dir, `podcast-feed-${localDate()}.m3u`)
    expect(result.filePath).toBe(expectedPath)
    expect(result.itemCount).toBe(4)
    expect(result.title).toBe(`Podcast feed · ${localDate()}`)
    // Default mix is "mixed"; M3U degrades to episodes only, with a note.
    expect(result.mix).toBe('mixed')
    expect(result.note).toMatch(/episodes only/)

    const content = await readFile(result.filePath, 'utf8')
    expect(content.startsWith('#EXTM3U')).toBe(true)
    expect(content).toContain(`#PLAYLIST:${result.title}`)
    expect(content).toContain('#EXTINF:-1,')
    expect(content).toContain('https://feeds.example.com/audio/')
    await rm(dir, { recursive: true, force: true })
  })

  it('honours a custom name and a nested output path', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'podcast-feed-'))
    const rss = await readFile(new URL('./fixtures/feed.rss', import.meta.url), 'utf8')
    vi.stubGlobal('fetch', async () => rssResponse(rss))
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        workingDirectory: { ensure: async () => dir },
      },
    })
    apply(ctx)
    await seedLibrary(ctx, tools, dir)

    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({ target: 'm3u', name: '我的通勤列表', path: 'lists/today.m3u' }, EXEC)
    expect(result.error).toBeUndefined()
    expect(result.filePath).toBe(join(dir, 'lists', 'today.m3u'))
    expect(result.title).toBe('我的通勤列表')
    const content = await readFile(result.filePath, 'utf8')
    expect(content).toContain('#PLAYLIST:我的通勤列表')
    await rm(dir, { recursive: true, force: true })
  })

  it('refuses paths escaping the session working directory', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'podcast-feed-'))
    const rss = await readFile(new URL('./fixtures/feed.rss', import.meta.url), 'utf8')
    vi.stubGlobal('fetch', async () => rssResponse(rss))
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        workingDirectory: { ensure: async () => dir },
      },
    })
    apply(ctx)
    await seedLibrary(ctx, tools, dir)

    const build = getTool(tools, 'podcast_playlist_build')
    const relative = await build.execute({ target: 'm3u', path: '../evil.m3u' }, EXEC)
    expect(relative.error).toMatch(/refusing to write outside/)
    const absolute = await build.execute({ target: 'm3u', path: join(tmpdir(), 'elsewhere.m3u') }, EXEC)
    expect(absolute.error).toMatch(/refusing to write outside/)
    await rm(dir, { recursive: true, force: true })
  })
})

describe('podcast_playlist_build (spotify)', () => {
  it('creates a Spotify playlist and posts matched episode URIs', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'podcast-feed-'))
    const rss = await readFile(new URL('./fixtures/feed.rss', import.meta.url), 'utf8')
    const requests = []
    vi.stubGlobal('fetch', async (url, init) => {
      const target = String(url)
      requests.push({ target, init })
      if (target.includes('feeds.example.com')) return rssResponse(rss)
      if (target.endsWith('/v1/me')) return jsonResponse({ id: 'user-1', display_name: '测试用户' })
      if (target.includes('/me/playlists')) {
        return jsonResponse({ id: 'pl-1', uri: 'spotify:playlist:pl-1', external_urls: { spotify: 'https://open.spotify.com/playlist/pl-1' } })
      }
      if (target.includes('/v1/search')) {
        if (target.includes('type=track')) {
          return jsonResponse({ tracks: { items: [] } })
        }
        return jsonResponse({
          episodes: {
            items: [{
              id: 'ep-42',
              name: '第 42 期：多模态模型的新进展',
              description: '',
              show: { id: 'show-9', name: 'AI 前沿周刊' },
              audio_preview_url: null,
              release_date: '2025-12-08',
              duration_ms: 2730000,
              images: [],
            }],
          },
        })
      }
      if (target.includes('/playlists/pl-1/items')) return jsonResponse({ snapshot_id: 'snap-1' })
      throw new Error(`unexpected URL: ${target}`)
    })
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        workingDirectory: { ensure: async () => dir },
        credentials,
      },
    })
    apply(ctx)
    await seedLibrary(ctx, tools, dir)
    const tokenTool = getTool(tools, 'podcast_spotify_token')
    await tokenTool.execute({ action: 'set', token: 'test-token-123' }, EXEC)

    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({ target: 'spotify', limit: 4, name: 'Spotify 通勤' }, EXEC)
    expect(result.error).toBeUndefined()
    expect(result.playlistId).toBe('pl-1')
    expect(result.externalUrl).toBe('https://open.spotify.com/playlist/pl-1')
    expect(result.itemCount).toBe(4)
    expect(result.title).toBe('Spotify 通勤')

    const meRequest = requests.find((request) => request.target.endsWith('/v1/me'))
    const meHeaders = meRequest.init.headers
    const authorization = typeof meHeaders.get === 'function' ? meHeaders.get('Authorization') : meHeaders.Authorization
    expect(authorization).toBe('Bearer test-token-123')
    const tracksRequest = requests.find((request) => request.target.includes('/playlists/pl-1/items'))
    expect(tracksRequest.init.method).toBe('POST')
    const body = JSON.parse(tracksRequest.init.body)
    expect(body.uris.length).toBe(4)
    for (const uri of body.uris) expect(uri).toMatch(/^spotify:episode:/)
    await rm(dir, { recursive: true, force: true })
  })

  it('reports a clear error without a stored Spotify token', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'podcast-feed-'))
    const rss = await readFile(new URL('./fixtures/feed.rss', import.meta.url), 'utf8')
    vi.stubGlobal('fetch', async () => rssResponse(rss))
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        workingDirectory: { ensure: async () => dir },
        credentials,
      },
    })
    apply(ctx)
    await seedLibrary(ctx, tools, dir)
    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({ target: 'spotify' }, EXEC)
    expect(result.error).toMatch(/podcast_spotify_token/)
    expect(result.error).toMatch(/Developer Dashboard/)
    await rm(dir, { recursive: true, force: true })
  })

  it('reports a clear error when the credentials service is unavailable', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'podcast-feed-'))
    const rss = await readFile(new URL('./fixtures/feed.rss', import.meta.url), 'utf8')
    vi.stubGlobal('fetch', async () => rssResponse(rss))
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        workingDirectory: { ensure: async () => dir },
      },
    })
    apply(ctx)
    await seedLibrary(ctx, tools, dir)
    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({ target: 'spotify' }, EXEC)
    expect(result.error).toMatch(/credential service/)
    await rm(dir, { recursive: true, force: true })
  })
})
