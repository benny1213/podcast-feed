/**
 * Shared recommendation pipeline: library → scoreShows → RSS fetch (top
 * feeds, failures tolerated and annotated) → scoreEpisodes. Used by
 * podcast_recommend and podcast_playlist_build.
 * @module
 */
import { fetchRss } from './util.js'

export async function runRecommendation({
  core,
  store,
  fetchImpl,
  limit,
  withEpisodes = true,
  episodeFilter = 'all',
}) {
  const taste = store.get('taste', 'profile')
  if (taste === undefined || !Array.isArray(taste.terms) || taste.terms.length === 0) {
    return { ok: false, error: 'No taste profile yet: run podcast_scan_memory first to learn taste from recent conversations.' }
  }
  const showEntries = await store.entries('shows')
  const shows = showEntries
    .map(([, show]) => show)
    .filter((show) => show !== null && typeof show === 'object' && typeof show.id === 'string')
  if (shows.length === 0) {
    return { ok: false, error: 'The library is empty: run podcast_library_import with a Xiaoyuzhou OPML export first.' }
  }
  const showsMap = new Map(shows.map((show) => [show.id, show]))
  const scoredShows = core.scoreShows(shows, taste)
  const topShows = scoredShows.slice(0, limit)
  const failedFeeds = []
  let episodes = []
  if (withEpisodes) {
    const feedShows = topShows
      .filter((scored) => typeof scored.item?.feedUrl === 'string' && scored.item.feedUrl !== '')
      .slice(0, 5)
    const settled = await Promise.allSettled(feedShows.map(async (scored) => {
      const xml = await fetchRss(scored.item.feedUrl, fetchImpl)
      return core.parseRss(xml).episodes.map((episode, index) => ({
        id: `${scored.item.id}#${index}`,
        showId: scored.item.id,
        title: episode.title,
        description: episode.description ?? '',
        audioUrl: episode.audioUrl,
        publishedAt: episode.publishedAt,
        durationSec: episode.durationSec,
        imageUrl: episode.imageUrl ?? scored.item.imageUrl,
      }))
    }))
    settled.forEach((result, index) => {
      if (result.status === 'fulfilled') episodes.push(...result.value)
      else failedFeeds.push({ feedUrl: feedShows[index].item.feedUrl, error: String(result.reason?.message ?? result.reason) })
    })
  }
  if (episodeFilter === 'audioOnly') {
    episodes = episodes.filter((episode) => typeof episode.audioUrl === 'string' && episode.audioUrl !== '')
  }
  const scoredEpisodes = core.scoreEpisodes(episodes, showsMap, taste)
  return { ok: true, taste, shows, showsMap, scoredShows, scoredEpisodes, failedFeeds }
}
