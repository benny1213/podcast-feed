import { describe, expect, it } from 'vitest'
import { apply, Config, inject } from '../index.js'
import { createFakeCtx, getTool } from './helpers/fake-ctx.js'

const TOOL_NAMES = [
  'podcast_scan_memory',
  'podcast_taste',
  'podcast_library_import',
  'podcast_recommend',
  'podcast_playlist_build',
  'podcast_spotify_token',
]

describe('plugin assembly', () => {
  it('registers all six tools with the documented parameter schemas', () => {
    const { ctx, tools } = createFakeCtx()
    apply(ctx)
    expect(tools.map((tool) => tool.name).sort()).toEqual([...TOOL_NAMES].sort())

    const scan = getTool(tools, 'podcast_scan_memory')
    expect(scan.parameters.days).toMatchObject({ type: 'number', default: 14 })
    expect(scan.parameters.maxSessions).toMatchObject({ type: 'number', default: 20 })

    const taste = getTool(tools, 'podcast_taste')
    expect(Object.keys(taste.parameters)).toHaveLength(0)

    const importTool = getTool(tools, 'podcast_library_import')
    expect(importTool.parameters.opmlPath.required).toBe(true)
    expect(importTool.parameters.opmlPath.type).toBe('string')

    const recommend = getTool(tools, 'podcast_recommend')
    expect(recommend.parameters.limit).toMatchObject({ type: 'number', default: 8 })
    expect(recommend.parameters.withEpisodes).toMatchObject({ type: 'boolean', default: true })
    expect(recommend.parameters.mix).toMatchObject({ type: 'string', enum: ['podcast', 'music', 'mixed'], default: 'mixed' })

    const build = getTool(tools, 'podcast_playlist_build')
    expect(build.parameters.target).toMatchObject({ type: 'string', enum: ['m3u', 'spotify'], default: 'm3u' })
    expect(build.parameters.mix).toMatchObject({ type: 'string', enum: ['podcast', 'music', 'mixed'], default: 'mixed' })
    expect(build.parameters.musicQueries).toMatchObject({ type: 'array' })
    expect(build.parameters.limit.default).toBe(10)
    expect(build.parameters.episodeFilter).toMatchObject({ type: 'string', enum: ['audioOnly', 'all'], default: 'audioOnly' })

    const token = getTool(tools, 'podcast_spotify_token')
    expect(token.parameters.action).toMatchObject({ type: 'string', enum: ['set', 'clear', 'status'], required: true })

    for (const tool of tools) {
      expect(tool.host).toBe('bound')
      expect(typeof tool.presentCall).toBe('function')
      expect(typeof tool.presentResult).toBe('function')
      expect(typeof tool.execute).toBe('function')
    }
    const card = scan.presentCall({})
    expect(card.card).toBe('generic')
    expect(card.title).toBe('podcast_scan_memory')
    const resultCard = scan.presentResult({}, { content: [{ type: 'text', text: 'x' }] })
    expect(resultCard.card).toBe('generic')
    expect(resultCard.content).toEqual([{ type: 'text', text: 'x' }])
  })

  it('registers the systemPrompt section with a tool-range order', () => {
    const { ctx, sections } = createFakeCtx()
    apply(ctx)
    const section = sections.find((entry) => entry.name === 'podcast-feed')
    expect(section).toBeDefined()
    expect(section.text).toMatch(/podcast_scan_memory/)
    expect(section.text).toMatch(/podcast_library_import/)
    expect(section.text).toMatch(/podcast_recommend/)
    expect(section.text).toMatch(/podcast_playlist_build/)
    expect(section.text).toMatch(/podcast_spotify_token/)
    expect(section.retirement).toMatch(/no longer available/)
    expect(Number.isFinite(section.order)).toBe(true)
    expect(section.order).toBeGreaterThanOrEqual(1000)
  })

  it('exports Config with the documented defaults', () => {
    expect(Config.parse({})).toEqual({ scanWindowDays: 14, maxRecommend: 8, spotifyProxy: '' })
  })

  it('exports inject including tools and systemPrompt', () => {
    expect(inject).toContain('tools')
    expect(inject).toContain('systemPrompt')
  })
})
