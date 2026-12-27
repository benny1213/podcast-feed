/**
 * Shared recommendation pipeline: library → scoreShows → RSS fetch (top
 * feeds, failures tolerated and annotated) → scoreEpisodes. Used by
 * podcast_recommend and podcast_playlist_build.
 *
 * When the library is empty but a Spotify token is stored, the Spotify-only
 * path {@link runSpotifySearch} searches Spotify directly with taste-derived
 * queries instead.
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
  const taste = await store.get('taste', 'profile')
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

/** Build up to `max` Spotify search queries from the strongest taste terms. */
export function tasteQueries(taste, max = 3) {
  const terms = (taste?.terms ?? []).slice(0, 6).map((term) => term.term)
  if (terms.length === 0) return []
  const queries = []
  if (terms.length >= 4) queries.push(terms.slice(0, 4).join(' '))
  if (terms.length >= 2) queries.push(terms.slice(0, 2).join(' '))
  queries.push(terms[0])
  return [...new Set(queries)].slice(0, max)
}

function spotifyErrorText(error) {
  return String(error?.message ?? error)
}

/**
 * Spotify-only recommendation: search Spotify shows and episodes with
 * taste-derived queries and score the results against the taste profile.
 * Requires a token stored via podcast_spotify_token. Failures per query are
 * annotated instead of aborting the whole pipeline.
 */
export async function runSpotifySearch({
  core,
  services,
  spotifyKey,
  fetchImpl,
  taste,
  limit,
  queries: queriesOverride,
}) {
  const credentials = services.credentials
  if (credentials === undefined) {
    return { ok: false, error: 'credential service is not available in this composition, so Spotify cannot be searched.' }
  }
  let record
  try {
    record = await credentials.readRecord(spotifyKey)
  } catch (error) {
    return { ok: false, error: `failed to read the Spotify credential: ${spotifyErrorText(error)}` }
  }
  const token = record?.payload?.accessToken
  if (typeof token !== 'string' || token === '') {
    return { ok: false, error: 'no Spotify token stored: run podcast_spotify_token with action "set" first (create an app on the Spotify Developer Dashboard to obtain an access token).' }
  }
  const override = Array.isArray(queriesOverride)
    ? queriesOverride.map((query) => String(query).trim()).filter((query) => query !== '').slice(0, 4)
    : []
  const queries = override.length > 0 ? [...new Set(override)] : tasteQueries(taste)
  if (queries.length === 0) {
    return { ok: false, error: 'no taste terms to search for yet: run podcast_scan_memory first.' }
  }
  const api = new core.SpotifyApi(
    () => credentials.readRecord(spotifyKey).then((current) => ({ accessToken: current?.payload?.accessToken })),
    fetchImpl,
  )
  const showById = new Map()
  const episodeById = new Map()
  const failedFeeds = []
  for (const query of queries) {
    // Proxy legs and Spotify search can fail transiently; retry each query
    // pair a few times with a small backoff before annotating the failure.
    let lastError
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const [shows, episodes] = await Promise.all([
          api.searchShows(query, 3),
          api.searchEpisodes(query, 6),
        ])
        for (const show of shows) showById.set(show.id, show)
        for (const episode of episodes) episodeById.set(episode.id, episode)
        lastError = undefined
        break
      } catch (error) {
        lastError = error
        await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)))
      }
    }
    if (lastError !== undefined) {
      failedFeeds.push({ feedUrl: `spotify query "${query}"`, error: spotifyErrorText(lastError) })
    }
  }
  if (showById.size === 0 && episodeById.size === 0 && failedFeeds.length > 0) {
    return { ok: false, error: `Spotify search failed for every query: ${failedFeeds.map((failure) => failure.error).join('; ')}` }
  }
  const shows = [...showById.values()]
  const episodes = [...episodeById.values()]
  const showsMap = new Map(shows.map((show) => [show.id, show]))
  for (const episode of episodes) {
    if (!showsMap.has(episode.showId)) {
      showsMap.set(episode.showId, {
        id: episode.showId,
        provider: 'spotify',
        // Empty title: Spotify search leaves some episodes without show
        // metadata; consumers render the episode title alone then.
        title: '',
        description: '',
        categories: [],
      })
    }
  }
  const scoredShows = core.scoreShows(shows, taste)
  const scoredEpisodes = core.scoreEpisodes(episodes, showsMap, taste)
  return {
    ok: true,
    mode: 'spotify-search',
    taste,
    shows,
    showsMap,
    scoredShows,
    scoredEpisodes,
    failedFeeds,
    queries,
  }
}

/** Shape a music track like an episode so the shared taste scorer can rank it. */
function trackAsEpisode(track) {
  return {
    id: track.id,
    showId: `music:${track.artist || 'unknown'}`,
    title: track.title,
    description: [track.artist, track.album].filter((part) => typeof part === 'string' && part !== '').join(' '),
  }
}

function trackShowsMap(tracks) {
  const showsMap = new Map()
  for (const track of tracks) {
    const showId = `music:${track.artist || 'unknown'}`
    if (!showsMap.has(showId)) {
      showsMap.set(showId, {
        id: showId,
        provider: 'spotify',
        title: track.artist || '',
        description: '',
        categories: [],
      })
    }
  }
  return showsMap
}

/**
 * Music-only search: find Spotify tracks with taste-derived queries (or an
 * explicit `queries` override), score them against the taste profile, and
 * return the ranked list. Mirrors {@link runSpotifySearch} with
 * `searchTracks` and the same retry/backoff behaviour.
 */
export async function runSpotifyMusicSearch({
  core,
  services,
  spotifyKey,
  fetchImpl,
  taste,
  limit,
  queries: queriesOverride,
}) {
  const credentials = services.credentials
  if (credentials === undefined) {
    return { ok: false, error: 'credential service is not available in this composition, so Spotify cannot be searched.' }
  }
  let record
  try {
    record = await credentials.readRecord(spotifyKey)
  } catch (error) {
    return { ok: false, error: `failed to read the Spotify credential: ${spotifyErrorText(error)}` }
  }
  const token = record?.payload?.accessToken
  if (typeof token !== 'string' || token === '') {
    return { ok: false, error: 'no Spotify token stored: run podcast_spotify_token with action "set" first (create an app on the Spotify Developer Dashboard to obtain an access token).' }
  }
  const override = Array.isArray(queriesOverride)
    ? queriesOverride.map((query) => String(query).trim()).filter((query) => query !== '').slice(0, 4)
    : []
  const queries = override.length > 0 ? [...new Set(override)] : tasteQueries(taste)
  if (queries.length === 0) {
    return { ok: false, error: 'no taste terms to search for yet: run podcast_scan_memory first.' }
  }
  const api = new core.SpotifyApi(
    () => credentials.readRecord(spotifyKey).then((current) => ({ accessToken: current?.payload?.accessToken })),
    fetchImpl,
  )
  const trackById = new Map()
  const failedFeeds = []
  for (const query of queries) {
    let lastError
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const tracks = await api.searchTracks(query, 10)
        for (const track of tracks) trackById.set(track.id, track)
        lastError = undefined
        break
      } catch (error) {
        lastError = error
        await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)))
      }
    }
    if (lastError !== undefined) {
      failedFeeds.push({ feedUrl: `spotify music query "${query}"`, error: spotifyErrorText(lastError) })
    }
  }
  const tracks = [...trackById.values()]
  if (tracks.length === 0 && failedFeeds.length > 0) {
    return { ok: false, error: `Spotify music search failed for every query: ${failedFeeds.map((failure) => failure.error).join('; ')}` }
  }
  const pseudoEpisodes = tracks.map(trackAsEpisode)
  const showsMap = trackShowsMap(tracks)
  const scoredEpisodes = core.scoreEpisodes(pseudoEpisodes, showsMap, taste)
  const scoredTracks = scoredEpisodes
    .map((scored) => {
      const track = trackById.get(scored.item.id)
      return track === undefined
        ? undefined
        : { track, score: scored.score, reasons: scored.reasons }
    })
    .filter((entry) => entry !== undefined)
  return {
    ok: true,
    mode: 'spotify-music-search',
    taste,
    tracks,
    scoredTracks,
    failedFeeds,
    queries,
  }
}
