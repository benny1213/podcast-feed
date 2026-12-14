import { describe, expect, it } from 'vitest'
import { extractEventText, snapshotToConversation } from '../src/sessions.js'

const userEvent = (source, text) => ({
  type: 'user/message',
  time: 1700000000000,
  data: { source, content: [{ type: 'text', text }] },
})

describe('session text extraction', () => {
  it('keeps real human prompts (source.kind === "user")', () => {
    expect(extractEventText(userEvent({ kind: 'user', rpcId: 'x' }, '推荐一些 AI 播客'))).toBe('推荐一些 AI 播客')
  })

  it('keeps legacy string sources "prompt" and absent sources', () => {
    expect(extractEventText(userEvent('prompt', 'hello'))).toBe('hello')
    expect(extractEventText({ ...userEvent(undefined, 'hello'), data: { content: [{ type: 'text', text: 'hello' }] } })).toBe('hello')
  })

  it('drops infrastructure injections (time/runtime context, skill catalogs, notices)', () => {
    const noise = [
      { kind: 'time-context', form: 'snapshot', sections: [{ name: 'time-context', text: 'Time sampled while preparing turn 1, step 1: 2026-12-14T16:07:07+08:00[Asia/Shanghai]' }] },
      { kind: 'runtime-context', form: 'snapshot', sections: [{ name: 'sandbox:policy', text: 'Current DSH file policy: danger-full-access.' }] },
      { kind: 'skill-catalog', form: 'catalog', entries: [{ name: 'dsh-doc', description: '…' }] },
      { kind: 'subagent-settled', form: 'notice', summary: 'Background subagent finished' },
    ]
    for (const source of noise) {
      expect(extractEventText(userEvent(source, 'noise'))).toBe('')
    }
  })

  it('skips events whose messages contain only injected content', () => {
    const events = [
      userEvent({ kind: 'time-context', sections: [] }, 'time noise'),
      userEvent({ kind: 'user' }, '我想听 AI 创业的播客'),
      { type: 'assistant/message', time: 1700000001000, data: { message: { content: [{ type: 'text', text: '可以听听科技商业类节目。' }] } } },
    ]
    const conversation = snapshotToConversation({ session: { id: 's1' }, events })
    expect(conversation.messages).toHaveLength(2)
    expect(conversation.messages[0]).toEqual({ role: 'user', text: '我想听 AI 创业的播客' })
    expect(conversation.messages[1].role).toBe('assistant')
  })
})
