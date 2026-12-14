/**
 * Storage domain declaration for Podcast Feed.
 *
 * The domain name is `podcast_feed`: UNIT_NAME_RE (`^[a-z][a-z0-9_]*$`)
 * forbids hyphens, so the manifest-friendly `podcast-feed` cannot be used as
 * a storage domain name.
 * @module
 */
import z from 'zod'
import { defineDomain, domainTable } from '@deepseek-ai/dsh-storage-domain'

/** One weighted taste term. */
export const tasteTermSchema = z.object({
  term: z.string(),
  weight: z.number(),
})

/** The persisted taste profile (mirrors the core contract's TasteProfile). */
export const tasteProfileSchema = z.object({
  schemaVersion: z.literal(1),
  updatedAt: z.string(),
  terms: z.array(tasteTermSchema),
  sourceCount: z.number(),
  windowDays: z.number(),
})

/** One podcast show in the imported library (mirrors the core contract's PodcastShow). */
export const podcastShowSchema = z.object({
  id: z.string(),
  provider: z.enum(['spotify', 'rss', 'xiaoyuzhou']),
  title: z.string(),
  description: z.string(),
  author: z.string().optional(),
  imageUrl: z.string().optional(),
  feedUrl: z.string().optional(),
  categories: z.array(z.string()),
})

/** The `podcast_feed` domain: `taste` (key 'profile') and `shows` (key = show id). */
export const podcastFeedDomain = defineDomain({
  name: 'podcast_feed',
  version: 1,
  tables: {
    taste: domainTable(tasteProfileSchema),
    shows: domainTable(podcastShowSchema),
  },
})
