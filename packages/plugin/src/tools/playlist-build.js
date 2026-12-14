/**
 * podcast_playlist_build: build a playlist from the recommendation pipeline —
 * an M3U file inside the session working directory, or a Spotify playlist
 * (episodes are matched against Spotify search; requires a stored token).
 * @module
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { runRecommendation, runSpotifySearch } from '../pipeline.js'
import { resolveSessionCwd, resolveInsideCwd, presentCall, presentResult, textBlock, localDate } from '../util.js'

/** Read the current token for each Spotify call, so a refreshed grant is used. */
async function readSpotifyToken(credentials, spotifyKey) {
  const record = await credentials.readRecord(spotifyKey)
  return { accessToken: record?.payload?.accessToken }
}

/** One-line playlist description derived from the taste profile. */
function buildDescription(taste) {
  const terms = (taste?.terms ?? []).slice(0, 5).map((term) => term.term).join(', ')
  return terms
    ? `Podcast Feed picks based on recent conversation topics: ${terms}.`
    : 'Podcast Feed picks based on your recent conversations.'
}

function errorText(error) {
  return String(error?.message ?? error)
}

/**
 * Create a Spotify playlist from a recommendation pipeline result and add the
 * matched episodes. Episodes that already carry a Spotify id
 * (`spotify:episode:…`, e.g. from the spotify-search pipeline) are added
 * directly; library episodes are matched against Spotify search by title.
 */
async function buildSpotifyPlaylist({ core, services, spotifyKey, fetchImpl, name, limit, pipeline }) {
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
  let created
  try {
    created = await api.createPlaylist(me.id, name, buildDescription(pipeline.taste))
  } catch (error) {
    return { error: `Spotify createPlaylist failed: ${errorText(error)}` }
  }
  const matched = []
  const skippedEpisodes = []
  for (const scored of pipeline.scoredEpisodes.slice(0, limit)) {
    if (typeof scored.item?.id === 'string' && scored.item.id.startsWith('spotify:')) {
      // Already a Spotify episode (spotify-search pipeline); draftPlaylist
      // normalizes the id into a spotify:episode:<id> URI.
      matched.push({ item: scored.item, score: scored.score, reasons: scored.reasons })
      continue
    }
    try {
      const hits = await api.searchEpisodes(scored.item.title, 1)
      const hit = hits[0]
      if (hit !== undefined) {
        matched.push({ item: hit, score: scored.score, reasons: [...scored.reasons, 'matched on Spotify search'] })
      } else {
        skippedEpisodes.push(scored.item.title)
      }
    } catch (error) {
      skippedEpisodes.push(`${scored.item.title} (${errorText(error)})`)
    }
  }
  if (matched.length === 0) {
    return { error: 'no episodes could be matched on Spotify for the recommended list; nothing was added to the playlist.' }
  }
  const draft = core.draftPlaylist({
    title: name,
    episodes: matched,
    shows: pipeline.showsMap,
    providerTarget: 'spotify',
    limit,
  })
  const uris = draft.items
    .map((item) => spotifyEpisodeUri(item.spotifyUri))
    .filter((uri) => uri !== undefined)
  if (uris.length === 0) {
    return { error: 'the matched episodes produced no Spotify URIs; nothing was added to the playlist.' }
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
    title: name,
    skippedEpisodes,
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
    description: 'Build a playlist from the recommendation pipeline. target "m3u" writes an M3U file inside the session working directory; target "spotify" matches the recommended episodes on Spotify and adds them to a new playlist (requires a token stored via podcast_spotify_token). With an empty library, Spotify results are searched directly with taste-derived queries.',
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
      limit: {
        type: 'number',
        default: 10,
        description: 'Maximum number of episodes in the playlist. Default 10.',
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
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          filePath: { type: 'string', description: 'Written M3U file (target m3u).' },
          playlistId: { type: 'string', description: 'Created Spotify playlist id (target spotify).' },
          externalUrl: { type: 'string', description: 'Spotify playlist URL (target spotify).' },
          itemCount: { type: 'integer', description: 'Number of episodes in the playlist.' },
          title: { type: 'string', description: 'Playlist title.' },
          skippedEpisodes: { type: 'array', description: 'Episodes that could not be matched on Spotify (target spotify).' },
          error: { type: 'string' },
        },
      },
      render(_args, value) {
        if (value.error) return textBlock(`podcast_playlist_build failed: ${value.error}`)
        if (value.filePath !== undefined) {
          return textBlock(`Wrote "${value.title}" with ${value.itemCount} episode(s) to:\n${value.filePath}`)
        }
        const lines = [
          `Created Spotify playlist "${value.title}" with ${value.itemCount} episode(s).`,
          `Playlist id: ${value.playlistId}`,
        ]
        if (value.externalUrl) lines.push(`Open: ${value.externalUrl}`)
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
      const episodeFilter = args.episodeFilter ?? 'audioOnly'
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
        // searching Spotify directly with taste-derived queries.
        const taste = store.get('taste', 'profile')
        const hasTaste = taste !== undefined && Array.isArray(taste.terms) && taste.terms.length > 0
        if (hasTaste) {
          const fallback = await runSpotifySearch({ core, services, spotifyKey, fetchImpl, taste, limit, queries: args.queries })
          if (fallback.ok) {
            return await buildSpotifyPlaylist({ core, services, spotifyKey, fetchImpl, name, limit, pipeline: fallback })
          }
          return { error: fallback.error }
        }
        return { error: pipeline.error }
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
        return { filePath, itemCount: draft.items.length, title: name }
      }

      // target === 'spotify'
      return await buildSpotifyPlaylist({ core, services, spotifyKey, fetchImpl, name, limit, pipeline })
    },
    presentCall(args) {
      return presentCall('podcast_playlist_build', `target=${args.target ?? 'm3u'}, limit=${args.limit ?? 10}, episodeFilter=${args.episodeFilter ?? 'audioOnly'}`)
    },
    presentResult,
  })
}
