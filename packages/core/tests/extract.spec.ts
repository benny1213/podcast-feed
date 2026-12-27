import { describe, expect, it } from 'vitest'
import { extractTaste, mergeTaste } from '../src/index'
import type { Conversation, TasteProfile } from '../src/index'

const DAY_MS = 24 * 60 * 60 * 1000

function isoAt(msAgo: number): string {
  return new Date(Date.now() - msAgo).toISOString()
}

describe('extractTaste', () => {
  it('weights user messages twice as much as assistant messages', () => {
    const conversations: Conversation[] = [
      { id: 'c1', updatedAt: isoAt(0), messages: [{ role: 'user', text: 'podcast' }] },
      { id: 'c2', updatedAt: isoAt(0), messages: [{ role: 'assistant', text: 'music' }] },
    ]
    const profile = extractTaste(conversations, { windowDays: 14 })
    const podcast = profile.terms.find((t) => t.term === 'podcast')!
    const music = profile.terms.find((t) => t.term === 'music')!
    expect(podcast.weight).toBeCloseTo(2 / 3, 5)
    expect(music.weight).toBeCloseTo(1 / 3, 5)
  })

  it('applies exponential time decay over the window', () => {
    const conversations: Conversation[] = [
      { id: 'fresh', updatedAt: isoAt(0), messages: [{ role: 'user', text: 'freshterm' }] },
      { id: 'stale', updatedAt: isoAt(13 * DAY_MS), messages: [{ role: 'user', text: 'staleterm' }] },
    ]
    const profile = extractTaste(conversations, { windowDays: 14 })
    const fresh = profile.terms.find((t) => t.term === 'freshterm')!
    const stale = profile.terms.find((t) => t.term === 'staleterm')!
    // decay(stale) = exp(-13/14), so the fresh/stale ratio is exp(13/14).
    expect(fresh.weight / stale.weight).toBeCloseTo(Math.exp(13 / 14), 5)
    expect(profile.sourceCount).toBe(2)
  })

  it('filters out conversations outside the window or without messages', () => {
    const conversations: Conversation[] = [
      { id: 'old', updatedAt: isoAt(20 * DAY_MS), messages: [{ role: 'user', text: 'toold' }] },
      { id: 'empty', updatedAt: isoAt(0), messages: [] },
      { id: 'broken', updatedAt: 'not-a-date', messages: [{ role: 'user', text: 'broken' }] },
    ]
    const profile = extractTaste(conversations, { windowDays: 14 })
    expect(profile.terms).toEqual([])
    expect(profile.sourceCount).toBe(0)
  })

  it('normalizes weights so they sum to 1', () => {
    const conversations: Conversation[] = [
      { id: 'c1', updatedAt: isoAt(0), messages: [{ role: 'user', text: 'ai' }] },
      { id: 'c2', updatedAt: isoAt(0), messages: [
        { role: 'user', text: '播客' },
        { role: 'user', text: '播客' },
      ] },
      { id: 'c3', updatedAt: isoAt(0), messages: [{ role: 'user', text: '音乐' }] },
    ]
    const profile = extractTaste(conversations, { windowDays: 14 })
    const sum = profile.terms.reduce((acc, t) => acc + t.weight, 0)
    expect(sum).toBeCloseTo(1, 5)
    // 'ai' appears in one message, '播客' in two -> '播客' outranks 'ai'.
    expect(profile.terms[0]!.term).toBe('播客')
  })

  it('caps the number of terms via maxTerms', () => {
    const conversations: Conversation[] = ['alpha', 'beta', 'gamma', 'delta', 'epsilon'].map((term, i) => ({
      id: `c${i}`,
      updatedAt: isoAt(0),
      messages: [{ role: 'user' as const, text: term }],
    }))
    const profile = extractTaste(conversations, { windowDays: 14, maxTerms: 3 })
    expect(profile.terms).toHaveLength(3)
  })

  it('returns an empty profile for empty input', () => {
    const profile = extractTaste([])
    expect(profile.schemaVersion).toBe(1)
    expect(profile.terms).toEqual([])
    expect(profile.sourceCount).toBe(0)
    expect(profile.windowDays).toBe(14)
    expect(Number.isNaN(Date.parse(profile.updatedAt))).toBe(false)
  })

  it('respects custom windowDays in the result', () => {
    const profile = extractTaste([], { windowDays: 30, maxTerms: 5 })
    expect(profile.windowDays).toBe(30)
  })
})

describe('mergeTaste', () => {
  it('merges per term with weightNext, re-normalizes and takes metadata from next', () => {
    const prev: TasteProfile = {
      schemaVersion: 1,
      updatedAt: '2026-12-01T00:00:00.000Z',
      terms: [
        { term: 'ai', weight: 0.6 },
        { term: '科技', weight: 0.4 },
      ],
      sourceCount: 5,
      windowDays: 14,
    }
    const next: TasteProfile = {
      schemaVersion: 1,
      updatedAt: '2026-12-14T00:00:00.000Z',
      terms: [
        { term: '科技', weight: 0.3 },
        { term: '音乐', weight: 0.7 },
      ],
      sourceCount: 2,
      windowDays: 14,
    }
    const merged = mergeTaste(prev, next)
    // 音乐: 0.7*0.6 = 0.42 | 科技: 0.4*0.4 + 0.3*0.6 = 0.34 | ai: 0.6*0.4 = 0.24
    expect(merged.terms.map((t) => t.term)).toEqual(['音乐', '科技', 'ai'])
    expect(merged.terms[0]!.weight).toBeCloseTo(0.42, 5)
    expect(merged.terms[1]!.weight).toBeCloseTo(0.34, 5)
    expect(merged.terms[2]!.weight).toBeCloseTo(0.24, 5)
    const sum = merged.terms.reduce((acc, t) => acc + t.weight, 0)
    expect(sum).toBeCloseTo(1, 5)
    expect(merged.updatedAt).toBe(next.updatedAt)
    expect(merged.sourceCount).toBe(next.sourceCount)
  })

  it('supports a custom weightNext', () => {
    const prev: TasteProfile = {
      schemaVersion: 1,
      updatedAt: '2026-12-01T00:00:00.000Z',
      terms: [{ term: 'a', weight: 1 }],
      sourceCount: 1,
      windowDays: 14,
    }
    const next: TasteProfile = {
      schemaVersion: 1,
      updatedAt: '2026-12-14T00:00:00.000Z',
      terms: [{ term: 'b', weight: 1 }],
      sourceCount: 1,
      windowDays: 14,
    }
    const merged = mergeTaste(prev, next, 0.8)
    expect(merged.terms.map((t) => t.term)).toEqual(['b', 'a'])
    expect(merged.terms[0]!.weight).toBeCloseTo(0.8, 5)
    expect(merged.terms[1]!.weight).toBeCloseTo(0.2, 5)
  })

  it('caps merged profile terms to maxTerms (default 30) and re-normalizes weights to 1', () => {
    const prevTerms = Array.from({ length: 25 }, (_, i) => ({
      term: `prev_${i}`,
      weight: 1 / 25,
    }))
    const nextTerms = Array.from({ length: 25 }, (_, i) => ({
      term: `next_${i}`,
      weight: 1 / 25,
    }))
    const prev: TasteProfile = {
      schemaVersion: 1,
      updatedAt: '2026-12-01T00:00:00.000Z',
      terms: prevTerms,
      sourceCount: 3,
      windowDays: 14,
    }
    const next: TasteProfile = {
      schemaVersion: 1,
      updatedAt: '2026-12-14T00:00:00.000Z',
      terms: nextTerms,
      sourceCount: 4,
      windowDays: 14,
    }

    const defaultMerged = mergeTaste(prev, next)
    expect(defaultMerged.terms).toHaveLength(30)
    const defaultSum = defaultMerged.terms.reduce((acc, t) => acc + t.weight, 0)
    expect(defaultSum).toBeCloseTo(1, 5)

    const customCapped = mergeTaste(prev, next, 0.6, { maxTerms: 10 })
    expect(customCapped.terms).toHaveLength(10)
    const customSum = customCapped.terms.reduce((acc, t) => acc + t.weight, 0)
    expect(customSum).toBeCloseTo(1, 5)
  })
})
