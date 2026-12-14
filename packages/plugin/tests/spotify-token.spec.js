import { describe, expect, it } from 'vitest'
import { apply } from '../index.js'
import { createFakeCtx, getTool, makeExec } from './helpers/fake-ctx.js'
import { createFakeCredentials } from './helpers/fake-credentials.js'

const EXEC = makeExec()
const KEY = 'podcast-feed/spotify'

describe('podcast_spotify_token', () => {
  it('supports the set / status / clear lifecycle without leaking the token', async () => {
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({ services: { credentials } })
    apply(ctx)
    const tool = getTool(tools, 'podcast_spotify_token')

    const status0 = await tool.execute({ action: 'status' }, EXEC)
    expect(status0).toEqual({ configured: false })

    const token = 'secret-token-abc123'
    const saved = await tool.execute({ action: 'set', token }, EXEC)
    expect(saved).toEqual({ saved: true })
    expect(JSON.stringify(saved)).not.toContain(token)

    const record = await credentials.readRecord(KEY)
    expect(record.kind).toBe('grant')
    expect(record.payload.accessToken).toBe(token)

    const status1 = await tool.execute({ action: 'status' }, EXEC)
    expect(status1).toEqual({ configured: true })
    expect(JSON.stringify(status1)).not.toContain(token)

    const cleared = await tool.execute({ action: 'clear' }, EXEC)
    expect(cleared).toEqual({ cleared: true })
    expect(await credentials.readRecord(KEY)).toBeUndefined()
    expect(await tool.execute({ action: 'status' }, EXEC)).toEqual({ configured: false })
  })

  it('rejects a set without a token', async () => {
    const credentials = createFakeCredentials()
    const { ctx, tools } = createFakeCtx({ services: { credentials } })
    apply(ctx)
    const tool = getTool(tools, 'podcast_spotify_token')
    await expect(tool.execute({ action: 'set' }, EXEC)).rejects.toThrow()
    await expect(tool.execute({ action: 'set', token: '   ' }, EXEC)).rejects.toThrow()
    expect(await credentials.readRecord(KEY)).toBeUndefined()
  })

  it('returns a clear error when the credentials service is unavailable', async () => {
    const { ctx, tools } = createFakeCtx()
    apply(ctx)
    const tool = getTool(tools, 'podcast_spotify_token')
    for (const action of ['set', 'clear', 'status']) {
      const result = await tool.execute({ action, token: 'x' }, EXEC)
      expect(result.error).toMatch(/credential service/)
    }
  })
})
