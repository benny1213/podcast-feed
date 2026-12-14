/**
 * podcast_recommend: score the library against the taste profile and return
 * ranked shows plus (by default) the top recent episodes fetched from RSS.
 * @module
 */
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { runRecommendation } from '../pipeline.js'
import { compact, formatScore, presentCall, presentResult, textBlock } from '../util.js'

export function createRecommendTool(deps) {
  const { config } = deps
  return defineTool({
    name: 'podcast_recommend',
    description: 'Score the imported podcast library against the learned taste profile and return ranked shows plus, by default, the top recent episodes fetched from their RSS feeds. Feeds that fail are skipped and annotated.',
    parameters: {
      limit: {
        type: 'number',
        default: config.maxRecommend,
        description: `Maximum number of shows and episodes to return. Default ${config.maxRecommend}.`,
      },
      withEpisodes: {
        type: 'boolean',
        default: true,
        description: 'Whether to fetch RSS feeds and score recent episodes. Default true.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          shows: { type: 'array', description: 'Shows ranked by score, highest first.' },
          episodes: { type: 'array', description: 'Episodes ranked by score, highest first.' },
          failedFeeds: { type: 'array', description: 'Feeds that could not be fetched.' },
          hint: { type: 'string', description: 'Guidance when the pipeline cannot produce results yet.' },
          error: { type: 'string' },
        },
      },
      render(_args, value) {
        if (value.error) return textBlock(`podcast_recommend failed: ${value.error}`)
        const lines = []
        if (value.hint) lines.push(`Hint: ${value.hint}`, '')
        lines.push(`Shows (${value.shows.length}):`)
        if (value.shows.length === 0) lines.push('(none)')
        for (const [index, show] of value.shows.entries()) {
          const reasons = show.reasons.length > 0 ? ` — ${show.reasons.join('; ')}` : ''
          lines.push(`${index + 1}. ${show.title} (score ${formatScore(show.score)})${reasons}`)
        }
        lines.push('', `Episodes (${value.episodes.length}):`)
        if (value.episodes.length === 0) lines.push('(none)')
        for (const [index, episode] of value.episodes.entries()) {
          const audio = episode.audioUrl === undefined ? ' (no audio)' : ''
          lines.push(`${index + 1}. [${episode.showTitle}] ${episode.title} (score ${formatScore(episode.score)})${audio}`)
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
        return { shows: [], episodes: [], failedFeeds: [], hint: result.error }
      }
      const { scoredShows, scoredEpisodes, failedFeeds, showsMap } = result
      return {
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
      }
    },
    presentCall(args) {
      return presentCall('podcast_recommend', `limit=${args.limit ?? config.maxRecommend}, withEpisodes=${args.withEpisodes !== false}`)
    },
    presentResult,
  })
}
