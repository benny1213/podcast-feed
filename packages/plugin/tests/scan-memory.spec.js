import { describe, expect, it } from 'vitest'
import { apply } from '../index.js'
import { createFakeCtx, getTool, makeExec } from './helpers/fake-ctx.js'
import { makeSessionQuery, sessionSetA, sessionSetB } from './fixtures/sessions.js'

const EXEC = makeExec()

describe('podcast_scan_memory', () => {
  it('builds a taste profile from recent sessions and persists it (memory store)', async () => {
    const { ctx, tools } = createFakeCtx({ services: { sessionQuery: makeSessionQuery(sessionSetA) } })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    const result = await scan.execute({}, EXEC)
    expect(result.error).toBeUndefined()
    expect(result.storage).toBe('memory')
    expect(result.windowDays).toBe(14)
    // 3 recent sessions enter the profile; the 60-day-old one is skipped.
    expect(result.scannedSessions).toBe(3)
    expect(result.skippedSessions).toBeGreaterThanOrEqual(1)
    expect(Array.isArray(result.profile.terms)).toBe(true)
    expect(result.profile.terms.length).toBeGreaterThan(0)
    expect(result.profile.terms.length).toBeLessThanOrEqual(15)
    const terms = result.profile.terms.map((term) => term.term)
    expect(terms).toContain('播客')
    for (const term of result.profile.terms) {
      expect(typeof term.weight).toBe('number')
      expect(term.weight).toBeGreaterThan(0)
      expect(term.weight).toBeLessThanOrEqual(1)
    }
    // The profile is visible to podcast_taste (persisted in the store).
    const taste = getTool(tools, 'podcast_taste')
    const overview = await taste.execute({}, EXEC)
    expect(overview.profile).toBeDefined()
    expect(overview.profile.terms.length).toBeGreaterThan(0)
  })

  it('merges a new scan into the existing profile', async () => {
    const sessionQuery = makeSessionQuery(sessionSetA)
    const { ctx, tools } = createFakeCtx({ services: { sessionQuery } })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    const first = await scan.execute({}, EXEC)
    expect(first.profile.terms.map((term) => term.term)).toContain('播客')
    // Swap the backing sessions and scan again: the merged profile keeps
    // terms from both scans.
    sessionQuery.setCurrent(sessionSetB)
    const second = await scan.execute({}, EXEC)
    const mergedTerms = second.profile.terms.map((term) => term.term)
    expect(mergedTerms).toContain('播客')
    expect(mergedTerms.some((term) => ['量子', '子计', '计算'].includes(term))).toBe(true)
    expect(second.profile.sourceCount).toBe(sessionSetB.sessions.length)
  })

  it('returns a clear error when sessionQuery is unavailable', async () => {
    const { ctx, tools } = createFakeCtx()
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    const result = await scan.execute({}, EXEC)
    expect(result.error).toMatch(/sessionQuery/)
  })

  it('rejects invalid numeric arguments', async () => {
    const { ctx, tools } = createFakeCtx({ services: { sessionQuery: makeSessionQuery(sessionSetA) } })
    apply(ctx)
    const scan = getTool(tools, 'podcast_scan_memory')
    await expect(scan.execute({ days: -3 }, EXEC)).rejects.toThrow()
    await expect(scan.execute({ maxSessions: 0 }, EXEC)).rejects.toThrow()
  })
})
