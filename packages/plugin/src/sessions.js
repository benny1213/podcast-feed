/**
 * Defensive extraction of conversation text from dsh-session log events.
 * Unknown shapes are skipped; nothing here ever throws on malformed data.
 * @module
 */

/** Concatenate the text of message content (a string or a content-block array). */
export function contentText(content) {
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .filter((block) => block !== null && typeof block === 'object' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('\n')
  }
  return ''
}

/** Extract the visible text of one session event, or '' for non-text events. */
export function extractEventText(event) {
  try {
    if (event?.type === 'user/message') {
      // Synthetic injections (time/runtime context, skill catalogs, subagent
      // notices, approval records) are infrastructure noise, not listening
      // taste. Real human prompts carry source.kind === 'user'; legacy logs
      // may use the string 'prompt' or omit source entirely — keep those.
      const source = event.data?.source
      if (source !== undefined) {
        const kind = typeof source === 'string' ? source : source?.kind
        if (kind !== 'user' && kind !== 'prompt') return ''
      }
      return contentText(event.data?.content)
    }
    if (event?.type === 'assistant/message') {
      const blocks = event.data?.message?.content
      if (!Array.isArray(blocks)) return ''
      return blocks
        .filter((block) => block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
        .map((block) => block.text)
        .join('\n')
    }
    return ''
  } catch {
    return ''
  }
}

/** Latest event time in epoch ms, or undefined when the log has none. */
export function lastEventTime(events) {
  let latest = Number.NEGATIVE_INFINITY
  for (const event of Array.isArray(events) ? events : []) {
    const time = event?.time
    if (typeof time === 'number' && Number.isFinite(time) && time > latest) latest = time
  }
  return Number.isFinite(latest) ? latest : undefined
}

/**
 * Build a core Conversation from a SessionLogSnapshot. The session
 * `updatedAt` is derived from the newest event time.
 * @param snapshot - SessionLogSnapshot from sessionQuery.readSession.
 */
export function snapshotToConversation(snapshot) {
  const sessionId = snapshot?.session?.id
  const events = Array.isArray(snapshot?.events) ? snapshot.events : []
  const messages = []
  for (const event of events) {
    const text = extractEventText(event)
    if (text.trim() === '') continue
    if (event.type === 'user/message') messages.push({ role: 'user', text })
    else if (event.type === 'assistant/message') messages.push({ role: 'assistant', text })
  }
  const latest = lastEventTime(events)
  const conversation = {
    id: typeof sessionId === 'string' ? sessionId : String(sessionId ?? ''),
    messages,
  }
  if (latest !== undefined) conversation.updatedAt = new Date(latest).toISOString()
  return conversation
}
