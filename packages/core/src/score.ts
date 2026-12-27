import type { PodcastEpisode, PodcastShow, ScoredItem, TasteProfile } from './types.js'

/** Field coefficients for shows: title×1.0, description×0.6, author×0.4, categories×0.8. */
const SHOW_FIELD_COEFFS: Array<[key: 'title' | 'description' | 'author' | 'categories', coeff: number]> = [
  ['title', 1.0],
  ['description', 0.6],
  ['author', 0.4],
  ['categories', 0.8],
]

const SHOW_TOTAL_COEFF = SHOW_FIELD_COEFFS.reduce((sum, [, coeff]) => sum + coeff, 0)

/** Field coefficients for episodes: title×1.0, description×0.6, showTitle×0.5. */
const EPISODE_TOTAL_COEFF = 1.0 + 0.6 + 0.5

function getShow(
  shows: Record<string, PodcastShow> | Map<string, PodcastShow>,
  showId: string,
): PodcastShow | undefined {
  return shows instanceof Map ? shows.get(showId) : shows[showId]
}

const SHORT_ASCII_TERM_RE = /^[a-z0-9]{1,2}$/

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

interface PreparedTerm {
  term: string
  weight: number
  match: (lowerField: string) => boolean
}

/**
 * Prepare profile terms once per scoring batch.
 * 1–2 char ASCII alphanumeric terms (e.g. "ai", "go", "ui") require
 * non-ASCII-alphanumeric boundaries so they still match standalone words,
 * punctuated tokens ("AI/ML") and mixed CJK ("生成式AI技术"), without false
 * substring hits inside unrelated English words ("rain", "said", "good").
 */
function prepareTerms(taste: TasteProfile): PreparedTerm[] {
  return taste.terms
    .filter(({ term }) => term.length > 0)
    .map(({ term, weight }) => {
      const lower = term.toLowerCase()
      if (SHORT_ASCII_TERM_RE.test(lower)) {
        const boundaryRe = new RegExp(`(?<![a-z0-9])${escapeRegExp(lower)}(?![a-z0-9])`)
        return { term, weight, match: (lowerField: string) => boundaryRe.test(lowerField) }
      }
      return { term, weight, match: (lowerField: string) => lowerField.includes(lower) }
    })
}

/** Build up to 3 reason strings from matched terms, ordered by weight desc. */
function buildReasons(hits: Map<string, number>): string[] {
  return [...hits.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([term, weight]) => `matches topic "${term}" (weight ${weight.toFixed(2)})`)
}

function sumTermWeights(taste: TasteProfile): number {
  return taste.terms.reduce((sum, term) => sum + term.weight, 0)
}

/**
 * Score a list of shows against a taste profile.
 *
 * For each show, every profile term that matches a field (case-insensitive,
 * with ASCII word boundaries for 1–2 char ASCII terms) contributes
 * `term weight × field coefficient`. Scores are normalized to 0..1 by dividing
 * by the theoretical maximum hits and the result is sorted by score desc.
 */
export function scoreShows(shows: PodcastShow[], taste: TasteProfile): ScoredItem<PodcastShow>[] {
  const denominator = sumTermWeights(taste) * SHOW_TOTAL_COEFF
  const terms = prepareTerms(taste)
  const scored = shows.map((show): ScoredItem<PodcastShow> => {
    if (terms.length === 0 || denominator <= 0) {
      return { item: show, score: 0, reasons: [] }
    }
    const fields: Array<[string, number]> = [
      [show.title.toLowerCase(), 1.0],
      [show.description.toLowerCase(), 0.6],
      [(show.author ?? '').toLowerCase(), 0.4],
      [show.categories.join(' ').toLowerCase(), 0.8],
    ]
    let raw = 0
    const hits = new Map<string, number>()
    for (const { term, weight, match } of terms) {
      for (const [fieldLower, coeff] of fields) {
        if (match(fieldLower)) {
          raw += weight * coeff
          hits.set(term, weight)
        }
      }
    }
    const score = Math.min(1, raw / denominator)
    return { item: show, score, reasons: buildReasons(hits) }
  })
  return scored.sort((a, b) => b.score - a.score)
}

/**
 * Score a list of episodes against a taste profile, using the owning show's
 * title as an extra field. Output is sorted by score desc.
 */
export function scoreEpisodes(
  episodes: PodcastEpisode[],
  shows: Record<string, PodcastShow> | Map<string, PodcastShow>,
  taste: TasteProfile,
): ScoredItem<PodcastEpisode>[] {
  const denominator = sumTermWeights(taste) * EPISODE_TOTAL_COEFF
  const terms = prepareTerms(taste)
  const scored = episodes.map((episode): ScoredItem<PodcastEpisode> => {
    if (terms.length === 0 || denominator <= 0) {
      return { item: episode, score: 0, reasons: [] }
    }
    const showTitle = getShow(shows, episode.showId)?.title ?? ''
    const fields: Array<[string, number]> = [
      [episode.title.toLowerCase(), 1.0],
      [episode.description.toLowerCase(), 0.6],
      [showTitle.toLowerCase(), 0.5],
    ]
    let raw = 0
    const hits = new Map<string, number>()
    for (const { term, weight, match } of terms) {
      for (const [fieldLower, coeff] of fields) {
        if (match(fieldLower)) {
          raw += weight * coeff
          hits.set(term, weight)
        }
      }
    }
    const score = Math.min(1, raw / denominator)
    return { item: episode, score, reasons: buildReasons(hits) }
  })
  return scored.sort((a, b) => b.score - a.score)
}

/**
 * Recommend up to `limit` shows and up to `limit` episodes (default 8 each),
 * both sorted by score desc.
 */
export function recommend(
  shows: PodcastShow[],
  episodes: PodcastEpisode[],
  taste: TasteProfile,
  options: { limit?: number } = {},
): { shows: ScoredItem<PodcastShow>[]; episodes: ScoredItem<PodcastEpisode>[] } {
  const limit = options.limit ?? 8
  const showMap = new Map(shows.map((show) => [show.id, show]))
  return {
    shows: scoreShows(shows, taste).slice(0, limit),
    episodes: scoreEpisodes(episodes, showMap, taste).slice(0, limit),
  }
}
