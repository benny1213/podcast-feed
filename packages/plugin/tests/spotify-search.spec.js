import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../index.js'
import { createFakeCtx, getTool, makeExec } from './helpers/fake-ctx.js'
import { createFakeCredentials } from './helpers/fake-credentials.js'
import { makeSessionQuery, sessionSetA } from './fixtures/sessions.js'
import { tasteQueries } from '../src/pipeline.js'

const EXEC = makeExec()

function jsonResponse(data) {
  return { ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) }
}

function spotifySearchItem(index, name) {
  return {
    id: `ep-${index}`,
    name,
    description: `关于 ${name} 的节目`,
    show: { id: 'show-x', name: '科技播客' },
    audio_preview_url: null,
    release_date: '2026-12-13',
    duration_ms: 1500000,
    images: [],
  }
}

function spotifyTrackItem(index, name) {
  return {
    id: `tr-${index}`,
    name,
    artists: [{ name: `歌手${index}` }],
    album: { name: `专辑${index}`, images: [] },
    duration_ms: 210000,
  }
}

/** Fake fetch that answers Spotify search/me/playlists endpoints only. */
function spotifyFetch(requests = []) {
  return async (url, init) => {
    const target = String(url)
    requests.push({ target, init })
    if (target.endsWith('/v1/me')) return jsonResponse({ id: 'user-1', display_name: '测试用户' })
    if (target.includes('/me/playlists')) {
      return jsonResponse({ id: 'pl-9', uri: 'spotify:playlist:pl-9', external_urls: { spotify: 'https://open.spotify.com/playlist/pl-9' } })
    }
    if (target.includes('/playlists/pl-9/items')) return jsonResponse({ snapshot_id: 'snap-9' })
    if (target.includes('/v1/search')) {
      if (target.includes('type=track')) {
        return jsonResponse({
          tracks: {
            items: [
              spotifyTrackItem('t1', 'AI 之歌'),
              spotifyTrackItem('t2', '产品经理的夜曲'),
              spotifyTrackItem('t3', '播客主题曲'),
            ],
          },
        })
      }
      if (target.includes('type=show')) {
        return jsonResponse({ shows: { items: [{ id: 'show-x', name: '科技播客', description: 'AI 与产品', publisher: 'Demo', images: [] }] } })
      }
      return jsonResponse({
        episodes: {
          items: [
            spotifySearchItem('a1', 'AI 创业者的这一年'),
            spotifySearchItem('a2', '产品设计的本质'),
            spotifySearchItem('a3', '播客行业的未来'),
          ],
        },
      })
    }
    throw new Error(`unexpected URL: ${target}`)
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('tasteQueries', () => {
  it('derives deduplicated queries from the strongest taste terms', () => {
    const taste = { terms: [{ term: 'ai' }, { term: '创业' }, { term: '产品' }, { term: '设计' }, { term: '播客' }, { term: 'ai' }] }
    const queries = tasteQueries(taste)
    expect(queries.length).toBeGreaterThan(0)
    expect(queries.length).toBeLessThanOrEqual(3)
    expect(new Set(queries).size).toBe(queries.length)
    expect(queries[0]).toContain('ai')
    expect(queries[0]).toContain('创业')
  })

  it('returns an empty list for an empty profile', () => {
    expect(tasteQueries({ terms: [] })).toEqual([])
    expect(tasteQueries(undefined)).toEqual([])
  })
})

describe('podcast_recommend (spotify-search fallback)', () => {
  it('searches Spotify with taste-derived queries when the library is empty and a token exists', async () => {
    const requests = []
    vi.stubGlobal('fetch', spotifyFetch(requests))
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        credentials,
      },
    })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)
    const tokenTool = getTool(tools, 'podcast_spotify_token')
    await tokenTool.execute({ action: 'set', token: 'test-token-123' }, EXEC)

    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({ limit: 5 }, EXEC)
    expect(result.error).toBeUndefined()
    expect(result.hint).toBeUndefined()
    expect(result.mode).toBe('spotify-search')
    expect(result.queries.length).toBeGreaterThan(0)
    expect(result.episodes.length).toBeGreaterThan(0)
    expect(result.episodes[0].id).toMatch(/^spotify:/)
    expect(requests.some((request) => request.target.includes('/v1/search'))).toBe(true)
  })

  it('hints at the token flow when the library is empty and no token is stored', async () => {
    vi.stubGlobal('fetch', spotifyFetch([]))
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        credentials,
      },
    })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)

    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({}, EXEC)
    expect(result.hint).toMatch(/podcast_spotify_token/)
  })

  it('honours explicit queries over taste-derived ones', async () => {
    const requests = []
    vi.stubGlobal('fetch', spotifyFetch(requests))
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        credentials,
      },
    })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)
    const tokenTool = getTool(tools, 'podcast_spotify_token')
    await tokenTool.execute({ action: 'set', token: 'test-token-123' }, EXEC)

    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({ limit: 5, queries: ['AI 科技 播客', '产品 设计'] }, EXEC)
    expect(result.mode).toBe('spotify-search')
    expect(result.queries).toEqual(['AI 科技 播客', '产品 设计'])
  })

  it('routes outbound requests through ProxyAgent when spotifyProxy is configured', async () => {
    const requests = []
    vi.stubGlobal('fetch', spotifyFetch(requests))
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        credentials,
      },
    })
    apply(ctx, { spotifyProxy: 'http://127.0.0.1:7890' })
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)
    const tokenTool = getTool(tools, 'podcast_spotify_token')
    await tokenTool.execute({ action: 'set', token: 'test-token-123' }, EXEC)

    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({ limit: 3 }, EXEC)
    expect(result.mode).toBe('spotify-search')
    expect(result.episodes.length).toBeGreaterThan(0)
    expect(requests.length).toBeGreaterThan(0)
    for (const req of requests) {
      expect(req.init?.dispatcher?.uri).toBe('http://127.0.0.1:7890')
    }
  })

  it('retries transient search failures per query', async () => {
    let failures = 0
    const base = spotifyFetch([])
    vi.stubGlobal('fetch', async (url, init) => {
      if (String(url).includes('/v1/search') && failures < 2) {
        failures += 1
        throw new TypeError('fetch failed')
      }
      return base(url, init)
    })
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        credentials,
      },
    })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)
    const tokenTool = getTool(tools, 'podcast_spotify_token')
    await tokenTool.execute({ action: 'set', token: 'test-token-123' }, EXEC)

    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({ limit: 3 }, EXEC)
    expect(result.mode).toBe('spotify-search')
    expect(result.episodes.length).toBeGreaterThan(0)
    expect(result.failedFeeds.length).toBe(0)
    expect(failures).toBe(2)
  })
})

describe('podcast_playlist_build (spotify, empty library)', () => {
  async function setupSpotifyBuild() {
    const requests = []
    vi.stubGlobal('fetch', spotifyFetch(requests))
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        credentials,
      },
    })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)
    const tokenTool = getTool(tools, 'podcast_spotify_token')
    await tokenTool.execute({ action: 'set', token: 'test-token-123' }, EXEC)
    return { requests, tools }
  }

  it('creates a mixed playlist straight from Spotify search results (default mix)', async () => {
    const { requests, tools } = await setupSpotifyBuild()

    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({ target: 'spotify', limit: 5, name: '今晚开车回家' }, EXEC)
    expect(result.error).toBeUndefined()
    expect(result.playlistId).toBe('pl-9')
    expect(result.externalUrl).toBe('https://open.spotify.com/playlist/pl-9')
    expect(result.mix).toBe('mixed')
    expect(result.itemCount).toBeGreaterThan(0)
    expect(result.episodeCount).toBeGreaterThan(0)
    expect(result.trackCount).toBeGreaterThan(0)
    expect(result.episodeCount + result.trackCount).toBe(result.itemCount)

    const tracksRequest = requests.find((request) => request.target.includes('/playlists/pl-9/items'))
    expect(tracksRequest).toBeDefined()
    const body = JSON.parse(tracksRequest.init.body)
    expect(body.uris.length).toBe(result.itemCount)
    expect(body.uris.some((uri) => uri.startsWith('spotify:episode:'))).toBe(true)
    expect(body.uris.some((uri) => uri.startsWith('spotify:track:'))).toBe(true)
    for (const uri of body.uris) expect(uri).toMatch(/^spotify:(episode|track):/)
  })

  it('builds a podcast-only playlist with mix "podcast"', async () => {
    const { requests, tools } = await setupSpotifyBuild()

    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({ target: 'spotify', limit: 4, mix: 'podcast' }, EXEC)
    expect(result.error).toBeUndefined()
    expect(result.mix).toBe('podcast')
    expect(result.episodeCount).toBeGreaterThan(0)
    expect(result.trackCount).toBe(0)
    const tracksRequest = requests.find((request) => request.target.includes('/playlists/pl-9/items'))
    const body = JSON.parse(tracksRequest.init.body)
    for (const uri of body.uris) expect(uri).toMatch(/^spotify:episode:/)
  })

  it('builds a music-only playlist with mix "music"', async () => {
    const { requests, tools } = await setupSpotifyBuild()

    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({ target: 'spotify', limit: 3, mix: 'music' }, EXEC)
    expect(result.error).toBeUndefined()
    expect(result.mix).toBe('music')
    expect(result.episodeCount).toBe(0)
    expect(result.trackCount).toBeGreaterThan(0)
    const tracksRequest = requests.find((request) => request.target.includes('/playlists/pl-9/items'))
    const body = JSON.parse(tracksRequest.init.body)
    for (const uri of body.uris) expect(uri).toMatch(/^spotify:track:/)
  })

  it('uses musicQueries for track search when provided', async () => {
    const { requests, tools } = await setupSpotifyBuild()

    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({
      target: 'spotify',
      limit: 3,
      mix: 'music',
      musicQueries: ['周杰伦', '夜行电台'],
    }, EXEC)
    expect(result.error).toBeUndefined()
    const encoded = encodeURIComponent('周杰伦')
    expect(requests.some((request) => request.target.includes('type=track') && request.target.includes(encoded))).toBe(true)
  })

  it('refuses music-only M3U builds', async () => {
    const { tools } = await setupSpotifyBuild()

    const build = getTool(tools, 'podcast_playlist_build')
    const result = await build.execute({ target: 'm3u', mix: 'music' }, EXEC)
    expect(result.error).toMatch(/requires target "spotify"/)
  })
})

describe('podcast_recommend (music mix)', () => {
  it('returns ranked music tracks with mix "music"', async () => {
    vi.stubGlobal('fetch', spotifyFetch([]))
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        credentials,
      },
    })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)
    const tokenTool = getTool(tools, 'podcast_spotify_token')
    await tokenTool.execute({ action: 'set', token: 'test-token-123' }, EXEC)

    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({ limit: 3, mix: 'music' }, EXEC)
    expect(result.mode).toBe('spotify-search')
    expect(result.mix).toBe('music')
    expect(result.tracks.length).toBeGreaterThan(0)
    expect(result.tracks[0].title).toBeDefined()
    expect(result.tracks[0].artist).toBeDefined()
  })

  it('skips music results with mix "podcast"', async () => {
    vi.stubGlobal('fetch', spotifyFetch([]))
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        credentials,
      },
    })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)
    const tokenTool = getTool(tools, 'podcast_spotify_token')
    await tokenTool.execute({ action: 'set', token: 'test-token-123' }, EXEC)

    const recommend = getTool(tools, 'podcast_recommend')
    const result = await recommend.execute({ limit: 3, mix: 'podcast' }, EXEC)
    expect(result.tracks).toEqual([])
  })

  it('pairs sorted track scores and reasons with the matching tracks when initial search order is lower-scored first', async () => {
    const requests = []
    vi.stubGlobal('fetch', async (url, init) => {
      const target = String(url)
      requests.push({ target, init })
      if (target.endsWith('/v1/me')) return jsonResponse({ id: 'user-1', display_name: '测试用户' })
      if (target.includes('/me/playlists')) {
        return jsonResponse({ id: 'pl-rank', uri: 'spotify:playlist:pl-rank', external_urls: { spotify: 'https://open.spotify.com/playlist/pl-rank' } })
      }
      if (target.includes('/playlists/pl-rank/items')) return jsonResponse({ snapshot_id: 'snap-rank' })
      if (target.includes('/v1/search') && target.includes('type=track')) {
        return jsonResponse({
          tracks: {
            items: [
              // First two tracks do NOT match any sessionSetA taste terms; third track matches strongly.
              spotifyTrackItem('unrelated-1', 'Classical Rain Sonata'),
              spotifyTrackItem('unrelated-2', 'Desert Wind Instrumental'),
              spotifyTrackItem('best-hit', 'AI 播客与科技创业之歌'),
            ],
          },
        })
      }
      if (target.includes('/v1/search') && target.includes('type=show')) {
        return jsonResponse({ shows: { items: [] } })
      }
      if (target.includes('/v1/search')) {
        return jsonResponse({ episodes: { items: [] } })
      }
      throw new Error(`unexpected URL: ${target}`)
    })
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({
      services: {
        sessionQuery: makeSessionQuery(sessionSetA),
        credentials,
      },
    })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await scan.execute({}, EXEC)
    const tokenTool = getTool(tools, 'podcast_spotify_token')
    await tokenTool.execute({ action: 'set', token: 'test-token-123' }, EXEC)

    const recommend = getTool(tools, 'podcast_recommend')
    const rec = await recommend.execute({ limit: 3, mix: 'music', musicQueries: ['custom'] }, EXEC)
    expect(rec.tracks[0].id).toBe('spotify:tr-best-hit')
    expect(rec.tracks[0].title).toBe('AI 播客与科技创业之歌')
    expect(rec.tracks[0].score).toBeGreaterThan(rec.tracks[1].score)
    expect(rec.tracks[2].score).toBe(0)

    const build = getTool(tools, 'podcast_playlist_build')
    const built = await build.execute({ target: 'spotify', limit: 1, mix: 'music', musicQueries: ['custom'] }, EXEC)
    expect(built.error).toBeUndefined()
    const addReq = requests.find((r) => r.target.includes('/playlists/pl-rank/items'))
    expect(JSON.parse(addReq.init.body).uris).toEqual(['spotify:track:tr-best-hit'])
  })
})
