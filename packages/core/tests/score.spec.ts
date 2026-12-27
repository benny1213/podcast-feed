import { describe, expect, it } from 'vitest'
import { recommend, scoreEpisodes, scoreShows } from '../src/index'
import type { PodcastEpisode, PodcastShow, TasteProfile } from '../src/index'

function makeTaste(terms: Array<[string, number]>): TasteProfile {
  return {
    schemaVersion: 1,
    updatedAt: '2026-12-14T00:00:00.000Z',
    terms: terms.map(([term, weight]) => ({ term, weight })),
    sourceCount: 1,
    windowDays: 14,
  }
}

const taste = makeTaste([
  ['ai', 0.5],
  ['科技', 0.3],
  ['音乐', 0.2],
])

describe('scoreShows', () => {
  const shows: PodcastShow[] = [
    {
      id: 'rss:1',
      provider: 'rss',
      title: 'AI 播客',
      description: '每周讨论科技',
      author: '',
      categories: [],
    },
    {
      id: 'rss:2',
      provider: 'rss',
      title: '晚安电台',
      description: '睡前故事',
      author: '音乐人老张',
      categories: [],
    },
    {
      id: 'rss:3',
      provider: 'rss',
      title: '日常闲聊',
      description: '无关键词',
      author: '',
      categories: ['音乐'],
    },
  ]

  it('applies field coefficients and normalizes by the theoretical max', () => {
    const scored = scoreShows(shows, taste)
    // show1: ai×title(0.5) + 科技×description(0.3*0.6=0.18) = 0.68; 0.68/2.8
    expect(scored[0]!.item.id).toBe('rss:1')
    expect(scored[0]!.score).toBeCloseTo(0.68 / 2.8, 5)
    // show3: 音乐×categories(0.2*0.8=0.16) -> 0.16/2.8
    expect(scored[1]!.item.id).toBe('rss:3')
    expect(scored[1]!.score).toBeCloseTo(0.16 / 2.8, 5)
    // show2: 音乐×author(0.2*0.4=0.08) -> 0.08/2.8
    expect(scored[2]!.item.id).toBe('rss:2')
    expect(scored[2]!.score).toBeCloseTo(0.08 / 2.8, 5)
    // sorted desc
    expect(scored[0]!.score).toBeGreaterThan(scored[1]!.score)
    expect(scored[1]!.score).toBeGreaterThan(scored[2]!.score)
  })

  it('lists matched terms as reasons, ordered by weight desc', () => {
    const scored = scoreShows(shows, taste)
    expect(scored[0]!.reasons).toEqual([
      'matches topic "ai" (weight 0.50)',
      'matches topic "科技" (weight 0.30)',
    ])
  })

  it('matches terms case-insensitively', () => {
    const show: PodcastShow = {
      id: 'x',
      provider: 'rss',
      title: 'AI Weekly',
      description: '',
      categories: [],
    }
    const scored = scoreShows([show], taste)
    expect(scored[0]!.score).toBeCloseTo(0.5 / 2.8, 5)
    expect(scored[0]!.reasons).toEqual(['matches topic "ai" (weight 0.50)'])
  })

  it('caps reasons at 3 entries', () => {
    const manyTerms = makeTaste([
      ['alpha', 0.4],
      ['beta', 0.3],
      ['gamma', 0.2],
      ['delta', 0.1],
    ])
    const show: PodcastShow = {
      id: 'x',
      provider: 'rss',
      title: 'alpha beta gamma delta',
      description: '',
      categories: [],
    }
    const scored = scoreShows([show], manyTerms)
    expect(scored[0]!.reasons).toHaveLength(3)
    expect(scored[0]!.reasons[0]).toBe('matches topic "alpha" (weight 0.40)')
  })

  it('returns zero scores and empty reasons for an empty taste', () => {
    const scored = scoreShows(shows, makeTaste([]))
    expect(scored.every((s) => s.score === 0)).toBe(true)
    expect(scored.every((s) => s.reasons.length === 0)).toBe(true)
  })

  it('prevents 1-2 char ASCII terms like "ai" or "go" from false-matching inside unrelated English words while keeping mixed CJK and punctuated hits', () => {
    const shortTaste = makeTaste([
      ['ai', 0.6],
      ['go', 0.4],
    ])
    const candidates: PodcastShow[] = [
      {
        id: 'false-positive',
        provider: 'rss',
        title: 'Daily Rain & Good Morning',
        description: 'We said wait again before going home via email',
        categories: ['lifestyle'],
      },
      {
        id: 'true-cjk-punct',
        provider: 'rss',
        title: '生成式AI技术与Go语言实战',
        description: 'Deep dive into (AI/ML) and Go-based services',
        categories: [],
      },
    ]
    const scored = scoreShows(candidates, shortTaste)
    expect(scored[0]!.item.id).toBe('true-cjk-punct')
    expect(scored[0]!.score).toBeGreaterThan(0)
    expect(scored[0]!.reasons).toEqual([
      'matches topic "ai" (weight 0.60)',
      'matches topic "go" (weight 0.40)',
    ])
    expect(scored[1]!.item.id).toBe('false-positive')
    expect(scored[1]!.score).toBe(0)
    expect(scored[1]!.reasons).toEqual([])
  })
})

describe('scoreEpisodes', () => {
  const shows: Record<string, PodcastShow> = {
    'rss:1': {
      id: 'rss:1',
      provider: 'rss',
      title: '科技前沿',
      description: '',
      categories: [],
    },
  }
  const episodes: PodcastEpisode[] = [
    {
      id: 'ep1',
      showId: 'rss:1',
      title: '音乐特辑',
      description: '聊聊 ai 的未来',
    },
    {
      id: 'ep2',
      showId: 'missing-show',
      title: '未知节目',
      description: '没有命中任何词',
    },
  ]

  it('scores title, description and show title with their coefficients', () => {
    const scored = scoreEpisodes(episodes, shows, taste)
    // ep1: 音乐×title(0.2) + ai×description(0.5*0.6=0.3) + 科技×showTitle(0.3*0.5=0.15) = 0.65; /2.1
    expect(scored[0]!.item.id).toBe('ep1')
    expect(scored[0]!.score).toBeCloseTo(0.65 / 2.1, 5)
    expect(scored[0]!.reasons).toEqual([
      'matches topic "ai" (weight 0.50)',
      'matches topic "科技" (weight 0.30)',
      'matches topic "音乐" (weight 0.20)',
    ])
    expect(scored[1]!.item.id).toBe('ep2')
    expect(scored[1]!.score).toBe(0)
    expect(scored[1]!.reasons).toEqual([])
  })

  it('accepts a Map of shows as well', () => {
    const showMap = new Map(Object.entries(shows))
    const scored = scoreEpisodes(episodes, showMap, taste)
    expect(scored[0]!.score).toBeCloseTo(0.65 / 2.1, 5)
  })
})

describe('recommend', () => {
  const taste = makeTaste([['ai', 1]])
  const shows: PodcastShow[] = Array.from({ length: 10 }, (_, i) => ({
    id: `rss:${i}`,
    provider: 'rss' as const,
    title: i % 2 === 0 ? 'ai show' : 'other show',
    description: '',
    categories: [],
  }))
  const episodes: PodcastEpisode[] = Array.from({ length: 10 }, (_, i) => ({
    id: `ep${i}`,
    showId: 'rss:0',
    title: i % 2 === 0 ? 'ai episode' : 'other episode',
    description: '',
  }))

  it('truncates shows and episodes to the default limit of 8, sorted desc', () => {
    const result = recommend(shows, episodes, taste)
    expect(result.shows).toHaveLength(8)
    expect(result.episodes).toHaveLength(8)
    expect(result.shows[0]!.score).toBeGreaterThan(0)
    for (let i = 1; i < result.shows.length; i++) {
      expect(result.shows[i - 1]!.score).toBeGreaterThanOrEqual(result.shows[i]!.score)
    }
    for (let i = 1; i < result.episodes.length; i++) {
      expect(result.episodes[i - 1]!.score).toBeGreaterThanOrEqual(result.episodes[i]!.score)
    }
  })

  it('respects a custom limit', () => {
    const result = recommend(shows, episodes, taste, { limit: 3 })
    expect(result.shows).toHaveLength(3)
    expect(result.episodes).toHaveLength(3)
  })
})
