/**
 * podcast_scan_memory: scan recent AI conversation sessions, learn the
 * listening taste, merge it into the stored profile, and persist it.
 * @module
 */
import { defineTool, ToolArgsError } from '@deepseek-ai/dsh-tools'
import { snapshotToConversation, lastEventTime } from '../sessions.js'
import { presentCall, presentResult, textBlock } from '../util.js'

export function createScanMemoryTool(deps) {
  const { core, services, store, config } = deps
  return defineTool({
    name: 'podcast_scan_memory',
    description: 'Scan recent AI conversation sessions to learn the user\'s listening taste, merge the result into the stored taste profile, and persist it. Run this before podcast_recommend or podcast_playlist_build.',
    parameters: {
      days: {
        type: 'number',
        default: config.scanWindowDays,
        description: `Window size in days; only sessions updated within the window are scanned. Default ${config.scanWindowDays}.`,
      },
      maxSessions: {
        type: 'number',
        default: 20,
        description: 'Maximum number of recent sessions to include. Default 20.',
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: true,
        properties: {
          profile: { type: 'object', additionalProperties: true, description: 'Merged taste profile, truncated to the top 15 terms.' },
          scannedSessions: { type: 'integer', description: 'Number of sessions whose conversations entered the profile.' },
          skippedSessions: { type: 'integer', description: 'Number of candidate sessions excluded (outside the window, unreadable, or empty).' },
          windowDays: { type: 'number', description: 'Window size in days used for this scan.' },
          storage: { type: 'string', enum: ['memory', 'durable'], description: 'Where the profile was persisted.' },
          error: { type: 'string', description: 'Present when the scan could not run.' },
        },
      },
      render(_args, value) {
        if (value.error) return textBlock(`podcast_scan_memory failed: ${value.error}`)
        const terms = value.profile?.terms ?? []
        const lines = [
          `Taste profile updated from ${value.scannedSessions} recent session(s) (window ${value.windowDays} days, storage ${value.storage}).`,
        ]
        if (value.skippedSessions > 0) {
          lines.push(`${value.skippedSessions} candidate session(s) were skipped (outside the window or unreadable).`)
        }
        lines.push('', 'Top terms:')
        if (terms.length === 0) lines.push('(no taste terms extracted yet)')
        for (const [index, term] of terms.entries()) {
          const weight = typeof term.weight === 'number' && Number.isFinite(term.weight) ? (term.weight * 100).toFixed(1) : '0.0'
          lines.push(`${index + 1}. ${term.term} — ${weight}%`)
        }
        return textBlock(lines.join('\n'))
      },
    },
    host: 'bound',
    async execute(args, exec) {
      const sessionQuery = services.sessionQuery
      if (sessionQuery === undefined) {
        return { error: 'sessionQuery service is not available in this composition, so session history cannot be scanned.' }
      }
      const days = args.days ?? config.scanWindowDays
      const maxSessions = args.maxSessions ?? 20
      if (!Number.isFinite(days) || days <= 0) throw new ToolArgsError(['days must be a positive number'])
      if (!Number.isFinite(maxSessions) || maxSessions <= 0) throw new ToolArgsError(['maxSessions must be a positive number'])

      let records
      try {
        records = await sessionQuery.listSessions(exec.signal)
      } catch (error) {
        return { error: `failed to list sessions: ${String(error?.message ?? error)}` }
      }
      const sorted = [...(Array.isArray(records) ? records : [])]
        .filter((record) => typeof record?.header?.id === 'string' && typeof record?.header?.createdAt === 'number')
        .sort((a, b) => b.header.createdAt - a.header.createdAt)
      const candidates = sorted.slice(0, Math.max(1, Math.floor(maxSessions * 2)))
      const windowStart = Date.now() - days * 86400000
      const conversations = []
      let skipped = 0
      for (const record of candidates) {
        const sessionId = record.header.id
        let snapshot
        try {
          snapshot = await sessionQuery.readSession(sessionId)
        } catch {
          skipped += 1
          continue
        }
        const events = Array.isArray(snapshot?.events) ? snapshot.events : []
        const latest = lastEventTime(events)
        if (latest === undefined || latest < windowStart) {
          skipped += 1
          continue
        }
        const conversation = snapshotToConversation(snapshot)
        if (conversation.messages.length === 0) {
          skipped += 1
          continue
        }
        try {
          const title = await sessionQuery.readTitle(sessionId, exec.signal)
          if (title && typeof title.title === 'string' && title.title !== '') conversation.title = title.title
        } catch {
          // titles are optional
        }
        conversations.push(conversation)
        if (conversations.length >= maxSessions) break
      }
      const fresh = core.extractTaste(conversations, { windowDays: days })
      const existing = await store.get('taste', 'profile')
      const merged = existing !== undefined ? core.mergeTaste(existing, fresh) : fresh
      try {
        await store.put('taste', 'profile', merged)
      } catch (error) {
        return { error: `failed to persist the taste profile: ${String(error?.message ?? error)}` }
      }
      return {
        profile: { ...merged, terms: (merged.terms ?? []).slice(0, 15) },
        scannedSessions: conversations.length,
        skippedSessions: skipped,
        windowDays: days,
        storage: store.kind,
      }
    },
    presentCall(args) {
      return presentCall('podcast_scan_memory', `days=${args.days ?? config.scanWindowDays}, maxSessions=${args.maxSessions ?? 20}`)
    },
    presentResult,
  })
}
