/**
 * Shared helpers: path resolution, RSS fetch with timeout, local dates, and
 * the generic tool-call presentation cards.
 * @module
 */
import { isAbsolute, resolve, relative } from 'node:path'

/** One plain-text model content block. */
export function textBlock(text) {
  return [{ type: 'text', text }]
}

/** Generic pending-call card: the tool name as title, key arguments as content. */
export function presentCall(title, summary) {
  return { card: 'generic', title, content: textBlock(summary) }
}

/** Generic completed card: the tool's own rendered markdown result. */
export function presentResult(_args, result) {
  const content = Array.isArray(result?.content) ? result.content : []
  return { card: 'generic', content }
}

/** Drop undefined fields so canonical values stay lossless JSON. */
export function compact(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined))
}

/** Resolve the session working directory; falls back to process.cwd(). */
export async function resolveSessionCwd(services, exec) {
  const workingDirectory = services?.workingDirectory
  if (workingDirectory !== undefined) {
    try {
      const cwd = await workingDirectory.ensure(exec?.agent, exec?.signal)
      if (typeof cwd === 'string' && cwd.length > 0) return cwd
    } catch {
      // fall through to the process cwd
    }
  }
  return process.cwd()
}

/** Resolve a write path strictly inside the session cwd; undefined when it escapes. */
export function resolveInsideCwd(requestedPath, cwd) {
  const base = resolve(cwd)
  const absolute = isAbsolute(requestedPath) ? resolve(requestedPath) : resolve(base, requestedPath)
  const rel = relative(base, absolute)
  if (rel === '') return absolute
  if (rel.startsWith('..') || isAbsolute(rel)) return undefined
  return absolute
}

/** Fetch a feed with a hard timeout (node fetch). Default 10 s. */
export async function fetchRss(feedUrl, fetchImpl, timeoutMs = 10000) {
  const response = await fetchImpl(feedUrl, {
    signal: AbortSignal.timeout(timeoutMs),
    headers: { accept: 'application/rss+xml, application/xml, text/xml, */*' },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return response.text()
}

/** Local calendar date as YYYY-MM-DD. */
export function localDate() {
  const now = new Date()
  const year = now.getFullYear()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Format a 0..1 score as a two-decimal string. */
export function formatScore(score) {
  return Number.isFinite(score) ? score.toFixed(2) : '0.00'
}
