<div align="center">

<img src="packages/plugin/icon.svg" width="72" height="72" alt="Podcast Feed icon">

# Podcast Feed（播客雷达）

**A DeepSeek Harness plugin that learns your listening taste from recent AI conversations and builds Spotify / Xiaoyuzhou podcast playlists.**

[English](#english) · [中文](#中文) · [Website](https://benny1213.github.io/podcast-feed/) · [Demo](https://benny1213.github.io/podcast-feed/#demo)

</div>

---

<a id="english"></a>
## English

Podcast Feed is an open-source plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). Instead of asking you to curate subscriptions by hand, the agent **reads your recent conversations with AI**, learns what you care about (all locally — word frequency + time decay, nothing leaves your machine), and then **recommends what to listen to next and builds the playlist for you**.

### What it does

| Tool | What it does |
|---|---|
| `podcast_scan_memory` | Scans your recent sessions and learns a taste profile (local, deterministic) |
| `podcast_taste` | Shows the current taste profile and library status |
| `podcast_library_import` | Imports your Xiaoyuzhou subscriptions (OPML exported from the Xiaoyuzhou app) |
| `podcast_recommend` | Ranks shows/episodes against your taste, with reasons; `mix` also returns ranked music tracks |
| `podcast_playlist_build` | Writes a `.m3u` playlist file, or pushes a playlist to Spotify — podcasts only, music only, or interleaved (`mix` default `mixed`) |
| `podcast_spotify_token` | Stores / clears your personal Spotify OAuth token (local credential store) |

### Install

- Requires DSH ≥ `0.3.0-rc.1`.
- Clone this repository, then in DSH open **Plugins** → **Add plugin** and pick `packages/plugin` (local directory install).
- Xiaoyuzhou: export OPML from the app (小宇宙 → 设置 → 导出/OPML), then tell the agent `podcast_library_import` with the file path.
- Spotify: create an app at [Spotify Developer Dashboard](https://developer.spotify.com/dashboard), get a user access token with `playlist-modify-private playlist-modify-public`, then `podcast_spotify_token` action `set`. The token is stored in DSH's local credential store only.

### Try it

```
用 podcast 工具：先 scan 我最近的对话学一下口味，
导入我的小宇宙 OPML，然后推荐并生成一个 m3u 播放列表
```

### Repository layout

| Path | Contents |
|---|---|
| `packages/core` | `@podcast-feed/core` — pure TypeScript library (taste extraction, scoring, OPML/RSS, M3U, Spotify client), fully unit-tested |
| `packages/plugin` | `@podcast-feed/plugin` — the DSH bundle (6 agent tools, durable storage, locales, icon, detail doc) |
| `website` | The static website, deployed to GitHub Pages |
| `demos` | Deterministic demo script, fixtures, and the demo recording |
| `.github/workflows` | CI (build + tests) and Pages deployment |

### Development

```bash
pnpm install
pnpm run build     # build core
pnpm run vendor    # copy core dist into the plugin bundle
pnpm run test      # all unit tests (vitest, no network)
```

### Limitations (honest)

- Xiaoyuzhou has **no public API**; the plugin imports its OPML export and fetches show RSS feeds to build `.m3u` playlists. It cannot write back to a Xiaoyuzhou account.
- Spotify playlist creation requires your own OAuth token.
- Taste learning is fully local (token statistics). No conversation content leaves your machine.

### License

[MIT](LICENSE) © 2026 Podcast Feed contributors.

---

<a id="中文"></a>
## 中文

Podcast Feed（播客雷达）是 [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) 的开源插件：Agent 会**阅读你近期与 AI 的对话**，学习你最近关心什么（全部在本机做词频统计 + 时间衰减，内容不出本机），然后**推荐你接下来该听什么，并直接帮你做好播放列表**。

### 能力

| 工具 | 作用 |
|---|---|
| `podcast_scan_memory` | 扫描近期会话，学习你的收听口味画像 |
| `podcast_taste` | 查看当前口味画像与订阅库状态 |
| `podcast_library_import` | 导入小宇宙订阅（小宇宙 App 导出的 OPML 文件） |
| `podcast_recommend` | 按口味对节目/单集打分，给出推荐理由；`mix` 参数可同时返回音乐推荐 |
| `podcast_playlist_build` | 生成 `.m3u` 播放列表文件，或推送到 Spotify——纯播客 / 纯音乐 / 穿插混搭（`mix` 默认 `mixed` 穿插） |
| `podcast_spotify_token` | 保存 / 清除你自己的 Spotify OAuth token（仅存本机凭据库） |

### 安装

- 需要 DSH ≥ `0.3.0-rc.1`
- 克隆本仓库，在 DSH 中打开 **插件（Plugins）** → **添加插件**，选择 `packages/plugin` 目录（本地目录安装）
- 小宇宙：在 App 中导出 OPML，再让 Agent 用 `podcast_library_import` 导入该文件
- Spotify：在 [Spotify Developer Dashboard](https://developer.spotify.com/dashboard) 创建应用并取得用户授权 token（权限 `playlist-modify-private playlist-modify-public`），然后用 `podcast_spotify_token` 的 `set` 保存；token 仅存入 DSH 本机凭据库

### 试试

```
用 podcast 工具：先 scan 我最近的对话学一下口味，
导入我的小宇宙 OPML，然后推荐并生成一个 m3u 播放列表
```

### 仓库结构

| 路径 | 内容 |
|---|---|
| `packages/core` | `@podcast-feed/core`：纯 TypeScript 库（口味抽取、打分、OPML/RSS、M3U、Spotify 客户端），完整单测 |
| `packages/plugin` | `@podcast-feed/plugin`：DSH 插件 bundle（6 个 Agent 工具、持久化、语言包、图标、详情文档） |
| `website` | 官网静态站点，部署到 GitHub Pages |
| `demos` | 确定性演示脚本、fixtures 与演示录像 |
| `.github/workflows` | CI（构建 + 测试）与 Pages 部署 |

### 开发

```bash
pnpm install
pnpm run build     # 构建 core
pnpm run vendor    # 把 core 构建产物拷贝进插件包
pnpm run test      # 全部单测（vitest，不联网）
```

### 限制（如实说明）

- 小宇宙**没有公开 API**：插件通过「OPML 导入 + 抓取节目 RSS」生成 `.m3u` 播放列表，不能写回小宇宙账号
- 创建 Spotify 播放列表需要你自己的 OAuth token
- 口味学习完全本地进行，对话内容不会离开你的电脑

### License

[MIT](LICENSE) © 2026 Podcast Feed contributors
