/**
 * podcast_playlist_build: build a playlist from the recommendation pipeline —
 * an M3U file inside the session working directory, or a Spotify playlist
 * (episodes are matched against Spotify search; requires a stored token).
 * The `mix` parameter selects podcast episodes only, music tracks only, or
 * an interleaved mix of both (default).
 * @module
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { runRecommendation, runSpotifySearch, runSpotifyMusicSearch } from '../pipeline.js'
import { resolveSessionCwd, resolveInsideCwd, presentCall, presentResult, textBlock, localDate } from '../util.js'

/** Read the current token for each Spotify call, so a refreshed grant is used. */
async function readSpotifyToken(credentials, spotifyKey) {
  const record = await credentials.readRecord(spotifyKey)
  return { accessToken: record?.payload?.accessToken }
}

/** One-line playlist description derived from the taste profile. */
function buildDescription(taste, mix) {
  const terms = (taste?.terms ?? []).slice(0, 5).map((term) => term.term).join(', ')
  const mixLabel = mix === 'podcast' ? 'podcast' : mix === 'music' ? 'music' : 'mixed podcasts + music'
  const base = terms
    ? `Podcast Feed ${mixLabel} playlist based on recent conversation topics: ${terms}.`
    : `Podcast Feed ${mixLabel} playlist based on your recent conversations.`
  return base
}

function errorText(error) {
  return String(error?.message ?? error)
}

/** Normalize a Spotify track id into a playable track URI. */
function spotifyTrackUri(id) {
  if (typeof id !== 'string' || id === '') return undefined
  if (id.startsWith('spotify:track:')) return id
  if (id.startsWith('spotify:')) return `spotify:track:${id.slice('spotify:'.length)}`
  return `spotify:track:${id}`
}

/**
 * Interleave episodes and tracks (episode first), backfilling with the
 * remaining items of either kind until `limit` entries exist.
 */
function combineMix(episodes, tracks, mix, limit) {
  const episodeBudget = mix === 'music' ? 0 : mix === 'podcast' ? limit : Math.ceil(limit / 2)
  const trackBudget = mix === 'podcast' ? 0 : mix === 'music' ? limit : Math.floor(limit / 2)
  const eps = episodes.slice(0, episodeBudget)
  const trs = tracks.slice(0, trackBudget)
  const items = []
  if (mix === 'podcast') {
    items.push(...eps.map((entry) => ({ kind: 'episode', ...entry })))
  } else if (mix === 'music') {
    items.push(...trs.map((entry) => ({ kind: 'track', ...entry })))
  } else {
    for (let i = 0; i < Math.max(eps.length, trs.length); i++) {
      if (i < eps.length) items.push({ kind: 'episode', ...eps[i] })
      if (i < trs.length) items.push({ kind: 'track', ...trs[i] })
    }
    // Backfill short lists with the other kind.
    for (const entry of episodes.slice(episodeBudget)) {
      if (items.length >= limit) break
      items.push({ kind: 'episode', ...entry })
    }
    for (const entry of tracks.slice(trackBudget)) {
      if (items.length >= limit) break
      items.push({ kind: 'track', ...entry })
    }
  }
  return items.slice(0, limit)
}

/**
 * Create a Spotify playlist from a recommendation pipeline result and add the
 * matched items. Episodes that already carry a Spotify id
 * (`spotify:episode:…`, e.g. from the spotify-search pipeline) are added
 * directly; library episodes are matched against Spotify search by title.
 * With `mix` including music, taste-derived queries (or an explicit override)
 * fetch music tracks that are interleaved with the episodes.
 */
async function buildSpotifyPlaylist({ core, services, spotifyKey, fetchImpl, name, limit, pipeline, mix, musicQueries, podcastError }) {
  const credentials = services.credentials
  if (credentials === undefined) {
    return { error: 'credential service is not available in this composition, so Spotify playlists cannot be created.' }
  }
  let record
  try {
    record = await credentials.readRecord(spotifyKey)
  } catch (error) {
    return { error: `failed to read the Spotify credential: ${errorText(error)}` }
  }
  const token = record?.payload?.accessToken
  if (typeof token !== 'string' || token === '') {
    return {
      error: 'no Spotify token stored: run podcast_spotify_token with action "set" first '
        + '(create an app on the Spotify Developer Dashboard to obtain an access token).',
    }
  }
  const api = new core.SpotifyApi(() => readSpotifyToken(credentials, spotifyKey), fetchImpl)
  let me
  try {
    me = await api.me()
  } catch (error) {
    return { error: `Spotify me() failed: ${errorText(error)}` }
  }

  // Episodes (skipped entirely when mix === 'music').
  const episodeEntries = []
  const skippedEpisodes = []
  if (mix !== 'music') {
    for (const scored of pipeline.scoredEpisodes.slice(0, limit)) {
      if (typeof scored.item?.id === 'string' && scored.item.id.startsWith('spotify:')) {
        episodeEntries.push({ uri: spotifyEpisodeUri(scored.item.id), title: scored.item.title })
        continue
      }
      try {
        const hits = await api.searchEpisodes(scored.item.title, 1)
        const hit = hits[0]
        if (hit !== undefined) {
          episodeEntries.push({ uri: spotifyEpisodeUri(hit.id), title: hit.title })
        } else {
          skippedEpisodes.push(scored.item.title)
        }
      } catch (error) {
        skippedEpisodes.push(`${scored.item.title} (${errorText(error)})`)
      }
    }
  }

  // Music (skipped entirely when mix === 'podcast').
  const trackEntries = []
  let musicError
  if (mix !== 'podcast') {
    const music = await runSpotifyMusicSearch({
      core,
      services,
      spotifyKey,
      fetchImpl,
      taste: pipeline.taste,
      limit,
      queries: musicQueries,
    })
    if (music.ok) {
      for (const scored of music.scoredTracks) {
        const uri = spotifyTrackUri(scored.track.id)
        if (uri !== undefined) trackEntries.push({ uri, title: `${scored.track.title} — ${scored.track.artist}` })
      }
    } else {
      musicError = music.error
    }
  }

  if (episodeEntries.length === 0 && trackEntries.length === 0) {
    const detail = musicError !== undefined ? `music search failed too: ${musicError}` : ''
    return { error: `no playable items were found for the requested mix${detail ? ` (${detail})` : ''}; nothing was added to the playlist.` }
  }

  // Degradation notes: one side of the mix failed but the other succeeded.
  const notes = []
  if (podcastError !== undefined && episodeEntries.length === 0 && trackEntries.length > 0) {
    notes.push(`podcast search failed (${podcastError}); the playlist holds music only.`)
  }
  if (musicError !== undefined && trackEntries.length === 0 && episodeEntries.length > 0) {
    notes.push(`music search failed (${musicError}); the playlist holds episodes only.`)
  }

  let created
  try {
    created = await api.createPlaylist(me.id, name, buildDescription(pipeline.taste, mix))
  } catch (error) {
    return { error: `Spotify createPlaylist failed: ${errorText(error)}` }
  }

  const items = combineMix(episodeEntries, trackEntries, mix, limit)
  const uris = items.map((item) => item.uri).filter((uri) => typeof uri === 'string' && uri !== '')
  if (uris.length === 0) {
    return { error: 'the matched items produced no Spotify URIs; nothing was added to the playlist.' }
  }
  try {
    await api.addEpisodes(created.id, uris)
  } catch (error) {
    return { error: `Spotify addEpisodes failed: ${errorText(error)}` }
  }
  return {
    playlistId: created.id,
    externalUrl: created.externalUrl,
    itemCount: uris.length,
    episodeCount: items.filter((item) => item.kind === 'episode').length,
    trackCount: items.filter((item) => item.kind === 'track').length,
    mix,
    title: name,
    skippedEpisodes,
    ...notes.length > 0 ? { note: notes.join(' ') } : {},
  }
}

/**
 * Normalize a draft item's spotify URI into a valid episode URI
 * (`spotify:episode:<id>` per the core contract). Some core builds emit the
 * raw `spotify:<id>` search id; Spotify's addEpisodes endpoint needs the
 * full `spotify:episode:` form.
 */
function spotifyEpisodeUri(uri) {
  if (typeof uri !== 'string' || uri === '') return undefined
  if (uri.startsWith('spotify:episode:')) return uri
  if (uri.startsWith('spotify:')) return `spotify:episode:${uri.slice('spotify:'.length)}`
  return uri
}

export function createPlaylistBuildTool(deps) {
  const { core, services, store, spotifyKey, fetchImpl } = deps
  return defineTool({
    name: 'podcast_playlist_build',
    description: 'Build a playlist from the recommendation pipeline. target "m3u" writes an M3U file inside the session working directory; target "spotify" matches the recommended episodes on Spotify and adds them to a new playlist (requires a token stored via podcast_spotify_token). With an empty library, Spotify results are searched directly with taste-derived queries. mix selects podcast episodes only, music tracks only, or an interleaved mix (default mixed).',
    parameters: {
      name: {
        type: 'string',
        description: 'Playlist title. Defaults to "Podcast feed · <YYYY-MM-DD>".',
      },
      target: {
        type: 'string',
        enum: ['m3u', 'spotify'],
        default: 'm3u',
        description: 'Where to produce the playlist. Default m3u.',
      },
      mix: {
        type: 'string',
        enum: ['podcast', 'music', 'mixed'],
        default: 'mixed',
        description: 'Content mix: podcast (episodes only), music (tracks only), or mixed (interleaved episodes and tracks). Default mixed; use it when the user does not specify. M3U files can only hold podcast episodes.',
      },
      limit: {
        type: 'number',
        default: 10,
        description: 'Maximum number of items in the playlist. Default 10.',
      },
      episodeFilter: {
        type: 'string',
        enum: ['audioOnly', 'all'],
        default: 'audioOnly',
        description: 'audioOnly keeps only episodes with a playable audio URL. Default audioOnly.',
      },
      path: {
        type: 'string',
        description: 'Output path for target "m3u"; must stay inside the session working directory. Defaults to <cwd>/podcast-feed-<date>.m3u.',
      },
      queries: {
        type: 'array',
        description: 'Optional explicit Spotify search queries when the library is empty (target spotify); up to 4. When omitted, queries are derived from the strongest taste terms.',
      },
      musicQueries: {
        type: 'array',
        description: 'Optional explicit Spotify track-search queries (target spotify, mix "music" or "mixed"); up to 4. When omitted, `queries` are used for music too.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          filePath: { type: 'string', description: 'Written M3U file (target m3u).' },
          playlistId: { type: 'string', description: 'Created Spotify playlist id (target spotify).' },
          externalUrl: { type: 'string', description: 'Spotify playlist URL (target spotify).' },
          itemCount: { type: 'integer', description: 'Number of items in the playlist.' },
          episodeCount: { type: 'integer', description: 'Number of podcast episodes (target spotify).' },
          trackCount: { type: 'integer', description: 'Number of music tracks (target spotify).' },
          mix: { type: 'string', description: 'The content mix that was used.' },
          title: { type: 'string', description: 'Playlist title.' },
          note: { type: 'string', description: 'Optional degradation note.' },
          skippedEpisodes: { type: 'array', description: 'Episodes that could not be matched on Spotify (target spotify).' },
          error: { type: 'string' },
        },
      },
      render(_args, value) {
        if (value.error) return textBlock(`podcast_playlist_build failed: ${value.error}`)
        if (value.filePath !== undefined) {
          const lines = [`Wrote "${value.title}" with ${value.itemCount} episode(s) to:`, value.filePath]
          if (value.note) lines.push(`Note: ${value.note}`)
          return textBlock(lines.join('\n'))
        }
        const mixLabel = value.mix === 'podcast' ? 'podcasts only' : value.mix === 'music' ? 'music only' : 'mixed podcasts + music'
        const lines = [
          `Created Spotify playlist "${value.title}" (${mixLabel}) with ${value.itemCount} item(s): ${value.episodeCount ?? 0} episode(s) + ${value.trackCount ?? 0} track(s).`,
          `Playlist id: ${value.playlistId}`,
        ]
        if (value.externalUrl) lines.push(`Open: ${value.externalUrl}`)
        if (value.note) lines.push(`Note: ${value.note}`)
        if (value.skippedEpisodes?.length > 0) {
          lines.push('', `Skipped ${value.skippedEpisodes.length} episode(s) that could not be matched on Spotify:`)
          for (const skipped of value.skippedEpisodes) lines.push(`- ${skipped}`)
        }
        return textBlock(lines.join('\n'))
      },
    },
    host: 'bound',
    async execute(args, exec) {
      const limit = args.limit ?? 10
      if (!Number.isFinite(limit) || limit <= 0) throw new ToolArgsError(['limit must be a positive number'])
      const target = args.target ?? 'm3u'
      const mix = args.mix ?? 'mixed'
      const musicQueries = Array.isArray(args.musicQueries) && args.musicQueries.length > 0 ? args.musicQueries : args.queries
      if (mix !== 'podcast' && mix !== 'music' && mix !== 'mixed') throw new ToolArgsError(['mix must be one of podcast, music, mixed'])
      const episodeFilter = args.episodeFilter ?? 'audioOnly'
      if (target === 'm3u' && mix === 'music') {
        return { error: 'mix "music" requires target "spotify": M3U files can only hold podcast episodes with audio URLs.' }
      }
      const name = typeof args.name === 'string' && args.name.trim() !== ''
        ? args.name
        : `Podcast feed · ${localDate()}`
      const pipeline = await runRecommendation({
        core,
        store,
        fetchImpl,
        limit,
        withEpisodes: true,
        episodeFilter,
      })
      if (!pipeline.ok) {
        // With an empty library the Spotify target can still work by
        // searching Spotify directly with taste-derived queries; the M3U
        // target keeps requiring the imported library.
        if (target !== 'spotify') return { error: pipeline.error }
        const taste = await store.get('taste', 'profile')
        const hasTaste = taste !== undefined && Array.isArray(taste.terms) && taste.terms.length > 0
        if (!hasTaste) return { error: pipeline.error }
        let effectivePipeline = { ok: true, taste, scoredEpisodes: [], showsMap: new Map() }
        let podcastError
        if (mix !== 'music') {
          const fallback = await runSpotifySearch({ core, services, spotifyKey, fetchImpl, taste, limit, queries: args.queries })
          if (fallback.ok) {
            effectivePipeline = fallback
          } else if (mix === 'podcast') {
            return { error: fallback.error }
          } else {
            podcastError = fallback.error
          }
        }
        return await buildSpotifyPlaylist({
          core, services, spotifyKey, fetchImpl, name, limit,
          pipeline: effectivePipeline, mix, musicQueries, podcastError,
        })
      }

      if (target === 'm3u') {
        const cwd = await resolveSessionCwd(services, exec)
        const defaultPath = join(cwd, `podcast-feed-${localDate()}.m3u`)
        const requested = args.path ?? defaultPath
        const filePath = resolveInsideCwd(requested, cwd)
        if (filePath === undefined) {
          return { error: `refusing to write outside the session working directory (${cwd}): ${requested}` }
        }
        const draft = core.draftPlaylist({
          title: name,
          episodes: pipeline.scoredEpisodes,
          shows: pipeline.showsMap,
          providerTarget: 'm3u',
          limit,
        })
        const m3u = core.buildM3u(draft.items, { title: name })
        try {
          await mkdir(dirname(filePath), { recursive: true })
          await writeFile(filePath, m3u, 'utf8')
        } catch (error) {
          return { error: `failed to write M3U at ${filePath}: ${errorText(error)}` }
        }
        return {
          filePath,
          itemCount: draft.items.length,
          title: name,
          mix,
          ...mix === 'mixed' ? { note: 'M3U cannot include Spotify music tracks; this file holds podcast episodes only.' } : {},
        }
      }

      // target === 'spotify'
      return await buildSpotifyPlaylist({ core, services, spotifyKey, fetchImpl, name, limit, pipeline, mix, musicQueries })
    },
    presentCall(args) {
      return presentCall('podcast_playlist_build', `target=${args.target ?? 'm3u'}, mix=${args.mix ?? 'mixed'}, limit=${args.limit ?? 10}`)
    },
    presentResult,
  })
}
