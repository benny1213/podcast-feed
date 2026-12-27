# Podcast Feed — Core 库契约（冻结版 v1）

本文档是 `packages/core`（npm 名 `@podcast-feed/core`）与 `packages/plugin`（DSH bundle）之间的**接口契约**。
core 子代理按此实现，plugin 子代理按此消费。任何人改签名必须同时改本文档并在最终集成时复核。

## 包元信息

- 包名：`@podcast-feed/core`
- 类型：纯 ESM TypeScript 库，构建产物 `dist/index.js`（+ `dist/*.js` 模块），带 `.d.ts`
- 运行时依赖：仅 `fast-xml-parser`。**禁止**其他运行时依赖（不要引入 axios、node-fetch 等；HTTP 全部走注入的 `fetch`）
- 开发依赖：`typescript`、`vitest`、`tsx`（可选）
- 目标：Node >= 18（DSH 0.3.x 为 Electron Node 环境，有全局 `fetch`；core 不直接依赖 Node 特有模块，以便未来跑在浏览器）
- 语言：代码注释/类型名英文，用户可见字符串（reason 文案等）用英文短句（plugin 层负责中文）

## 类型定义（全部从包根导出）

```ts
// ===== 对话与口味画像 =====

/** 一条会话消息 */
export interface ConversationMessage {
  role: 'user' | 'assistant'
  text: string
}

/** 一段近期的 AI 对话（一次会话） */
export interface Conversation {
  id: string
  title?: string
  /** ISO 8601 时间戳，会话最后更新时间 */
  updatedAt: string
  messages: ConversationMessage[]
}

/** 单个口味词项 */
export interface TasteTerm {
  /** 词或词对（如 "ai"、"科技"、"人工智能"） */
  term: string
  /** 权重，0 < w <= 1，画像内做归一化使总和 ≈ 1 */
  weight: number
}

/** 口味画像（持久化主结构） */
export interface TasteProfile {
  schemaVersion: 1
  /** ISO 8601，最近一次扫描时间 */
  updatedAt: string
  terms: TasteTerm[]
  /** 参与统计的会话数 */
  sourceCount: number
  /** 扫描窗口天数 */
  windowDays: number
}

// ===== 播客目录 =====

export type PodcastProvider = 'spotify' | 'rss' | 'xiaoyuzhou'

/** 一档播客节目（show） */
export interface PodcastShow {
  /** provider 内唯一 id：spotify:<id> 或 feedUrl 本身（rss/xiaoyuzhou） */
  id: string
  provider: PodcastProvider
  title: string
  description: string
  author?: string
  imageUrl?: string
  /** rss / xiaoyuzhou 的订阅地址 */
  feedUrl?: string
  categories: string[]
}

/** 单集节目 */
export interface PodcastEpisode {
  id: string
  showId: string
  title: string
  description: string
  audioUrl?: string
  /** ISO 8601 */
  publishedAt?: string
  durationSec?: number
  imageUrl?: string
}

/** 打分结果 */
export interface ScoredItem<T> {
  item: T
  /** 0..1 */
  score: number
  /** 为什么推荐（1~3 条英文短句，如 'matches topic "ai" (weight 0.31)'） */
  reasons: string[]
}

// ===== 音乐 =====

/** 一首音乐曲目 */
export interface MusicTrack {
  /** spotify:<id> */
  id: string
  title: string
  /** 逗号分隔的艺人名 */
  artist: string
  album: string
  imageUrl?: string
  durationSec?: number
}

// ===== 播放列表 =====

export interface PlaylistItem {
  title: string
  /** show 名 */
  showTitle?: string
  author?: string
  audioUrl?: string
  imageUrl?: string
  /** spotify:episode:<id> */
  spotifyUri?: string
}

export interface PlaylistDraft {
  title: string
  description: string
  items: PlaylistItem[]
  /** ISO 8601 */
  createdAt: string
  providerTarget: 'm3u' | 'spotify' | 'none'
}
```

## 函数契约

### 文本与口味

```ts
/** 分词：英文单词 + CJK 大二元组（bigram），去停用词，统一小写。
 *  对 "人工智能" 产出 ["人工", "工智", "智能"] 形式的二元组。返回去重后的词表。 */
export function tokenize(text: string, options?: { stopwords?: string[] }): string[]

/** 默认停用词表（中英混合，导出供测试与复用） */
export const DEFAULT_STOPWORDS: string[]

export function extractTaste(
  conversations: Conversation[],
  options?: {
    /** 只统计 windowDays 天内更新的会话；默认 14 */
    windowDays?: number
    /** 最多保留的词项数；默认 30 */
    maxTerms?: number
  },
): TasteProfile

export function mergeTaste(
  prev: TasteProfile,
  next: TasteProfile,
  weightNext?: number,
  options?: { maxTerms?: number },
): TasteProfile
// weightNext 默认 0.6：merged = prev * (1 - w) + next * w，按 term 加权合并、截断至 maxTerms（默认 30）后重新归一化，
// sourceCount 取 next.sourceCount，updatedAt 取 next.updatedAt。
```

`extractTaste` 行为要求（测试要覆盖）：
- 只统计 `updatedAt` 在窗口内且 `messages.length > 0` 的会话
- 用户消息权重高于助手消息（user × 2.0，assistant × 1.0）
- 新会话权重衰减：`decay = exp(-ageDays / windowDays)`，ageDays 按 `updatedAt` 计算；每条消息的计数乘以 `decay * roleWeight`
- 词频统计用整数权重相加，最后归一化：`weight = count / sum(counts)`，按 count 降序取前 `maxTerms`
- 空输入返回 `{ schemaVersion: 1, updatedAt: now, terms: [], sourceCount: 0, windowDays }`

### 打分与推荐

```ts
/** 对一批 show 打分：title×1.0 + description×0.6 + author×0.4 + categories×0.8，
 *  命中任一画像 term（全小写匹配；1~2 字符纯 ASCII 字母数字词采用非 ASCII 字母数字词边界防误伤）则累加该 term 权重 × 该字段系数；
 *  score 归一化到 0..1（除以理论最大命中）。reasons 按权重列出命中 term（最多 3 条）。
 *  输出按 score 降序。 */
export function scoreShows(shows: PodcastShow[], taste: TasteProfile): ScoredItem<PodcastShow>[]

/** 对一批 episode 打分：字段系数 title×1.0 + description×0.6 + showTitle×0.5。
 *  输出按 score 降序。 */
export function scoreEpisodes(
  episodes: PodcastEpisode[],
  shows: Record<string, PodcastShow> | Map<string, PodcastShow>,
  taste: TasteProfile,
): ScoredItem<PodcastEpisode>[]

export function recommend(
  shows: PodcastShow[],
  episodes: PodcastEpisode[],
  taste: TasteProfile,
  options?: { limit?: number }, // 默认 8，分别对 shows / episodes 截断
): { shows: ScoredItem<PodcastShow>[]; episodes: ScoredItem<PodcastEpisode>[] }
```

### Feed（OPML / RSS）

```ts
export interface OpmlOutline {
  title: string
  feedUrl: string
}

export function parseOpml(xml: string): { title?: string; shows: OpmlOutline[] }
export function buildOpml(shows: OpmlOutline[], options?: { title?: string }): string
// buildOpml 产出标准 OPML 2.0（head/title、dateCreated、body，outline type="rss" text=title xmlUrl=feedUrl）

export interface ParsedRss {
  title: string
  description?: string
  imageUrl?: string
  episodes: Array<{
    title: string
    description: string
    audioUrl?: string
    publishedAt?: string
    durationSec?: number
  }>
}

export function parseRss(xml: string): ParsedRss
// 使用 fast-xml-parser（ignoreAttributes: false, attributeNamePrefix 默认）。
// 兼容 RSS 2.0 `<item><enclosure url=…>`；itunes:image / <image><url> 取封面；
// publishedAt 取 pubDate（RFC 2822，用 Date.parse 容错）；durationSec 解析 itunes:duration（"MM:SS" / "HH:MM:SS" / 秒）。
```

### 播放列表（M3U）

```ts
export function buildM3u(items: PlaylistItem[], options?: { title?: string }): string
// #EXTM3U 头 + #EXTINF:秒,作者 - 标题（无时长则 -1）+ audioUrl / spotifyUri；title 时加 #PLAYLIST:<title>

export function parseM3u(text: string): PlaylistItem[]
```

### Spotify 客户端

```ts
export interface SpotifyCredentials {
  accessToken: string
  /** epoch ms，可选 */
  expiresAt?: number
}

export class SpotifyApi {
  constructor(
    credentials: SpotifyCredentials | (() => Promise<SpotifyCredentials>),
    fetchImpl?: typeof fetch,   // 测试注入
  )
  async me(): Promise<{ id: string; displayName: string }>
  async searchShows(query: string, limit?: number): Promise<PodcastShow[]>        // /v1/search?type=show
  async searchEpisodes(query: string, limit?: number): Promise<PodcastEpisode[]>  // /v1/search?type=episode
  async searchTracks(query: string, limit?: number): Promise<MusicTrack[]>        // /v1/search?type=track
  async createPlaylist(userId: string, name: string, description?: string): Promise<{ id: string; uri: string; externalUrl: string }>
  async addEpisodes(playlistId: string, episodeUris: string[]): Promise<{ snapshotId: string }>
}

export class SpotifyApiError extends Error {
  status: number
  body: string
}
```

- baseURL `https://api.spotify.com/v1`，`Authorization: Bearer <token>`；凭据为函数时每次调用前取最新
- 非 2xx 抛 `SpotifyApiError`（含 status 与 body 摘要）；401 时 message 提示 token 过期
- **2026-02 端点迁移（已适配）**：`createPlaylist` 使用 `POST /me/playlists`（`userId` 参数保留但忽略），`addEpisodes` 使用 `POST /playlists/{id}/items`；旧端点（`/users/{id}/playlists`、`/playlists/{id}/tracks`）对 development-mode 应用返回 403
- `searchShows` 映射：`{ id: 'spotify:'+id, provider: 'spotify', title: name, description, author: publisher, imageUrl: images[0]?.url, categories: [] }`
- `searchEpisodes` 映射：`{ id: 'spotify:'+id, showId: 'spotify:'+show.id（show 为 null 时用 'spotify:episode:'+id）, title: name, description, audioUrl: audio_preview_url ?? undefined, publishedAt: release_date, durationSec: Math.round(duration_ms/1000), imageUrl: images[0]?.url }`
- `searchTracks` 映射：`{ id: 'spotify:'+id, title: name, artist: artists[].name 逗号连接, album: album.name, imageUrl: album.images[0]?.url, durationSec: Math.round(duration_ms/1000) }`
- `createPlaylist`：POST /me/playlists；`addEpisodes`：POST /playlists/{id}/items，body `{ uris }`，最多单批 100 条（超出分片）

### 小宇宙适配器

```ts
export interface XiaoyuzhouLibrary {
  shows: PodcastShow[]           // provider: 'xiaoyuzhou'，id 用 feedUrl（无则 'xiaoyuzhou:'+title）
  importedAt: string
}

/** 从小宇宙 App 导出的 OPML 构建订阅库 */
export function xiaoyuzhouImportOpml(opmlXml: string): XiaoyuzhouLibrary
/** 纯离线：小宇宙无公开 API，本函数只做 OPML 导入；RSS 抓取由 plugin 层经 parseRss 完成 */
```

### 播放列表草稿

```ts
export function draftPlaylist(options: {
  title: string
  episodes: ScoredItem<PodcastEpisode>[]
  shows: Record<string, PodcastShow> | Map<string, PodcastShow>
  providerTarget?: 'm3u' | 'spotify' | 'none'   // 默认 'm3u'
  limit?: number                                 // 默认 10
}): PlaylistDraft
// 取 episodes 前 limit 条（score 降序），PlaylistItem 从 episode + show 组装：
// title、showTitle（show.title）、audioUrl / spotifyUri（episode.id 以 'spotify:' 开头时）、imageUrl。
```

## 导出要求

- 根 `index.ts` 重导出上述全部符号；`package.json` exports：`"."` → `./dist/index.js`（types `./dist/index.d.ts`），`"./package.json"`
- `files`: `["dist"]`；`main`/`module`/`types` 指向 dist
- 所有函数必须带简短 JSDoc

## 测试要求（vitest，`packages/core/tests/`）

每个模块一个 spec，必须覆盖（验收基线）：

1. `tokenize.spec.ts`：中英混合、CJK bigram、停用词过滤、大小写
2. `extract.spec.ts`：权重（user×2）、时间衰减、窗口过滤、归一化、空输入、mergeTaste
3. `score.spec.ts`：scoreShows / scoreEpisodes 排序与 reasons、recommend 截断
4. `opml.spec.ts`：parseOpml / buildOpml 往返（fixtures 用 `tests/fixtures/xiaoyuzhou.opml`）
5. `rss.spec.ts`：parseRss 解析真实结构 fixture（`tests/fixtures/feed.rss`，含 enclosure、pubDate、itunes:duration、image）
6. `m3u.spec.ts`：buildM3u / parseM3u 往返
7. `spotify.spec.ts`：注入 mock fetch（node:test 风格手写即可，不引入 msw），覆盖 search 映射、createPlaylist、addEpisodes 分片、401/500 错误
8. `recommend.spec.ts`：draftPlaylist 组装（m3u 与 spotify 两种 target）

全部测试不访问网络。fixtures 文件自建（小宇宙 OPML 仿真、播客 RSS 仿真，内容为虚构节目）。
