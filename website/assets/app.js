/* ============================================================
   Podcast Feed（播客雷达）— 官网脚本
   1) 中英双语切换（data-i18n，默认中文）
   2) 演示视频缺失时的占位回退（不依赖构建、不崩溃）
   ============================================================ */
(function () {
  'use strict';

  var EN = {
    'skip.main': 'Skip to main content',
    'brand.cn': 'Podcast Radar',

    'nav.features': 'Features',
    'nav.how': 'How it works',
    'nav.install': 'Install',
    'nav.tools': 'Agent Tools',
    'nav.demo': 'Demo',
    'nav.faq': 'FAQ',

    'hero.eyebrow': 'DeepSeek Harness plugin · open source · MIT',
    'hero.cn': 'Podcast Radar',
    'hero.sub': 'Your agent learns your listening taste from recent conversations, picks the next episode worth your time, and builds the playlist for you.',
    'hero.cta': 'Get started',
    'hero.demo-link': 'Watch the demo ↓',
    'hero.b1': 'Conversations stay on your machine',
    'hero.b2': 'Supports Spotify & Xiaoyuzhou',
    'hero.b3': 'MIT open source',

    'features.title': 'Features',
    'features.sub': 'Privacy-first and local: let your agent decide what to play next.',
    'features.f1.t': 'Privacy-first taste learning',
    'features.f1.d': 'Scans recent AI conversations, tokenizes keywords locally, and stores only the taste profile — conversations never leave your machine.',
    'features.f2.t': 'Read and manage subscriptions',
    'features.f2.d': 'Xiaoyuzhou subscriptions import via the app\u2019s OPML export and stay fresh with RSS; Spotify is used through the official API to search shows and push playlists.',
    'features.f3.t': 'Six agent tools',
    'features.f3.d': 'From scanning memory to building playlists, the model calls these tools as needed — plain language drives the whole flow.',
    'features.f4.t': 'From recommendations to a playlist',
    'features.f4.d': 'The agent scores your library against the taste profile with reasons, then emits an M3U file or pushes a Spotify playlist — podcasts only, music only, or interleaved.',
    'features.f5.t': 'No telemetry, no accounts',
    'features.f5.d': 'The plugin collects nothing; apart from Spotify\u2019s official OAuth, no account is required.',
    'features.f6.t': 'Lightweight DSH integration',
    'features.f6.d': 'Install via the DSH plugin manager from a local directory or git clone; the bundle lives at packages/plugin. Requires DSH >= 0.3.0-rc.1.',

    'how.title': 'How it works',
    'how.sub': 'From conversation to playlist — the first two steps stay entirely on your machine.',

    'flow.1t': 'Recent chats',
    'flow.2t': 'Taste profile',
    'flow.3t': 'Smart picks',
    'flow.4t': 'Playlist',
    'flow.m3u': 'M3U file',
    'flow.spotify': 'Spotify playlist',
    'flow.local': 'Local only · conversations never leave your device',

    'how.s1t': 'Learn your taste',
    'how.s1d': 'Scans recent AI conversations and builds a keyword taste profile with local tokenization.',
    'how.s2t': 'Sync your library',
    'how.s2d': 'Xiaoyuzhou comes in via the app\u2019s OPML export and stays fresh with RSS; Spotify is used through the official API to search shows and push playlists.',
    'how.s3t': 'Agent recommends',
    'how.s3d': 'The agent calls tools to score your library against the taste profile and pick the next episodes.',
    'how.s4t': 'Build the playlist',
    'how.s4d': 'Emits an M3U file, or pushes the episodes straight to a Spotify playlist.',

    'install.title': 'Install',
    'install.sub': 'Install via the DSH plugin manager from a local directory or a git clone; the bundle lives in packages/plugin.',
    'install.s1': 'Clone the repository',
    'install.s2': 'Enter the plugin bundle directory',
    'install.s3': 'In the DSH plugin manager, install from a local directory or a git clone path, pointing at packages/plugin',
    'install.require': 'Requires: DeepSeek Harness >= 0.3.0-rc.1',
    'install.sp.t': 'Connect Spotify',
    'install.sp.d': 'Create an app in the Spotify Developer Dashboard and obtain a user access token, then ask the agent to store it with podcast_spotify_token (kept only in the local credential store); it can then search shows and push playlists.',
    'install.xy.t': 'Import Xiaoyuzhou',
    'install.xy.d': 'Xiaoyuzhou has no official public API. Export subscriptions as OPML from the app and import with podcast_library_import; RSS keeps them fresh.',

    'tools.title': 'Agent Tools',
    'tools.sub': 'Six agent tools the model calls during a session; DSH >= 0.3.0-rc.1 required.',
    'tools.th1': 'Tool',
    'tools.th2': 'Chinese',
    'tools.th4': 'Kind',
    'tools.kind': 'agent tool',
    'tools.note': 'All six are agent tools (called by the model during a session) and require DeepSeek Harness >= 0.3.0-rc.1.',

    'demo.title': 'Demo',
    'demo.sub': 'A full walkthrough: taste learning → recommendations → playlist.',
    'demo.missing': 'Demo video in production — coming soon.',
    'demo.cap': 'A full walkthrough: taste learning → recommendations → playlist.',

    'faq.title': 'FAQ',
    'faq.sub': 'Common questions about privacy, Xiaoyuzhou, and Spotify.',
    'faq.q1': 'Does Xiaoyuzhou have an official API?',
    'faq.a1': 'No. Xiaoyuzhou offers no public API. The plugin imports subscriptions via the OPML export from the app and keeps them fresh through RSS.',
    'faq.q2': 'Will my conversations be uploaded?',
    'faq.a2': 'No. Taste learning is fully local: recent conversations are tokenized on your machine and only the taste profile is stored — the original text never leaves your device.',
    'faq.q3': 'How does Spotify sync work?',
    'faq.a3': 'It uses the official Spotify API to search shows and push playlists. Store a token once by asking the agent to run podcast_spotify_token with the token you obtained from the Spotify Developer Dashboard.',
    'faq.q4': 'What version do I need?',
    'faq.a4': 'DeepSeek Harness >= 0.3.0-rc.1. All six tools are agent tools the model calls during a session.',
    'faq.q5': 'What playlist formats are supported?',
    'faq.a5': 'M3U files for local players, or push the picks directly to a Spotify playlist.',
    'faq.q6': 'Is it open source?',
    'faq.a6': 'Yes, MIT-licensed. The repo is at github.com/benny1213/podcast-feed — issues and PRs are welcome.',

    'footer.lic': '© 2026 Podcast Feed · MIT License',
    'footer.made': 'Built for DeepSeek Harness · benny1213/podcast-feed',
    'footer.github': 'GitHub Repository',
    'footer.pages': 'Pages Site'
  };

  var TITLES = {
    zh: 'Podcast Feed · 播客雷达 — DeepSeek Harness 播客推荐插件',
    en: 'Podcast Feed — Podcast recommendations for DeepSeek Harness'
  };

  var TOGGLE_LABEL = { zh: 'EN', en: '中' };
  var TOGGLE_ARIA = { zh: 'Switch to English', en: '切换到中文' };
  var STORAGE_KEY = 'podcast-feed-lang';

  var nodes = Array.prototype.slice.call(document.querySelectorAll('[data-i18n]'));
  var ZH = {};
  nodes.forEach(function (node) {
    ZH[node.dataset.i18n] = node.textContent;
  });

  var DICTS = { zh: ZH, en: EN };
  var toggle = document.getElementById('lang-toggle');
  var current = 'zh';

  function apply(lang) {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = TITLES[lang];
    nodes.forEach(function (node) {
      var key = node.dataset.i18n;
      var text = DICTS[lang][key];
      if (typeof text === 'string') {
        node.textContent = text;
      }
    });
    if (toggle) {
      toggle.textContent = TOGGLE_LABEL[lang];
      toggle.setAttribute('aria-label', TOGGLE_ARIA[lang]);
    }
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch (err) {
      /* storage unavailable (private mode / file://) — keep working */
    }
  }

  if (toggle) {
    toggle.addEventListener('click', function () {
      current = current === 'zh' ? 'en' : 'zh';
      apply(current);
    });
  }

  try {
    if (localStorage.getItem(STORAGE_KEY) === 'en') {
      current = 'en';
    }
  } catch (err) {
    /* ignore */
  }

  apply(current);

  /* ---------- demo video fallback ---------- */
  var video = document.getElementById('demo-video');
  var missing = document.getElementById('demo-missing');

  if (video && missing) {
    function showMissing() {
      video.classList.add('is-hidden');
      missing.classList.remove('is-hidden');
    }

    // fires when the browser fails to load the source (e.g. user presses play)
    video.addEventListener('error', showMissing);

    // probe for the file; when it returns 404, swap in the placeholder message
    fetch('assets/demo.mp4', { method: 'HEAD', cache: 'no-store' })
      .then(function (res) {
        if (!res.ok) {
          showMissing();
        }
      })
      .catch(function () {
        /* file:// or offline: leave the video as-is, poster still shows */
      });
  }
})();
