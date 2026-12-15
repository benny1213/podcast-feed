// Deterministic end-to-end demo of the Podcast Feed DSH plugin.
// Drives the REAL plugin code (packages/plugin/index.js) with a fake ctx:
// fixtures from demos/fixtures, in-memory credentials/storage, fake HTTP
// (RSS feeds + Spotify API) through a stubbed global fetch. No network.
//
// Run: node ./run-demo.mjs
import { registerHooks } from 'node:module'
import { readFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolve as stubResolve } from './loader.mjs'

registerHooks({ resolve: stubResolve })

const here = dirname(fileURLToPath(import.meta.url))
const root = join(here, '..')
const fixtures = join(here, 'fixtures')
const outDir = join(here, 'out')

// ---------- fake ctx ----------
function makeFakeCtx({ sessionQuery, credentials, storageDomain, cwd }) {
  const tools = []
  const promptSections = []
  const cleanup = []
  const ctx = {
    _tools: tools,
    tools: { register: (t) => { tools.push(t); return () => {} } },
    systemPrompt: { section: (s) => { promptSections.push(s); return () => {} } },
    get: (key) => ({ sessionQuery, credentials, storageDomain, workingDirectory: undefined }[key]),
    inject: (keys, cb) => {
      const services = {}
      for (const k of keys) {
        const v = { sessionQuery, credentials, storageDomain }[k]
        if (v !== undefined) services[k] = v
      }
      if (Object.keys(services).length === keys.length) {
        const dispose = cb(services)
        if (typeof dispose === 'function') cleanup.push(dispose)
      }
    },
    effect: (fn) => { const d = fn(); if (typeof d === 'function') cleanup.push(d) },
    on: () => () => {},
    logger: { warn: () => {}, info: () => {}, error: () => {} },
    fiber: { entry: undefined, state: 1 },
    baseDir: root,
    workingDirectory: { ensure: async () => cwd },
  }
  return { ctx, tools, promptSections, cleanup }
}

function makeFakeCredentials() {
  const records = new Map()
  return {
    readRecord: async (key) => records.get(key),
    describeRecord: async (key) => (records.has(key) ? { configured: true, writable: true } : { configured: false, writable: true }),
    modifyRecord: async (key, mutate) => { const next = await mutate(records.get(key)); if (next === undefined) records.delete(key); else records.set(key, next); return next },
    deleteRecord: async (key) => { records.delete(key) },
    listRecords: async () => [...records.keys()].map((key) => ({ key })),
  }
}

// ---------- session fixtures ----------
async function makeFakeSessionQuery() {
  const conversations = JSON.parse(await readFile(join(fixtures, 'conversations.json'), 'utf8')).conversations
  const sessions = conversations.map((c) => {
    const events = []
    let seq = 1
    const maxTime = Date.parse(c.updatedAt)
    for (const m of c.messages) {
      const time = maxTime - (c.messages.length - seq) * 60000
      if (m.role === 'user') {
        events.push({ type: 'user/message', time, seq: seq++, data: { content: [{ type: 'text', text: m.text }] } })
      } else {
        events.push({ type: 'assistant/message', time, seq: seq++, data: { message: { content: [{ type: 'text', text: m.text }] } } })
      }
    }
    return { id: c.id, title: c.title, updatedAt: c.updatedAt, events }
  })
  return {
    listSessions: async () => sessions.map((s) => ({
      header: { id: s.id, createdAt: Date.parse(s.updatedAt) - 86400000, version: 4 },
      live: false,
      persisted: true,
    })),
    readSession: async (id) => {
      const s = sessions.find((x) => x.id === id)
      if (!s) throw new Error(`no session ${id}`)
      return {
        session: { id: s.id, createdAt: Date.parse(s.updatedAt) - 86400000, version: 4 },
        inheritedEventCount: 0,
        events: s.events.map((e) => ({ ...e, data: e.data })),
      }
    },
    readTitle: async (id) => sessions.find((x) => x.id === id)?.title,
  }
}

// ---------- fake HTTP: RSS feeds + Spotify API ----------
function makeFakeFetch() {
  const feeds = {
    'https://feeds.example.com/guigu101.xml': {
      title: '硅谷101',
      episodes: [
        { title: 'E128｜OpenAI 与 Anthropic 的竞争走到哪一步了', description: '聊 OpenAI、Anthropic、AI 创业、大模型竞争格局。', audioUrl: 'https://cdn.example.com/guigu/e128.mp3' },
        { title: 'E127｜AI 芯片战争：英伟达的护城河', description: '芯片、算力、英伟达、AI 硬件。', audioUrl: 'https://cdn.example.com/guigu/e127.mp3' },
        { title: 'E126｜硅谷裁员潮中的普通工程师', description: '裁员、职业发展。', audioUrl: 'https://cdn.example.com/guigu/e126.mp3' },
      ],
    },
    'https://feeds.example.com/whatsnext.xml': {
      title: "What's Next｜科技早知道",
      episodes: [
        { title: 'AI 创业者的钱都花在哪了', description: 'AI 创业、融资、商业模式。', audioUrl: 'https://cdn.example.com/whatsnext/ai-money.mp3' },
        { title: '产品经理如何与工程师协作', description: '产品设计、协作、独立开发。', audioUrl: 'https://cdn.example.com/whatsnext/pm-eng.mp3' },
      ],
    },
    'https://feeds.example.com/pmthink.xml': {
      title: '产品沉思录',
      episodes: [
        { title: '独立开发者的产品方法论', description: '独立开发、产品设计、一人公司。', audioUrl: 'https://cdn.example.com/pmthink/indie.mp3' },
      ],
    },
    'https://feeds.example.com/steveshuo.xml': {
      title: 'Steve说',
      episodes: [
        { title: '心理学视角下的焦虑与睡眠', description: '心理学、焦虑、睡眠、放松。', audioUrl: 'https://cdn.example.com/steveshuo/sleep.mp3' },
      ],
    },
    'https://feeds.example.com/luanfanshu.xml': {
      title: '乱翻书',
      episodes: [{ title: '重读《人类简史》', description: '人文、历史、读书。', audioUrl: 'https://cdn.example.com/luanfanshu/sapiens.mp3' }],
    },
    'https://feeds.example.com/wuren.xml': {
      title: '无人知晓',
      episodes: [{ title: '投资是一场修行', description: '投资、心态。', audioUrl: 'https://cdn.example.com/wuren/invest.mp3' }],
    },
  }

  let playlistIdCounter = 0
  const spotifyPlaylists = []

  const json = (data, status = 200) => ({
    ok: status >= 200 && status < 300,
    status,
    text: async () => JSON.stringify(data),
    json: async () => data,
  })

  return async (url, init = {}) => {
    const target = String(url)
    const method = (init.method ?? 'GET').toUpperCase()

    const feed = feeds[target]
    if (feed) {
      const items = feed.episodes.map((e, i) => `    <item><title>${e.title}</title><description>${e.description}</description><enclosure url="${e.audioUrl}" type="audio/mpeg" length="0"/><pubDate>Sat, ${String(13 - i).padStart(2, '0')} Dec 2026 08:00:00 GMT</pubDate></item>`).join('\n')
      const xml = `<?xml version="1.0"?><rss version="2.0"><channel><title>${feed.title}</title><description>demo feed</description><image><url>https://cdn.example.com/${encodeURIComponent(feed.title)}.jpg</url></image>${items}</channel></rss>`
      return { ok: true, status: 200, text: async () => xml, json: async () => ({}) }
    }

    if (target === 'https://api.spotify.com/v1/me') {
      return json({ id: 'demo-user', display_name: 'Demo User' })
    }
    const trackSearch = target.match(/^https:\/\/api\.spotify\.com\/v1\/search\?type=track&q=(.+)$/)
    if (trackSearch) {
      const q = decodeURIComponent(trackSearch[1]).split('&')[0]
      const id = `spotify:track:demo-${[...q].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7).toString(36)}`
      return json({ tracks: { items: [{ id, name: `${q} · 夜行电台`, artists: [{ name: 'Demo Artist' }], album: { name: 'Night Drive', images: [] }, duration_ms: 240000 }] } })
    }
    const search = target.match(/^https:\/\/api\.spotify\.com\/v1\/search\?type=episode&q=(.+)$/)
    if (search) {
      const q = decodeURIComponent(search[1]).split('&')[0]
      const id = `spotify:episode:demo-${[...q].reduce((h, c) => (h * 31 + c.codePointAt(0)) >>> 0, 7).toString(36)}`
      return json({ episodes: { items: [{ id, name: q, description: q, duration_ms: 1800000, release_date: '2026-12-13', audio_preview_url: null, images: [], show: { id: 'spotify:show:demo', name: q } }] } })
    }
    const playlistCreate = target.match(/^https:\/\/api\.spotify\.com\/v1\/me\/playlists$/)
    if (playlistCreate && method === 'POST') {
      const body = JSON.parse(init.body ?? '{}')
      const id = `playlist-${++playlistIdCounter}`
      spotifyPlaylists.push({ id, ...body })
      return json({ id, uri: `spotify:playlist:${id}`, external_urls: { spotify: `https://open.spotify.com/playlist/${id}` }, name: body.name })
    }
    const playlistAdd = target.match(/^https:\/\/api\.spotify\.com\/v1\/playlists\/([^/]+)\/items$/)
    if (playlistAdd && method === 'POST') {
      const body = JSON.parse(init.body ?? '{}')
      return json({ snapshot_id: `snap-${playlistAdd[1]}-${(body.uris ?? []).length}` })
    }
    return { ok: false, status: 404, text: async () => 'not found', json: async () => ({}) }
  }
}

// ---------- presentation ----------
const step = (title) => console.log('\n' + '═'.repeat(72) + `\n▶ ${title}\n` + '═'.repeat(72))
const show = (result) => console.log(JSON.stringify(result, null, 2))

async function runTool(ctx, name, args) {
  const tool = ctx._tools.find((t) => t.name === name)
  if (!tool) throw new Error(`tool not registered: ${name}`)
  const exec = { agent: undefined, callId: 'demo', rootCallId: 'demo', signal: new AbortController().signal }
  return tool.execute(args, exec)
}

async function main() {
  const cwd = root
  const sessionQuery = await makeFakeSessionQuery()
  const credentials = makeFakeCredentials()
  const { ctx } = makeFakeCtx({ sessionQuery, credentials, storageDomain: undefined, cwd })
  globalThis.fetch = makeFakeFetch()

  const { apply } = await import(join(root, 'packages/plugin/index.js'))
  apply(ctx, {})

  await mkdir(outDir, { recursive: true })

  step('1 · podcast_scan_memory — learn taste from recent conversations')
  show(await runTool(ctx, 'podcast_scan_memory', { days: 14, maxSessions: 10 }))

  step('2 · podcast_library_import — import Xiaoyuzhou OPML export')
  show(await runTool(ctx, 'podcast_library_import', { opmlPath: join(fixtures, 'library.opml') }))

  step('3 · podcast_recommend — rank shows & episodes against taste')
  show(await runTool(ctx, 'podcast_recommend', { limit: 6 }))

  step('4 · podcast_playlist_build → m3u file')
  show(await runTool(ctx, 'podcast_playlist_build', { name: 'Demo 播单 · AI 与产品', limit: 8, path: join(outDir, 'demo-playlist.m3u') }))

  step('5 · podcast_spotify_token — store a local token')
  show(await runTool(ctx, 'podcast_spotify_token', { action: 'set', token: 'demo-access-token' }))

  step('6 · podcast_playlist_build → push to Spotify (mix "podcast")')
  show(await runTool(ctx, 'podcast_playlist_build', { name: 'Demo 播单 · Spotify', limit: 5, target: 'spotify', mix: 'podcast' }))

  step('7 · podcast_playlist_build → mixed music + podcasts (default mix)')
  show(await runTool(ctx, 'podcast_playlist_build', { name: 'Demo 播单 · 音乐播客混搭', limit: 6, target: 'spotify' }))

  console.log('\n' + '─'.repeat(72) + '\ngenerated m3u playlist file:\n' + '─'.repeat(72))
  console.log(await readFile(join(outDir, 'demo-playlist.m3u'), 'utf8'))
}

await main()
