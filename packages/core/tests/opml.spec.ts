import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildOpml, parseOpml, xiaoyuzhouImportOpml } from '../src/index'
import type { OpmlOutline } from '../src/index'

function loadFixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
}

describe('parseOpml', () => {
  it('parses the Xiaoyuzhou-style fixture, including nested outlines', () => {
    const parsed = parseOpml(loadFixture('xiaoyuzhou.opml'))
    expect(parsed.title).toBe('小宇宙订阅导出')
    expect(parsed.shows).toEqual([
      { title: '虚构电台', feedUrl: 'https://feeds.example.com/fictional-radio.xml' },
      { title: '深夜技术播客', feedUrl: 'https://feeds.example.com/midnight-tech.xml' },
      { title: 'AI 快讯', feedUrl: 'https://feeds.example.com/ai-news.xml' },
    ])
  })

  it('returns no title when the head has none', () => {
    const xml = '<opml version="2.0"><body><outline text="A" xmlUrl="https://a.example.com/feed"/></body></opml>'
    const parsed = parseOpml(xml)
    expect(parsed.title).toBeUndefined()
    expect(parsed.shows).toEqual([{ title: 'A', feedUrl: 'https://a.example.com/feed' }])
  })

  it('tolerates lowercase xmlurl and uppercase TEXT attributes from third-party exporters', () => {
    const xml = '<opml version="2.0"><head><title type="text">Mixed Case</title></head><body><outline TEXT="Indie Cast" xmlurl="https://indie.example.com/rss"/></body></opml>'
    const parsed = parseOpml(xml)
    expect(parsed.title).toBe('Mixed Case')
    expect(parsed.shows).toEqual([{ title: 'Indie Cast', feedUrl: 'https://indie.example.com/rss' }])
  })
})

describe('buildOpml', () => {
  it('produces a standard OPML 2.0 document', () => {
    const shows: OpmlOutline[] = [
      { title: 'Show One', feedUrl: 'https://feeds.example.com/one.xml' },
      { title: 'Show & Two <Radio>', feedUrl: 'https://feeds.example.com/two.xml?a=1&b=2' },
    ]
    const xml = buildOpml(shows, { title: 'My Subscriptions' })
    expect(xml).toContain('<?xml version="1.0" encoding="UTF-8"?>')
    expect(xml).toContain('<opml version="2.0">')
    expect(xml).toContain('<title>My Subscriptions</title>')
    expect(xml).toContain('<dateCreated>')
    expect(xml).toContain('type="rss"')
    expect(xml).toContain('text="Show One" xmlUrl="https://feeds.example.com/one.xml"')
    expect(xml).toContain('Show &amp; Two &lt;Radio&gt;')
  })

  it('round-trips through parseOpml', () => {
    const shows: OpmlOutline[] = [
      { title: 'Show One', feedUrl: 'https://feeds.example.com/one.xml' },
      { title: 'Show & Two', feedUrl: 'https://feeds.example.com/two.xml?a=1&b=2' },
    ]
    const parsed = parseOpml(buildOpml(shows, { title: 'Round Trip' }))
    expect(parsed.title).toBe('Round Trip')
    expect(parsed.shows).toEqual(shows)
  })
})

describe('xiaoyuzhouImportOpml', () => {
  it('builds a xiaoyuzhou library from the OPML export', () => {
    const library = xiaoyuzhouImportOpml(loadFixture('xiaoyuzhou.opml'))
    expect(library.shows).toHaveLength(3)
    expect(library.shows[0]).toMatchObject({
      id: 'https://feeds.example.com/fictional-radio.xml',
      provider: 'xiaoyuzhou',
      title: '虚构电台',
      feedUrl: 'https://feeds.example.com/fictional-radio.xml',
      categories: [],
    })
    expect(Number.isNaN(Date.parse(library.importedAt))).toBe(false)
  })
})
