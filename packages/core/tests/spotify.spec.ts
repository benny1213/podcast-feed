import { describe, expect, it, vi } from 'vitest'
import { SpotifyApi, SpotifyApiError } from '../src/index'
import type { SpotifyCredentials } from '../src/index'

interface MockCall {
  url: string
  init: RequestInit | undefined
}

function jsonResponse(status: number, data: unknown) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => data,
    text: async () => JSON.stringify(data),
  }
}

function createApi(handler: (call: MockCall) => { status: number; data: unknown }) {
  const calls: MockCall[] = []
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const fetchImpl = (async (input: any, init?: any) => {
    const call: MockCall = { url: String(input), init }
    calls.push(call)
    const { status, data } = handler(call)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    return jsonResponse(status, data) as any
  }) as unknown as typeof fetch
  return { api: new SpotifyApi({ accessToken: 'tok' }, fetchImpl), calls }
}

function authOf(call: MockCall): string | null {
  return (call.init?.headers as Headers | undefined)?.get('Authorization') ?? null
}

describe('SpotifyApi', () => {
  it('me() maps the profile and sends the bearer token', async () => {
    const { api, calls } = createApi(() => ({
      status: 200,
      data: { id: 'user-1', display_name: 'Jia Han' },
    }))
    const me = await api.me()
    expect(me).toEqual({ id: 'user-1', displayName: 'Jia Han' })
    expect(calls).toHaveLength(1)
    expect(calls[0]!.url).toBe('https://api.spotify.com/v1/me')
    expect(authOf(calls[0]!)).toBe('Bearer tok')
  })

  it('searchShows() maps Spotify shows to PodcastShow', async () => {
    const { api, calls } = createApi(() => ({
      status: 200,
      data: {
        shows: {
          items: [
            {
              id: 'abc123',
              name: 'AI Weekly',
              description: 'Weekly ai news',
              publisher: 'Acme',
              images: [{ url: 'https://i.example.com/cover.jpg' }, { url: 'https://i.example.com/cover2.jpg' }],
            },
          ],
        },
      },
    }))
    const shows = await api.searchShows('ai')
    expect(shows).toEqual([
      {
        id: 'spotify:abc123',
        provider: 'spotify',
        title: 'AI Weekly',
        description: 'Weekly ai news',
        author: 'Acme',
        imageUrl: 'https://i.example.com/cover.jpg',
        categories: [],
      },
    ])
    expect(calls[0]!.url).toBe('https://api.spotify.com/v1/search?type=show&q=ai')
  })

  it('searchShows() appends the limit parameter when given', async () => {
    const { api, calls } = createApi(() => ({ status: 200, data: { shows: { items: [] } } }))
    await api.searchShows('ai', 5)
    expect(calls[0]!.url).toBe('https://api.spotify.com/v1/search?type=show&q=ai&limit=5')
  })

  it('searchEpisodes() maps Spotify episodes to PodcastEpisode', async () => {
    const { api } = createApi(() => ({
      status: 200,
      data: {
        episodes: {
          items: [
            {
              id: 'ep1',
              name: 'Episode One',
              description: 'desc one',
              show: { id: 'show1' },
              audio_preview_url: 'https://p.example.com/ep1.mp3',
              release_date: '2026-12-01',
              duration_ms: 123456,
              images: [{ url: 'https://i.example.com/ep1.jpg' }],
            },
            {
              id: 'ep2',
              name: 'Episode Two',
              description: '',
              show: { id: 'show1' },
              release_date: '2026-12-02',
              duration_ms: 60000,
            },
            {
              id: 'ep3',
              name: 'Episode Three',
              description: '',
              show: null,
              release_date: '2026-12-03',
            },
          ],
        },
      },
    }))
    const episodes = await api.searchEpisodes('episode')
    expect(episodes).toEqual([
      {
        id: 'spotify:ep1',
        showId: 'spotify:show1',
        title: 'Episode One',
        description: 'desc one',
        audioUrl: 'https://p.example.com/ep1.mp3',
        publishedAt: '2026-12-01',
        durationSec: 123,
        imageUrl: 'https://i.example.com/ep1.jpg',
      },
      {
        id: 'spotify:ep2',
        showId: 'spotify:show1',
        title: 'Episode Two',
        description: '',
        audioUrl: undefined,
        publishedAt: '2026-12-02',
        durationSec: 60,
        imageUrl: undefined,
      },
      {
        id: 'spotify:ep3',
        showId: 'spotify:episode:ep3',
        title: 'Episode Three',
        description: '',
        audioUrl: undefined,
        publishedAt: '2026-12-03',
        durationSec: undefined,
        imageUrl: undefined,
      },
    ])
  })

  it('searchTracks() maps Spotify tracks to MusicTrack', async () => {
    const { api, calls } = createApi(() => ({
      status: 200,
      data: {
        tracks: {
          items: [
            {
              id: 'tr1',
              name: '稻香',
              artists: [{ name: '周杰伦' }],
              album: { name: '魔杰座', images: [{ url: 'https://i.example.com/album.jpg' }] },
              duration_ms: 223000,
            },
            {
              id: 'tr2',
              name: 'No Artists',
              artists: [],
              album: { name: '' },
              duration_ms: 100000,
            },
          ],
        },
      },
    }))
    const tracks = await api.searchTracks('周杰伦', 10)
    expect(tracks).toEqual([
      {
        id: 'spotify:tr1',
        title: '稻香',
        artist: '周杰伦',
        album: '魔杰座',
        imageUrl: 'https://i.example.com/album.jpg',
        durationSec: 223,
      },
      {
        id: 'spotify:tr2',
        title: 'No Artists',
        artist: '',
        album: '',
        imageUrl: undefined,
        durationSec: 100,
      },
    ])
    expect(calls[0]!.url).toBe('https://api.spotify.com/v1/search?type=track&q=%E5%91%A8%E6%9D%B0%E4%BC%A6&limit=10')
  })

  it('createPlaylist() posts to the user playlist endpoint and maps the response', async () => {
    const { api, calls } = createApi(() => ({
      status: 201,
      data: {
        id: 'pl1',
        uri: 'spotify:playlist:pl1',
        external_urls: { spotify: 'https://open.spotify.com/playlist/pl1' },
      },
    }))
    const result = await api.createPlaylist('user-1', 'My List', 'Weekly picks')
    expect(result).toEqual({
      id: 'pl1',
      uri: 'spotify:playlist:pl1',
      externalUrl: 'https://open.spotify.com/playlist/pl1',
    })
    const call = calls[0]!
    expect(call.url).toBe('https://api.spotify.com/v1/me/playlists')
    expect(call.init?.method).toBe('POST')
    expect(JSON.parse(call.init?.body as string)).toEqual({ name: 'My List', description: 'Weekly picks' })
  })

  it('addEpisodes() chunks URIs into batches of at most 100', async () => {
    let counter = 0
    const { api, calls } = createApi(() => ({
      status: 201,
      data: { snapshot_id: `snap-${++counter}` },
    }))
    const uris = Array.from({ length: 250 }, (_, i) => `spotify:episode:${i}`)
    const result = await api.addEpisodes('pl1', uris)
    expect(calls).toHaveLength(3)
    expect(JSON.parse(calls[0]!.init?.body as string).uris).toHaveLength(100)
    expect(JSON.parse(calls[1]!.init?.body as string).uris).toHaveLength(100)
    expect(JSON.parse(calls[2]!.init?.body as string).uris).toHaveLength(50)
    expect(JSON.parse(calls[2]!.init?.body as string).uris[0]).toBe('spotify:episode:200')
    expect(result.snapshotId).toBe('snap-3')
    for (const call of calls) {
      expect(call.url).toBe('https://api.spotify.com/v1/playlists/pl1/items')
      expect(call.init?.method).toBe('POST')
    }
  })

  it('throws SpotifyApiError with a token-expired hint on 401', async () => {
    const { api } = createApi(() => ({
      status: 401,
      data: { error: { message: 'The access token expired' } },
    }))
    const error = await api.me().then(
      () => null,
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(SpotifyApiError)
    const spotifyError = error as SpotifyApiError
    expect(spotifyError.status).toBe(401)
    expect(spotifyError.body).toContain('expired')
    expect(spotifyError.message).toMatch(/expired/i)
    expect(spotifyError.message).toContain('401')
  })

  it('throws SpotifyApiError on 500 with status and body', async () => {
    const { api } = createApi(() => ({
      status: 500,
      data: { error: { message: 'Internal server error' } },
    }))
    const error = await api.me().then(
      () => null,
      (e: unknown) => e,
    )
    expect(error).toBeInstanceOf(SpotifyApiError)
    const spotifyError = error as SpotifyApiError
    expect(spotifyError.status).toBe(500)
    expect(spotifyError.body).toContain('Internal server error')
    expect(spotifyError.message).toContain('Spotify API error 500')
  })

  it('re-resolves credentials before every request when a provider function is given', async () => {
    let token = 't1'
    const provider = vi.fn(async (): Promise<SpotifyCredentials> => ({ accessToken: token }))
    const seenTokens: Array<string | null> = []
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const fetchImpl = (async (_input: any, init?: any) => {
      seenTokens.push((init.headers as Headers).get('Authorization'))
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return jsonResponse(200, { id: 'u1', display_name: 'User One' }) as any
    }) as unknown as typeof fetch
    const api = new SpotifyApi(provider, fetchImpl)
    await api.me()
    token = 't2'
    await api.me()
    expect(provider).toHaveBeenCalledTimes(2)
    expect(seenTokens).toEqual(['Bearer t1', 'Bearer t2'])
  })
})
