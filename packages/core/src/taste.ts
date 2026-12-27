import { tokenize } from './tokenize.js'
import type { Conversation, ConversationMessage, TasteProfile, TasteTerm } from './types.js'

const DAY_MS = 24 * 60 * 60 * 1000

/** Role multiplier used when counting message terms: user × 2.0, assistant × 1.0. */
const ROLE_WEIGHT: Record<ConversationMessage['role'], number> = { user: 2, assistant: 1 }

/**
 * Extract a taste profile from recent conversations.
 *
 * Only conversations updated within the window and containing at least one
 * message are counted. Each message contributes `decay * roleWeight` per
 * token, where `decay = exp(-ageDays / windowDays)`. Counts are normalized
 * (`weight = count / sum(counts)`) and the top `maxTerms` terms are kept.
 */
export function extractTaste(
  conversations: Conversation[],
  options: { windowDays?: number; maxTerms?: number } = {},
): TasteProfile {
  const windowDays = options.windowDays ?? 14
  const maxTerms = options.maxTerms ?? 30
  const nowMs = Date.now()
  const cutoffMs = nowMs - windowDays * DAY_MS
  const counts = new Map<string, number>()
  let sourceCount = 0

  for (const conversation of conversations) {
    if (!conversation.messages || conversation.messages.length === 0) continue
    const updatedMs = Date.parse(conversation.updatedAt)
    if (Number.isNaN(updatedMs)) continue
    if (updatedMs < cutoffMs || updatedMs > nowMs) continue

    const ageDays = (nowMs - updatedMs) / DAY_MS
    const decay = Math.exp(-ageDays / windowDays)
    for (const message of conversation.messages) {
      const contribution = decay * (ROLE_WEIGHT[message.role] ?? 1)
      for (const term of tokenize(message.text)) {
        counts.set(term, (counts.get(term) ?? 0) + contribution)
      }
    }
    sourceCount += 1
  }

  const total = [...counts.values()].reduce((sum, count) => sum + count, 0)
  const terms: TasteTerm[] = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, maxTerms)
    .map(([term, count]) => ({ term, weight: total > 0 ? count / total : 0 }))

  return {
    schemaVersion: 1,
    updatedAt: new Date(nowMs).toISOString(),
    terms,
    sourceCount,
    windowDays,
  }
}

/**
 * Merge a previous taste profile with a newer one using
 * `merged = prev * (1 - weightNext) + next * weightNext` per term,
 * capped to `options.maxTerms` (default 30) and re-normalized afterwards.
 * `sourceCount` and `updatedAt` come from `next`.
 */
export function mergeTaste(
  prev: TasteProfile,
  next: TasteProfile,
  weightNext = 0.6,
  options: { maxTerms?: number } = {},
): TasteProfile {
  const maxTerms = options.maxTerms ?? 30
  const merged = new Map<string, number>()
  for (const { term, weight } of prev.terms) merged.set(term, weight * (1 - weightNext))
  for (const { term, weight } of next.terms) {
    merged.set(term, (merged.get(term) ?? 0) + weight * weightNext)
  }
  const topEntries = [...merged.entries()]
    .filter(([, weight]) => weight > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, Math.max(0, maxTerms))
  const total = topEntries.reduce((sum, [, count]) => sum + count, 0)
  const terms: TasteTerm[] = topEntries.map(([term, weight]) => ({
    term,
    weight: total > 0 ? weight / total : 0,
  }))
  return {
    schemaVersion: 1,
    updatedAt: next.updatedAt,
    terms,
    sourceCount: next.sourceCount,
    windowDays: next.windowDays,
  }
}
