import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { parseRss } from '../src/index'

function loadFixture(name: string): string {
  return readFileSync(new URL(`./fixtures/${name}`, import.meta.url), 'utf8')
}

describe('parseRss', () => {
  const feed = parseRss(loadFixture('feed.rss'))

  it('parses channel title, description and cover image (itunes preferred)', () => {
    expect(feed.title).toBe('虚构电台')
    expect(feed.description).toContain('虚构的播客')
    expect(feed.imageUrl).toBe('https://cdn.example.com/covers/fictional-radio.jpg')
  })

  it('parses episodes with enclosure, pubDate and itunes:duration', () => {
    expect(feed.episodes).toHaveLength(3)

    const first = feed.episodes[0]!
    expect(first.title).toBe('第一集：欢迎来到虚构电台')
    expect(first.description).toContain('尖括号')
    expect(first.audioUrl).toBe('https://cdn.example.com/episodes/ep1.mp3')
    expect(first.publishedAt).toBe('2026-12-01T08:00:00.000Z')
    expect(first.durationSec).toBe(45 * 60 + 30)

    const second = feed.episodes[1]!
    expect(second.publishedAt).toBe('2026-12-08T09:30:00.000Z')
    expect(second.durationSec).toBe(3720)
  })

  it('parses HH:MM:SS durations and tolerates missing fields', () => {
    const third = feed.episodes[2]!
    expect(third.durationSec).toBe(1 * 3600 + 2 * 60 + 30)
    expect(third.audioUrl).toBeUndefined()
    // Unparseable pubDate falls back to the raw value.
    expect(third.publishedAt).toBe('not-a-valid-date')
  })

  it('handles attributed text nodes, itunes:summary fallbacks, episode images and multi-enclosure audio preference', () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title type="text">Attributed Show</title>
    <itunes:summary>Fallback channel summary</itunes:summary>
    <item>
      <title type="text">Episode With Attributes</title>
      <itunes:summary>Summary when description is absent</itunes:summary>
      <itunes:duration unit="seconds">1845</itunes:duration>
      <itunes:image href="https://cdn.example.com/episodes/ep-cover.jpg"/>
      <enclosure url="https://cdn.example.com/episodes/transcript.pdf" type="application/pdf"/>
      <enclosure url="https://cdn.example.com/episodes/audio.m4a" type="audio/mp4"/>
    </item>
    <item>
      <title>Content Encoded Episode</title>
      <content:encoded><![CDATA[<p>Rich HTML notes</p>]]></content:encoded>
    </item>
  </channel>
</rss>`
    const parsed = parseRss(xml)
    expect(parsed.title).toBe('Attributed Show')
    expect(parsed.description).toBe('Fallback channel summary')
    expect(parsed.episodes).toHaveLength(2)
    expect(parsed.episodes[0]).toMatchObject({
      title: 'Episode With Attributes',
      description: 'Summary when description is absent',
      durationSec: 1845,
      imageUrl: 'https://cdn.example.com/episodes/ep-cover.jpg',
      audioUrl: 'https://cdn.example.com/episodes/audio.m4a',
    })
    expect(parsed.episodes[1]?.description).toBe('<p>Rich HTML notes</p>')
  })
})
