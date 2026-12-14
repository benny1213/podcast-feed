/**
 * podcast_spotify_token: store, clear, or inspect the Spotify access token.
 * The token lives in the local machine credential store and is never printed
 * back in any tool result.
 * @module
 */
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { presentCall, presentResult, textBlock } from '../util.js'

export function createSpotifyTokenTool(deps) {
  const { services, spotifyKey } = deps
  return defineTool({
    name: 'podcast_spotify_token',
    description: 'Manage the Spotify access token used by podcast_playlist_build (target "spotify"). action "set" stores the token in the local machine credential store, "clear" removes it, "status" reports whether one is stored. The token itself is never included in any tool output.',
    parameters: {
      action: {
        type: 'string',
        enum: ['set', 'clear', 'status'],
        required: true,
        description: 'set stores the token, clear removes it, status reports whether one is stored.',
      },
      token: {
        type: 'string',
        description: 'Spotify access token; required when action is "set". Obtain one from the Spotify Developer Dashboard.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          saved: { type: 'boolean', description: 'True after a successful set.' },
          cleared: { type: 'boolean', description: 'True after a successful clear.' },
          configured: { type: 'boolean', description: 'Whether a token is currently stored.' },
          error: { type: 'string' },
        },
      },
      render(_args, value) {
        if (value.error) return textBlock(`podcast_spotify_token failed: ${value.error}`)
        if (value.saved) return textBlock('Spotify token stored. podcast_playlist_build with target "spotify" can now be used.')
        if (value.cleared) return textBlock('Spotify token cleared.')
        return textBlock(`Spotify token: ${value.configured ? 'configured' : 'not configured'}.`)
      },
    },
    host: 'bound',
    async execute(args) {
      const credentials = services.credentials
      if (credentials === undefined) {
        return { error: 'credential service is not available in this composition, so Spotify tokens cannot be stored.' }
      }
      if (args.action === 'set') {
        const token = typeof args.token === 'string' ? args.token.trim() : ''
        if (token === '') throw new ToolArgsError(['token is required when action is "set"'])
        try {
          await credentials.modifyRecord(spotifyKey, () => ({ kind: 'grant', payload: { accessToken: token } }))
        } catch (error) {
          return { error: `failed to store the Spotify token: ${String(error?.message ?? error)}` }
        }
        return { saved: true }
      }
      if (args.action === 'clear') {
        try {
          await credentials.deleteRecord(spotifyKey)
        } catch (error) {
          return { error: `failed to clear the Spotify token: ${String(error?.message ?? error)}` }
        }
        return { cleared: true }
      }
      let info
      try {
        info = await credentials.describeRecord(spotifyKey)
      } catch (error) {
        return { error: `failed to read the Spotify credential status: ${String(error?.message ?? error)}` }
      }
      return { configured: info?.configured === true }
    },
    presentCall(args) {
      const summary = args.action === 'set' ? 'action=set (token hidden)' : `action=${args.action}`
      return presentCall('podcast_spotify_token', summary)
    },
    presentResult,
  })
}
