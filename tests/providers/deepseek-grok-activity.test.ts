// Synthetic payloads following the shapes of captured conversations.
import { describe, expect, it } from 'vitest'
import { citeDeepSeekReply, extractDeepSeekActivity } from '../../src/providers/deepseek-activity'
import { extractGrokActivity } from '../../src/providers/grok-activity'

const result = (n: number) => ({ url: `https://example.com/${n}`, title: `R${n}`, cite_index: n })

describe('DeepSeek steps and citations', () => {
  const item = {
    fragments: [
      { id: 1, type: 'THINK', content: 'Hmm', elapsed_secs: 3 },
      { id: 2, type: 'TOOL_SEARCH', queries: [{ query: 'tea' }], results: [result(1), result(2)] },
      { id: 3, type: 'TOOL_OPEN', result: { url: 'https://example.com/9', title: 'R9' } },
      { id: 4, type: 'RESPONSE', content: '', references: [{ id: 3, type: 'TOOL_OPEN' }] }
    ]
  }

  it('reads thinking, searches and opened pages', () => {
    expect(extractDeepSeekActivity(item)).toEqual([
      { kind: 'thinking', text: 'Hmm', durationMs: 3000 },
      { kind: 'search', queries: ['tea'], results: [expect.anything(), expect.anything()] },
      { kind: 'open', results: [expect.objectContaining({ title: 'R9' })] }
    ])
  })

  it('turns markers into citations and drops unknown ones', () => {
    const cited = citeDeepSeekReply(item, 'A [citation:2]. B [reference:0]. C [citation:7].', [])
    expect(cited.content).toBe('A. B. C.')
    expect(cited.references?.map(reference => reference.title)).toEqual(['R2', 'R9'])
    expect(cited.citationSpans?.map(span => span.start)).toEqual([1, 4])
  })

  it('leaves the same text alone in a reply without tools', () => {
    const plain = { fragments: [{ type: 'RESPONSE', content: '' }] }
    expect(citeDeepSeekReply(plain, 'Use [citation:1].', []).content).toBe('Use [citation:1].')
  })
})

describe('Grok steps', () => {
  it('pairs searches with their results and names other tools only', () => {
    expect(
      extractGrokActivity({
        thinkingStartTime: '2026-01-01T00:00:00Z',
        thinkingEndTime: '2026-01-01T00:00:09Z',
        steps: [
          {
            text: ['Look around'],
            toolUsageCards: [
              { toolUsageCardId: 'a', webSearch: { args: { query: 'tea' } } },
              { toolUsageCardId: 'b', browsePage: { args: { url: 'https://example.com/p' } } },
              { toolUsageCardId: 'c', codeExecution: { args: { code: 'private' } } }
            ],
            toolUsageResults: [{ toolUsageCardId: 'a', webSearchResults: { results: [result(1)] } }]
          }
        ]
      })
    ).toEqual([
      { kind: 'thinking', text: 'Look around', durationMs: 9000 },
      { kind: 'search', queries: ['tea'], results: [expect.objectContaining({ title: 'R1' })] },
      { kind: 'open', results: [expect.objectContaining({ url: 'https://example.com/p' })] },
      { kind: 'tool', title: 'code execution' }
    ])
  })

  it('uses headers as titles, drops tool markup and reads results from a later step', () => {
    const search = { toolUsageCardId: 'a', webSearch: { args: { query: 'tea' } } }
    const markup =
      '<xai:tool_usage_card>\n<xai:tool_name>web_search</xai:tool_name>\n<xai:tool_args><![CDATA[{"query":"tea"}]]></xai:tool_args>\n</xai:tool_usage_card>'
    expect(
      extractGrokActivity({
        steps: [
          { tags: ['header'], text: ['Comparing teas'] },
          { tags: ['tool_usage_card'], text: [markup], toolUsageCards: [search] },
          {
            tags: ['raw_function_result'],
            text: [],
            toolUsageResults: [{ toolUsageCardId: 'a', webSearchResults: { results: [result(1)] } }]
          },
          {
            tags: ['tool_usage_card'],
            text: [markup],
            toolUsageCards: [
              { toolUsageCardId: 'b', openPage: { args: { url: 'https://example.com/p' } } },
              { toolUsageCardId: 'c', initTerminalSession: {} },
              { toolUsageCardId: 'd', bash: { args: { command: 'ls' } } }
            ]
          }
        ]
      })
    ).toEqual([
      { kind: 'thinking', title: 'Comparing teas' },
      { kind: 'search', queries: ['tea'], results: [expect.objectContaining({ title: 'R1' })] },
      { kind: 'open', results: [expect.objectContaining({ url: 'https://example.com/p' })] },
      { kind: 'tool', title: 'Bash', text: 'ls' }
    ])
  })
})
