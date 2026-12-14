import { describe, expect, it } from 'vitest'
import { draftPlaylist } from '../src/index'
import type { PodcastEpisode, PodcastShow, ScoredItem } from '../src/index'

function scoredEpisode(id: string, showId: string, score: number, extra: Partial<PodcastEpisode> = {}): ScoredItem<PodcastEpisode> {
  return {
    item: { id, showId, title: `Title of ${id}`, description: '', ...extra },
    score,
    reasons: [],
  }
}

const shows: Record<string, PodcastShow> = {
  'rss:s1': {
    id: 'rss:s1',
    provider: 'rss',
    title: 'Show One',
    description: '',
    author: 'Author One',
    categories: [],
  },
  'spotify:showx': {
    id: 'spotify:showx',
    provider: 'spotify',
    title: 'Show X',
    description: '',
    categories: [],
  },
}

describe('draftPlaylist', () => {
  it('assembles the top episodes into an m3u draft by default', () => {
    const episodes: ScoredItem<PodcastEpisode>[] = [
      scoredEpisode('ep-mid', 'rss:s1', 0.3, { audioUrl: 'https://cdn.example.com/mid.mp3' }),
      scoredEpisode('ep-low', 'rss:s1', 0.1, { audioUrl: 'https://cdn.example.com/low.mp3' }),
      scoredEpisode('ep-top', 'rss:s1', 0.9, {
        audioUrl: 'https://cdn.example.com/top.mp3',
        imageUrl: 'https://cdn.example.com/top.jpg',
      }),
      scoredEpisode('ep-second', 'rss:s1', 0.7, { audioUrl: 'https://cdn.example.com/second.mp3' }),
      scoredEpisode('ep-third', 'rss:s1', 0.5, { audioUrl: 'https://cdn.example.com/third.mp3' }),
    ]
    const draft = draftPlaylist({ title: 'My Draft', episodes, shows, limit: 3 })

    expect(draft.title).toBe('My Draft')
    expect(draft.providerTarget).toBe('m3u')
    expect(draft.items.map((i) => i.title)).toEqual(['Title of ep-top', 'Title of ep-second', 'Title of ep-third'])
    expect(draft.description).toContain('3')
    expect(Number.isNaN(Date.parse(draft.createdAt))).toBe(false)

    const top = draft.items[0]!
    expect(top.showTitle).toBe('Show One')
    expect(top.audioUrl).toBe('https://cdn.example.com/top.mp3')
    expect(top.imageUrl).toBe('https://cdn.example.com/top.jpg')
    expect(top.spotifyUri).toBeUndefined()
  })

  it('sets spotifyUri for spotify episode ids and the spotify provider target', () => {
    const episodes = [
      scoredEpisode('spotify:episode:1', 'spotify:showx', 0.8, { audioUrl: 'https://p.example.com/1.mp3' }),
      scoredEpisode('spotify:2', 'spotify:showx', 0.7, { audioUrl: 'https://p.example.com/2.mp3' }),
      scoredEpisode('rss:ep2', 'rss:s1', 0.4, { audioUrl: 'https://cdn.example.com/2.mp3' }),
    ]
    const draft = draftPlaylist({ title: 'Spotify Draft', episodes, shows, providerTarget: 'spotify', limit: 5 })
    expect(draft.providerTarget).toBe('spotify')
    expect(draft.items[0]!.spotifyUri).toBe('spotify:episode:1')
    expect(draft.items[0]!.audioUrl).toBe('https://p.example.com/1.mp3')
    expect(draft.items[0]!.showTitle).toBe('Show X')
    // ids without the episode: segment are normalized to spotify:episode:<id>
    expect(draft.items[1]!.spotifyUri).toBe('spotify:episode:2')
    expect(draft.items[2]!.spotifyUri).toBeUndefined()
  })

  it('defaults to limit 10 and accepts providerTarget none', () => {
    const episodes = Array.from({ length: 12 }, (_, i) =>
      scoredEpisode(`ep${i}`, 'rss:s1', 1 - i / 100, { audioUrl: `https://cdn.example.com/${i}.mp3` }),
    )
    const draft = draftPlaylist({ title: 'Long Draft', episodes, shows, providerTarget: 'none' })
    expect(draft.items).toHaveLength(10)
    expect(draft.providerTarget).toBe('none')
  })

  it('accepts a Map of shows', () => {
    const episodes = [scoredEpisode('ep1', 'rss:s1', 0.9, { audioUrl: 'https://cdn.example.com/1.mp3' })]
    const draft = draftPlaylist({ title: 'Map Draft', episodes, shows: new Map(Object.entries(shows)) })
    expect(draft.items[0]!.showTitle).toBe('Show One')
  })
})
