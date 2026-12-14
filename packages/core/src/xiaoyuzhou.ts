import { parseOpml } from './opml.js'
import type { PodcastShow, XiaoyuzhouLibrary } from './types.js'

/**
 * Build a subscription library from an OPML export of the Xiaoyuzhou app.
 * Purely offline: no public Xiaoyuzhou API is used; RSS fetching is left to
 * the plugin layer via parseRss.
 */
export function xiaoyuzhouImportOpml(opmlXml: string): XiaoyuzhouLibrary {
  const parsed = parseOpml(opmlXml)
  const shows: PodcastShow[] = parsed.shows.map((outline): PodcastShow => ({
    id: outline.feedUrl || `xiaoyuzhou:${outline.title}`,
    provider: 'xiaoyuzhou',
    title: outline.title,
    description: '',
    ...(outline.feedUrl ? { feedUrl: outline.feedUrl } : {}),
    categories: [],
  }))
  return { shows, importedAt: new Date().toISOString() }
}
