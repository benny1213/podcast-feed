import { asRecord, createXmlParser, toText } from './xml.js'
import type { OpmlOutline } from './types.js'

/** Recursively collect every outline that carries an xmlUrl attribute. */
function walkOutlines(node: unknown, out: OpmlOutline[]): void {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const child of node) walkOutlines(child, out)
    return
  }
  const record = asRecord(node)
  const xmlUrl = toText(record['@_xmlUrl'] ?? record['@_xmlurl'])
  if (xmlUrl) {
    const title =
      toText(record['@_text'] ?? record['@_TEXT']) ??
      toText(record['@_title'] ?? record['@_TITLE']) ??
      ''
    out.push({ title, feedUrl: xmlUrl })
  }
  const children = record['outline']
  if (Array.isArray(children)) {
    for (const child of children) walkOutlines(child, out)
  } else if (children) {
    walkOutlines(children, out)
  }
}

/** Parse an OPML document into its title and feed outlines. */
export function parseOpml(xml: string): { title?: string; shows: OpmlOutline[] } {
  const doc = asRecord(createXmlParser().parse(xml))
  const opml = asRecord(doc['opml'] ?? doc)
  const head = asRecord(opml['head'])
  const body = asRecord(opml['body'])

  const shows: OpmlOutline[] = []
  walkOutlines(body['outline'], shows)

  const result: { title?: string; shows: OpmlOutline[] } = { shows }
  const title = toText(head['title'])
  if (title) result.title = title
  return result
}

/** Escape a string for use inside an XML attribute or text node. */
function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

/**
 * Build a standard OPML 2.0 document (head/title, dateCreated, body) with one
 * `outline type="rss" text=title xmlUrl=feedUrl` entry per show.
 */
export function buildOpml(shows: OpmlOutline[], options: { title?: string } = {}): string {
  const title = options.title ?? ''
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<opml version="2.0">',
    '  <head>',
    `    <title>${escapeXml(title)}</title>`,
    `    <dateCreated>${new Date().toUTCString()}</dateCreated>`,
    '  </head>',
    '  <body>',
  ]
  for (const show of shows) {
    lines.push(
      `    <outline type="rss" text="${escapeXml(show.title)}" xmlUrl="${escapeXml(show.feedUrl)}"/>`,
    )
  }
  lines.push('  </body>', '</opml>')
  return lines.join('\n') + '\n'
}
