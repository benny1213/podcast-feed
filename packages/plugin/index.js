/**
 * Podcast Feed — DeepSeek Harness host plugin.
 *
 * Learns the user's listening taste from recent AI conversations and turns
 * the imported Xiaoyuzhou OPML library into recommendations and playlists
 * (M3U files or Spotify playlists). All taste statistics are computed
 * locally; conversation content never leaves the machine.
 *
 * @module @podcast-feed/plugin
 */
import z from '@deepseek-ai/schemastery'
import { credentialKey } from '@deepseek-ai/dsh-credentials'
import * as core from './vendor/core/index.js'
import { podcastFeedDomain } from './src/domain.js'
import { createStoreRef, createMemoryStore, createDomainStore } from './src/store.js'
import { createScanMemoryTool } from './src/tools/scan-memory.js'
import { createTasteTool } from './src/tools/taste.js'
import { createLibraryImportTool } from './src/tools/library-import.js'
import { createRecommendTool } from './src/tools/recommend.js'
import { createPlaylistBuildTool } from './src/tools/playlist-build.js'
import { createSpotifyTokenTool } from './src/tools/spotify-token.js'

export const name = 'podcast-feed'

/** Services this plugin requires to activate; optional seams are resolved at runtime. */
export const inject = ['tools', 'systemPrompt']

/** Runtime configuration schema for the Podcast Feed plugin. */
export const Config = z.object({
  scanWindowDays: z.number().default(14),
  maxRecommend: z.number().default(8),
  spotifyProxy: z.string().default(''),
})

/** Credential record key for the Spotify access token. */
const SPOTIFY_KEY = credentialKey('podcast-feed', 'spotify')

const SYSTEM_PROMPT_TEXT = [
  'When the user discusses podcasts, music, listening taste, or playlists:',
  '1. Run podcast_scan_memory first to learn their taste from recent AI conversations.',
  '2. Run podcast_library_import with a Xiaoyuzhou OPML export (exportable from the Xiaoyuzhou app) to populate the library.',
  '3. Run podcast_recommend to get scored shows and episodes.',
  '4. Run podcast_playlist_build to write an M3U file or create a Spotify playlist.',
  'podcast_playlist_build and podcast_recommend accept mix "podcast" | "music" | "mixed" (default mixed) to choose episodes only, music tracks only, or interleaved both; use the default when the user does not specify.',
  'For Spotify, store a token first via podcast_spotify_token with action "set".',
  'Be honest about limits: Xiaoyuzhou cannot be written back to the account (no public API); only OPML import and RSS-based M3U export are supported.',
].join('\n')

/**
 * Assemble the plugin: durable store (with in-memory fallback), six tools,
 * and the system-prompt guidance section.
 * @param ctx - Cordis context.
 * @param config - validated {@link Config} values.
 */
export function apply(ctx, config = {}) {
  const effective = {
    scanWindowDays: Number.isFinite(config.scanWindowDays) && config.scanWindowDays > 0 ? config.scanWindowDays : 14,
    maxRecommend: Number.isFinite(config.maxRecommend) && config.maxRecommend > 0 ? config.maxRecommend : 8,
    spotifyProxy: typeof config.spotifyProxy === 'string' ? config.spotifyProxy : '',
  }

  // Optional service seams, refreshed whenever the harness composes them.
  const services = {
    sessionQuery: ctx.get('sessionQuery'),
    credentials: ctx.get('credentials'),
    workingDirectory: ctx.get('workingDirectory'),
  }
  ctx.inject(['sessionQuery'], (c) => {
    services.sessionQuery = c.sessionQuery
  })
  ctx.inject(['credentials'], (c) => {
    services.credentials = c.credentials
  })
  ctx.inject(['workingDirectory'], (c) => {
    services.workingDirectory = c.workingDirectory
  })

  // Durable storage through the domain form; every tool stays usable with an
  // in-memory store when the domain form is unavailable (results then report
  // storage: 'memory').
  const store = createStoreRef()
  ctx.inject(['storageDomain'], (c) => {
    c.effect(() => {
      let closed = false
      let domain
      const opened = c.storageDomain.open(podcastFeedDomain).then((openedDomain) => {
        if (closed) {
          void openedDomain.close()
          return
        }
        domain = openedDomain
        store.swap(createDomainStore(openedDomain))
      }).catch((error) => {
        ctx.logger.warn(`podcast-feed: durable storage unavailable, using an in-memory store: ${String(error)}`)
      })
      store.setReady(opened)
      return () => {
        closed = true
        store.swap(createMemoryStore())
        if (domain !== undefined) void domain.close()
      }
    })
  })

  // HTTP proxy support: some networks (e.g. mainland China) cannot reach
  // api.spotify.com or podcast RSS hosts directly. Configure `spotifyProxy`
  // (or the SPOTIFY_PROXY / HTTPS_PROXY / HTTP_PROXY environment) with an
  // HTTP proxy URL; every outbound fetch then routes through it.
  const proxyUrl = (effective.spotifyProxy || process.env.SPOTIFY_PROXY || process.env.HTTPS_PROXY || process.env.HTTP_PROXY || '').trim() || undefined
  let proxyAgentPromise
  const fetchImpl = (input, init) => {
    if (proxyUrl === undefined) return globalThis.fetch(input, init)
    if (proxyAgentPromise === undefined) {
      // Use the same undici copy for both the dispatcher and the request, so
      // the proxy agent is always understood (the host's bundled fetch may
      // run a different undici version than the plugin's dependency).
      proxyAgentPromise = import('undici').then(({ ProxyAgent, fetch: undiciFetch }) => ({
        fetch: undiciFetch,
        agent: new ProxyAgent({ uri: proxyUrl }),
      }))
    }
    return proxyAgentPromise.then(({ fetch: proxiedFetch, agent }) => proxiedFetch(input, { ...init, dispatcher: agent }))
  }

  const deps = {
    ctx,
    config: effective,
    core,
    services,
    store,
    spotifyKey: SPOTIFY_KEY,
    fetchImpl,
  }

  ctx.systemPrompt.section({
    name: 'podcast-feed',
    // Tool-guidance sections run 1000..3100 (core tools) in dsh-system-prompt's
    // SECTION_ORDERS; 3200 places plugin tool guidance after them.
    order: 3200,
    text: SYSTEM_PROMPT_TEXT,
    retirement: 'The podcast-feed tools are no longer available.',
  })

  for (const tool of [
    createScanMemoryTool(deps),
    createTasteTool(deps),
    createLibraryImportTool(deps),
    createRecommendTool(deps),
    createPlaylistBuildTool(deps),
    createSpotifyTokenTool(deps),
  ]) {
    const unregister = ctx.tools.register(tool)
    ctx.effect(() => unregister)
  }
}
