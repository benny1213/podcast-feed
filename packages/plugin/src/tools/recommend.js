/**
 * podcast_recommend: score the library against the taste profile and return
 * ranked shows plus (by default) the top recent episodes fetched from RSS.
 * With an empty library and a stored Spotify token, it falls back to
 * searching Spotify directly with taste-derived queries.
 * @module
 */
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { runRecommendation, runSpotifySearch, runSpotifyMusicSearch } from '../pipeline.js'
import { compact, formatScore, presentCall, presentResult, textBlock } from '../util.js'

export function createRecommendTool(deps) {
  const { config, services, spotifyKey, store, core, fetchImpl } = deps
  return defineTool({
    name: 'podcast_recommend',
    description: 'Score the imported podcast library against the learned taste profile and return ranked shows plus, by default, the top recent episodes fetched from their RSS feeds. Feeds that fail are skipped and annotated. When the library is empty and a Spotify token is stored, it searches Spotify directly using taste-derived queries instead. mix adds ranked music tracks from Spotify when set to "music" or "mixed" (default mixed).',
    parameters: {
      limit: {
        type: 'number',
        default: config.maxRecommend,
        description: `Maximum number of shows, episodes, and tracks to return. Default ${config.maxRecommend}.`,
      },
      withEpisodes: {
        type: 'boolean',
        default: true,
        description: 'Whether to fetch RSS feeds and score recent episodes. Default true.',
      },
      mix: {
        type: 'string',
        enum: ['podcast', 'music', 'mixed'],
        default: 'mixed',
        description: 'Content mix for the recommendations: podcast (no music), music (tracks added), mixed (both). Default mixed.',
      },
      queries: {
        type: 'array',
        description: 'Optional explicit Spotify search queries (spotify-search mode); up to 4. When omitted, queries are derived from the strongest taste terms.',
      },
      musicQueries: {
        type: 'array',
        description: 'Optional explicit Spotify track-search queries (mix "music" or "mixed"); up to 4. When omitted, `queries` are used for music too.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          shows: { type: 'array', description: 'Shows ranked by score, highest first.' },
          episodes: { type: 'array', description: 'Episodes ranked by score, highest first.' },
          tracks: { type: 'array', description: 'Music tracks ranked by score, highest first (mix music/mixed).' },
          failedFeeds: { type: 'array', description: 'Feeds that could not be fetched.' },
          mode: { type: 'string', description: 'How the results were produced: library or spotify-search.' },
          mix: { type: 'string', description: 'The content mix that was used.' },
          queries: { type: 'array', description: 'Spotify search queries derived from the taste profile (spotify-search mode).' },
          hint: { type: 'string', description: 'Guidance when the pipeline cannot produce results yet.' },
          musicError: { type: 'string', description: 'Why music results are missing, when requested but unavailable.' },
          error: { type: 'string' },
        },
      },
      render(_args, value) {
        if (value.error) return textBlock(`podcast_recommend failed: ${value.error}`)
        const lines = []
        if (value.hint) lines.push(`Hint: ${value.hint}`, '')
        if (value.mode === 'spotify-search') lines.push(`Mode: Spotify search (${value.queries.length} taste-derived queries)`, '')
        lines.push(`Shows (${value.shows.length}):`)
        if (value.shows.length === 0) lines.push('(none)')
        for (const [index, show] of value.shows.entries()) {
          const reasons = show.reasons.length > 0 ? ` — ${show.reasons.join('; ')}` : ''
          lines.push(`${index + 1}. ${show.title} (score ${formatScore(show.score)})${reasons}`)
        }
        lines.push('', `Episodes (${value.episodes.length}):`)
        if (value.episodes.length === 0) lines.push('(none)')
        for (const [index, episode] of value.episodes.entries()) {
          // Spotify search hits have no preview URLs; "no audio" only matters
          // for the RSS/library path where it means "cannot be put in an M3U".
          const audio = value.mode === 'library' && episode.audioUrl === undefined ? ' (no audio)' : ''
          const show = episode.showTitle ? `[${episode.showTitle}] ` : ''
          lines.push(`${index + 1}. ${show}${episode.title} (score ${formatScore(episode.score)})${audio}`)
        }
        if (value.mix !== 'podcast') {
          lines.push('', `Tracks (${value.tracks.length}):`)
          if (value.tracks.length === 0) lines.push(value.musicError ? `(none — ${value.musicError})` : '(none)')
          for (const [index, track] of value.tracks.entries()) {
            const reasons = track.reasons.length > 0 ? ` — ${track.reasons.join('; ')}` : ''
            lines.push(`${index + 1}. ${track.title} — ${track.artist} (score ${formatScore(track.score)})${reasons}`)
          }
        }
        if (value.failedFeeds.length > 0) {
          lines.push('', `Failed feeds (${value.failedFeeds.length}):`)
          for (const failure of value.failedFeeds) lines.push(`- ${failure.feedUrl}: ${failure.error}`)
        }
        return textBlock(lines.join('\n'))
      },
    },
    host: 'bound',
    async execute(args) {
      const limit = args.limit ?? config.maxRecommend
      if (!Number.isFinite(limit) || limit <= 0) throw new ToolArgsError(['limit must be a positive number'])
      const result = await runRecommendation({
        ...deps,
        limit,
        withEpisodes: args.withEpisodes !== false,
        episodeFilter: 'all',
      })
      if (!result.ok) {
        // Empty-library failure may still work through Spotify search: only
        // fall back when a taste profile exists (the library error is the
        // only recoverable one).
        const taste = await store.get('taste', 'profile')
        if (taste !== undefined && Array.isArray(taste.terms) && taste.terms.length > 0) {
          const fallback = await runSpotifySearch({
            core,
            services,
            spotifyKey,
            fetchImpl,
            taste,
            limit,
            queries: args.queries,
          })
          if (fallback.ok) {
            const music = await maybeMusic({
              core, services, spotifyKey, fetchImpl, taste, limit, mix: args.mix, queries: args.queries, musicQueries: args.musicQueries,
            })
            return {
              mode: 'spotify-search',
              mix: args.mix ?? 'mixed',
              queries: fallback.queries,
              shows: fallback.scoredShows.slice(0, limit).map(({ item, score, reasons }) => compact({
                title: item.title,
                score,
                reasons,
                provider: item.provider,
                feedUrl: item.feedUrl,
              })),
              episodes: fallback.scoredEpisodes.slice(0, limit).map(({ item, score, reasons }) => compact({
                id: item.id,
                title: item.title,
                showTitle: fallback.showsMap.get(item.showId)?.title ?? '',
                score,
                reasons,
                audioUrl: item.audioUrl,
                publishedAt: item.publishedAt,
              })),
              failedFeeds: fallback.failedFeeds,
              ...music,
            }
          }
          return { shows: [], episodes: [], tracks: [], failedFeeds: [], hint: fallback.error }
        }
        return { shows: [], episodes: [], tracks: [], failedFeeds: [], hint: result.error }
      }
      const { scoredShows, scoredEpisodes, failedFeeds, showsMap } = result
      const music = await maybeMusic({
        core, services, spotifyKey, fetchImpl, taste: result.taste, limit, mix: args.mix, queries: args.queries, musicQueries: args.musicQueries,
      })
      return {
        mode: 'library',
        mix: args.mix ?? 'mixed',
        shows: scoredShows.slice(0, limit).map(({ item, score, reasons }) => compact({
          title: item.title,
          score,
          reasons,
          provider: item.provider,
          feedUrl: item.feedUrl,
        })),
        episodes: scoredEpisodes.slice(0, limit).map(({ item, score, reasons }) => compact({
          id: item.id,
          title: item.title,
          showTitle: showsMap.get(item.showId)?.title ?? item.showId,
          score,
          reasons,
          audioUrl: item.audioUrl,
          publishedAt: item.publishedAt,
        })),
        failedFeeds,
        ...music,
      }
    },
    presentCall(args) {
      return presentCall('podcast_recommend', `limit=${args.limit ?? config.maxRecommend}, mix=${args.mix ?? 'mixed'}, withEpisodes=${args.withEpisodes !== false}`)
    },
    presentResult,
  })
}

/**
 * Optional music results for the `mix` parameter: ranked Spotify tracks plus
 * a `musicError` explanation when music was requested but unavailable.
 */
async function maybeMusic({ core, services, spotifyKey, fetchImpl, taste, limit, mix, queries, musicQueries }) {
  const effectiveMix = mix ?? 'mixed'
  if (effectiveMix === 'podcast') return { tracks: [] }
  const music = await runSpotifyMusicSearch({
    core,
    services,
    spotifyKey,
    fetchImpl,
    taste,
    limit,
    queries: Array.isArray(musicQueries) && musicQueries.length > 0 ? musicQueries : queries,
  })
  if (!music.ok) return { tracks: [], musicError: music.error }
  return {
    tracks: music.scoredTracks.slice(0, limit).map(({ track, score, reasons }) => compact({
      id: track.id,
      title: track.title,
      artist: track.artist,
      album: track.album,
      score,
      reasons,
    })),
  }
}
