import { describe, expect, it } from 'vitest'
import { DEFAULT_STOPWORDS, tokenize } from '../src/index'

describe('tokenize', () => {
  it('lowercases English words and deduplicates', () => {
    expect(tokenize('AI and AI Technology')).toEqual(['ai', 'technology'])
  })

  it('emits CJK bigrams for multi-character runs', () => {
    expect(tokenize('人工智能')).toEqual(['人工', '工智', '智能'])
  })

  it('handles mixed Chinese and English in order of appearance', () => {
    const tokens = tokenize('我喜欢 AI 技术')
    expect(tokens).toContain('我喜')
    expect(tokens).toContain('喜欢')
    expect(tokens).toContain('ai')
    expect(tokens).toContain('技术')
    // Deduplicated: only one "ai" even though the text repeats it.
    expect(tokens.filter((t) => t === 'ai')).toHaveLength(1)
    expect(tokens).toHaveLength(new Set(tokens).size)
  })

  it('filters default Chinese and English stopwords', () => {
    expect(tokenize('我 和 AI')).toEqual(['ai'])
    expect(tokenize('我们的未来')).not.toContain('我们')
  })

  it('accepts a custom stopword list', () => {
    expect(tokenize('foo bar baz', { stopwords: ['foo', 'baz'] })).toEqual(['bar'])
  })

  it('drops pure numbers, keeps alphanumeric tokens, ignores punctuation', () => {
    expect(tokenize('GPT-4, o1 2023!')).toEqual(['gpt', 'o1'])
    expect(tokenize('12 345')).toEqual([])
  })

  it('exports a non-empty default stopword list', () => {
    expect(DEFAULT_STOPWORDS.length).toBeGreaterThan(0)
    expect(DEFAULT_STOPWORDS).toContain('the')
    expect(DEFAULT_STOPWORDS).toContain('的')
  })
})
