/**
 * Fictional Chinese/English conversation fixtures for taste extraction
 * tests. Every program, person, and topic mentioned is invented; the
 * fixtures never touch the network.
 */
const MINUTE = 60 * 1000
const DAY = 24 * 60 * MINUTE

function textBlock(text) {
  return { type: 'text', text }
}

function userEvent(text, minutesAgo) {
  return { type: 'user/message', time: Date.now() - minutesAgo * MINUTE, data: { content: text } }
}

function userBlocksEvent(blocks, minutesAgo) {
  return { type: 'user/message', time: Date.now() - minutesAgo * MINUTE, data: { content: blocks } }
}

function assistantEvent(blocks, minutesAgo) {
  return { type: 'assistant/message', time: Date.now() - minutesAgo * MINUTE, data: { message: { content: blocks } } }
}

function daysAgo(days) {
  return Date.now() - days * DAY
}

/** Session set A: AI / tech / business / sci-fi podcast talk, all recent. */
export const sessionSetA = {
  sessions: [
    {
      id: 'session-a1',
      createdAt: daysAgo(1),
      events: [
        userEvent('最近我在听 AI 播客，主题是人工智能和机器学习，特别喜欢科技类节目，有没有深度一点的推荐？', 1 * 24 * 60 + 30),
        assistantEvent([textBlock('可以试试 AI 前沿和深度科技评论这类播客，它们经常讨论机器学习和智能体。')], 1 * 24 * 60 + 25),
      ],
    },
    {
      id: 'session-a2',
      createdAt: daysAgo(2),
      events: [
        userBlocksEvent([textBlock('我想了解'), textBlock('商业分析和科技新闻，最好每天更新的播客，还想听听 AI 前沿和科幻小说电台。')], 2 * 24 * 60 + 10),
        assistantEvent([textBlock('商业类节目通常周更，科技新闻类有日更的，AI 前沿和科幻电台也值得订。')], 2 * 24 * 60 + 5),
      ],
    },
    {
      id: 'session-a4',
      createdAt: daysAgo(3),
      events: [
        userEvent('有没有适合通勤听的科幻小说电台？顺便练英语的也不错。', 3 * 24 * 60 + 40),
        assistantEvent([textBlock('科幻电台和英语学习类播客都很适合通勤。')], 3 * 24 * 60 + 35),
      ],
    },
    {
      id: 'session-a3-old',
      createdAt: daysAgo(60),
      events: [
        userEvent('很久以前聊过的旧话题，应该在扫描窗口之外。', 60 * 24 * 60 + 5),
        assistantEvent([textBlock('这段对话太旧了，不应进入画像。')], 60 * 24 * 60 + 4),
      ],
    },
  ],
  titles: {
    'session-a1': { title: '播客推荐', eventSeq: 0, updatedAt: daysAgo(1) },
  },
}

/** Session set B: quantum / archaeology / history topics, used for merge tests. */
export const sessionSetB = {
  sessions: [
    {
      id: 'session-b1',
      createdAt: daysAgo(1),
      events: [
        userEvent('我想了解量子计算的最新进展，还有考古和历史类的节目。', 1 * 24 * 60 + 20),
        assistantEvent([textBlock('量子计算和考古历史类播客都有不少好节目。')], 1 * 24 * 60 + 15),
      ],
    },
    {
      id: 'session-b2',
      createdAt: daysAgo(2),
      events: [
        userEvent('关于古生物和历史的播客有推荐吗？', 2 * 24 * 60 + 8),
        assistantEvent([textBlock('古生物类可以关注自然历史节目。')], 2 * 24 * 60 + 4),
      ],
    },
  ],
  titles: {},
}

/** Build a fake sessionQuery service whose backing set can be swapped mid-test. */
export function makeSessionQuery(set) {
  const holder = { current: set }
  const logsOf = (current) => new Map(current.sessions.map((session) => [
    session.id,
    {
      session: { id: session.id, createdAt: session.createdAt, version: 4, isSeeded: false },
      inheritedEventCount: 0,
      events: session.events,
    },
  ]))
  const recordsOf = (current) => [...current.sessions]
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((session) => ({
      header: { id: session.id, createdAt: session.createdAt, version: 4, isSeeded: false },
      live: false,
      persisted: true,
    }))
  return {
    setCurrent(next) {
      holder.current = next
    },
    async listSessions(_signal) {
      return recordsOf(holder.current)
    },
    async readSession(id) {
      const log = logsOf(holder.current).get(id)
      if (log === undefined) throw new Error(`no such session: ${id}`)
      return log
    },
    async readTitle(id, _signal) {
      const title = holder.current.titles[id]
      return title === undefined ? undefined : { ...title }
    },
  }
}
