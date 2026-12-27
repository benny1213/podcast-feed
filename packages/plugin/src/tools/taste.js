/**
 * podcast_taste: read-only overview of the taste profile, library size, and
 * Spotify token status (never the token itself).
 * @module
 */
import { defineTool } from '@deepseek-ai/dsh-tools'
import { presentCall, presentResult, textBlock } from '../util.js'

export function createTasteTool(deps) {
  const { services, store, spotifyKey } = deps
  return defineTool({
    name: 'podcast_taste',
    description: 'Read-only overview: the learned taste profile, the number of shows in the imported library, and whether a Spotify token is configured. Never exposes the token.',
    parameters: {},
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          profile: { type: 'object', additionalProperties: true, description: 'Current taste profile; absent when none has been scanned yet.' },
          libraryShowCount: { type: 'integer', description: 'Number of shows in the imported library.' },
          spotify: { type: 'object', additionalProperties: true, description: 'Spotify credential status; never contains the token.' },
          error: { type: 'string' },
        },
      },
      render(_args, value) {
        if (value.error) return textBlock(`podcast_taste failed: ${value.error}`)
        const profile = value.profile
        const terms = profile?.terms ?? []
        const lines = [
          `Library: ${value.libraryShowCount} show(s).`,
          `Spotify token: ${value.spotify?.configured ? 'configured' : 'not configured'}.`,
          '',
          'Taste profile:',
        ]
        if (profile === undefined || terms.length === 0) lines.push('(empty — run podcast_scan_memory first)')
        for (const [index, term] of terms.entries()) {
          lines.push(`${index + 1}. ${term.term} (${((term.weight ?? 0) * 100).toFixed(1)}%)`)
        }
        if (profile !== undefined) {
          lines.push('', `Sources: ${profile.sourceCount ?? 0} session(s), window ${profile.windowDays ?? '-'} days, updated ${profile.updatedAt ?? '-'}.`)
        }
        return textBlock(lines.join('\n'))
      },
    },
    host: 'bound',
    async execute() {
      const profile = await store.get('taste', 'profile')
      let libraryShowCount
      try {
        libraryShowCount = await store.size('shows')
      } catch {
        libraryShowCount = 0
      }
      let spotify = { configured: false }
      const credentials = services.credentials
      if (credentials !== undefined) {
        try {
          const info = await credentials.describeRecord(spotifyKey)
          spotify = { configured: info?.configured === true }
        } catch (error) {
          spotify = { configured: false, error: String(error?.message ?? error) }
        }
      }
      const result = { libraryShowCount, spotify }
      if (profile !== undefined) result.profile = profile
      return result
    },
    presentCall() {
      return presentCall('podcast_taste', 'reads taste profile, library size, and Spotify token status')
    },
    presentResult,
  })
}
