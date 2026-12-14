import { describe, expect, it } from 'vitest'
import { buildM3u, parseM3u } from '../src/index'
import type { PlaylistItem } from '../src/index'

describe('buildM3u', () => {
  it('writes the header, playlist title and EXTINF entries', () => {
    const items: PlaylistItem[] = [
      { title: 'Episode One', author: 'Author One', audioUrl: 'https://cdn.example.com/1.mp3' },
      { title: 'Episode Two', showTitle: 'The Show', spotifyUri: 'spotify:episode:ep2' },
    ]
    const text = buildM3u(items, { title: 'My Playlist' })
    const lines = text.trimEnd().split('\n')
    expect(lines[0]).toBe('#EXTM3U')
    expect(lines[1]).toBe('#PLAYLIST:My Playlist')
    expect(lines[2]).toBe('#EXTINF:-1,Author One - Episode One')
    expect(lines[3]).toBe('https://cdn.example.com/1.mp3')
    expect(lines[4]).toBe('#EXTINF:-1,Episode Two')
    expect(lines[5]).toBe('spotify:episode:ep2')
  })

  it('omits the #PLAYLIST line when no title is given', () => {
    const items: PlaylistItem[] = [{ title: 'Just Title', audioUrl: 'https://cdn.example.com/x.mp3' }]
    const text = buildM3u(items)
    expect(text.startsWith('#EXTM3U\n#EXTINF:-1,Just Title')).toBe(true)
    expect(text).not.toContain('#PLAYLIST:')
  })
})

describe('parseM3u', () => {
  it('round-trips items built by buildM3u', () => {
    const items: PlaylistItem[] = [
      { title: 'Episode One', author: 'Author One', audioUrl: 'https://cdn.example.com/1.mp3' },
      { title: 'Episode Two', spotifyUri: 'spotify:episode:ep2' },
    ]
    const parsed = parseM3u(buildM3u(items, { title: 'Round Trip' }))
    expect(parsed).toEqual([
      { title: 'Episode One', author: 'Author One', audioUrl: 'https://cdn.example.com/1.mp3' },
      { title: 'Episode Two', spotifyUri: 'spotify:episode:ep2' },
    ])
  })

  it('treats a display without " - " as a plain title', () => {
    const text = '#EXTM3U\n#EXTINF:-1,Plain Title\nhttps://cdn.example.com/p.mp3\n'
    const parsed = parseM3u(text)
    expect(parsed).toEqual([{ title: 'Plain Title', audioUrl: 'https://cdn.example.com/p.mp3' }])
  })

  it('ignores comment lines and blank lines', () => {
    const text = '#EXTM3U\n#PLAYLIST:Whatever\n\n#EXTINF:-1,T\nhttps://cdn.example.com/t.mp3\n'
    const parsed = parseM3u(text)
    expect(parsed).toEqual([{ title: 'T', audioUrl: 'https://cdn.example.com/t.mp3' }])
  })
})
