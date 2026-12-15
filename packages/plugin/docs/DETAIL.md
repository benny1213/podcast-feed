# Podcast Feed / 播客雷达

Podcast Feed learns your listening taste from your recent AI conversations — locally, on this machine — and turns it into podcast recommendations and playlists for Spotify and Xiaoyuzhou.

播客雷达 Podcast Feed 从你近期与 AI 的对话中学习收听口味（全部在本机完成，对话内容不出本机），生成播客推荐与 Spotify / 小宇宙播放列表。

## How it works / 工作原理

1. `podcast_scan_memory` reads your recent sessions and builds a taste profile from local word-frequency statistics with time decay. The profile is persisted on this machine only.
2. `podcast_library_import` imports your Xiaoyuzhou subscriptions from an OPML export (小宇宙 App → 设置 → 通用 → 导出 OPML).
3. `podcast_recommend` scores the library against the taste profile and fetches recent episodes from RSS feeds; with `mix` set to `music`/`mixed` (default) it also returns ranked Spotify music tracks.
4. `podcast_playlist_build` writes an M3U file for your podcast player, or creates a Spotify playlist of podcasts, music, or an interleaved mix (default `mixed`).

## The six tools / 六个工具

| Tool | Purpose / 用途 |
| --- | --- |
| `podcast_scan_memory` | Scan recent sessions (window in `days`, default 14) and merge the learned taste profile into storage. 扫描近期会话学习口味并持久化。 |
| `podcast_taste` | Read-only overview: profile, library size, Spotify token status. 只读总览：画像、曲库大小、Spotify 令牌状态。 |
| `podcast_library_import` | Import a Xiaoyuzhou OPML export (deduplicated by feed URL). 导入小宇宙 OPML（按订阅地址去重）。 |
| `podcast_recommend` | Rank shows and episodes; RSS feed failures are annotated, never fatal. `mix` adds ranked Spotify music tracks (`music`/`mixed`, default `mixed`). 按口味给节目与单集打分；RSS 抓取失败会标注而不会中断；`mix` 参数可附带 Spotify 音乐推荐。 |
| `podcast_playlist_build` | Build an M3U file (inside the session working directory) or a Spotify playlist. `mix` selects `podcast`（仅播客）/ `music`（仅音乐）/ `mixed`（穿插，默认）. 制作 M3U 播放列表（限定在工作目录内）或 Spotify 播放列表；`mix` 选择纯播客、纯音乐或穿插（默认穿插）。 |
| `podcast_spotify_token` | `set` / `clear` / `status` for the Spotify access token. 管理 Spotify access token 的存储、清除与状态查询。 |

## Typical agent dialogue / 典型 Agent 对话

> 用户：帮我把小宇宙的订阅整理成一个通勤播放列表。
>
> Agent：
> 1. 调用 `podcast_scan_memory`（days=14）——从最近对话学到「AI、科技、播客」等口味；
> 2. 调用 `podcast_library_import`，opmlPath 指向小宇宙导出的 OPML；
> 3. 调用 `podcast_recommend` 得到排序后的节目与单集；
> 4. 调用 `podcast_playlist_build`（target=m3u）把 M3U 写进会话工作目录。

> User: Make me a Spotify playlist from my subscriptions.
>
> Agent: first `podcast_spotify_token` with action "set" and the user's access token, then `podcast_scan_memory`, `podcast_library_import`, `podcast_recommend`, and finally `podcast_playlist_build` with target "spotify". When the user does not specify podcasts or music, keep the default `mix` "mixed" (interleaved episodes and tracks).

## Limitations / 限制（如实说明）

- **Xiaoyuzhou has no public write API.** 小宇宙没有公开 API：只能「OPML 导入 + RSS 抓取生成 M3U」，无法把播放列表写回小宇宙账号。
- **Spotify needs your own OAuth token.** Spotify 需要用户自备 access token（在 Spotify Developer Dashboard 创建应用获取）；token 只保存在本机凭据库，工具输出绝不包含 token 明文。
- **Empty library falls back to Spotify search.** 订阅库为空但有 token 时，`podcast_recommend` / `podcast_playlist_build` 会直接用口味词（或 `queries` 参数指定的查询，最多 4 个）搜索 Spotify 节目、单集与歌曲。
- **Music mixes are Spotify-only.** 纯音乐（`mix: "music"`）只能生成 Spotify 播放列表；M3U 文件只能容纳有音频直链的播客单集（`mixed` 模式下自动降级为仅单集并注明）。
- **Spotify uses the Feb-2026 endpoints.** 已适配 2026 年 2 月的端点迁移（`POST /me/playlists`、`POST /playlists/{id}/items`），development-mode 应用同样可用。
- **Networks that cannot reach Spotify directly.** 无法直连 Spotify API 的网络（如中国大陆）可通过插件配置 `spotifyProxy`（如 `http://127.0.0.1:7890`，或环境变量 `SPOTIFY_PROXY`）走 HTTP 代理。
- **Taste statistics are fully local.** 口味统计全部是本地词频 + 时间衰减，会话内容不会离开本机。
- **RSS availability varies.** 部分节目没有公开 RSS 或音频直链，抓取失败的单集会被跳过并在结果中标注。
