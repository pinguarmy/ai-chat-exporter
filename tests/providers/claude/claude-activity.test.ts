// Synthetic blocks. Thinking and tool shapes follow captured payloads; the members of
// citations and web results are assumptions that the reader must survive when wrong.
import { describe, expect, it } from 'vitest'
import {
  extractClaudeActivity,
  extractClaudeMessageCitations,
  readClaudeCitations
} from '../../../src/providers/claude-activity'
import { ClaudeArtifactCollector } from '../../../src/providers/claude-artifact'
import { looksLikeMarkdown } from '../../../src/core/markdown-detect'

const same = (text: string) => text

describe('Claude steps', () => {
  it('reads thinking, searches and code, and names other tools only', () => {
    expect(
      extractClaudeActivity([
        {
          type: 'thinking',
          thinking: 'Look it up.',
          summaries: [{ summary: 'Starting' }, { summary: 'Checking prices' }],
          start_timestamp: '2026-01-01T00:00:00Z',
          stop_timestamp: '2026-01-01T00:00:05Z'
        },
        { type: 'thinking', thinking: 'secret', thinking_hidden: true },
        { type: 'tool_use', id: 't1', name: 'web_search', input: { query: 'tea' } },
        {
          type: 'tool_result',
          tool_use_id: 't1',
          content: [
            { type: 'knowledge', title: 'Tea', url: 'https://example.com/tea' },
            { type: 'knowledge', title: 'Bad', url: 'javascript:alert(1)' }
          ]
        },
        { type: 'tool_use', id: 't2', name: 'artifacts', input: { content: 'x' } },
        { type: 'tool_use', id: 't3', name: 'crm:find_contact', input: { name: 'private' } },
        { type: 'text', text: 'Done' }
      ])
    ).toEqual([
      { kind: 'thinking', title: 'Checking prices', text: 'Look it up.', durationMs: 5000 },
      {
        kind: 'search',
        queries: ['tea'],
        results: [expect.objectContaining({ title: 'Tea', url: 'https://example.com/tea' })]
      },
      { kind: 'tool', title: 'find contact' }
    ])
  })
})

describe('Claude citations', () => {
  const cite = (end: number, url = 'https://example.com/a') => ({
    start_index: 0,
    end_index: end,
    title: 'A',
    url
  })

  it('marks each cited passage once per source', () => {
    const text = 'Tea is old. Coffee is newer.'
    const result = readClaudeCitations(
      [cite(11), cite(28), cite(28, 'https://example.com/b')],
      text
    )
    expect(result.references?.map(reference => reference.url)).toEqual([
      'https://example.com/a',
      'https://example.com/b'
    ])
    expect(result.citationSpans).toEqual([
      { start: 11, end: 11, referenceIndexes: [0] },
      { start: 28, end: 28, referenceIndexes: [0, 1] }
    ])
  })

  it('lists sources without markers when the offsets clearly mean something else', () => {
    const result = readClaudeCitations([cite(2), cite(5)], 'Several plain words here')
    expect(result.references).toHaveLength(1)
    expect(result.citationSpans).toBeUndefined()
  })

  it('ignores unknown shapes', () => {
    for (const value of [undefined, 'x', [null, 5, {}], [{ url: 'file:///etc' }]])
      expect(readClaudeCitations(value, 'text')).toEqual({})
  })

  it('maps offsets of later text blocks into the joined message', () => {
    const result = extractClaudeMessageCitations(
      [
        { type: 'text', text: 'First.' },
        { type: 'text', text: 'Second.', citations: [cite(7)] }
      ],
      'First.\n\nSecond.',
      same
    )
    expect(result.citationSpans).toEqual([{ start: 15, end: 15, referenceIndexes: [0] }])
  })
})

describe('Claude research reports', () => {
  const report = '# Tea report\n\n## Findings\n\n- **Green** tea\n- Black tea\n'

  it('are documents even without a declared type', () => {
    const collector = new ClaudeArtifactCollector()
    collector.addBlock({
      type: 'tool_use',
      name: 'artifacts',
      input: {
        id: 'r',
        command: 'create',
        content: report,
        md_citations: [{ url: 'https://example.com/a', title: 'A', end_index: 12 }]
      }
    })
    expect(collector.artifacts).toEqual([
      expect.objectContaining({
        type: 'document',
        language: 'markdown',
        title: 'Tea report',
        references: [expect.objectContaining({ title: 'A' })],
        citationSpans: [{ start: 12, end: 12, referenceIndexes: [0] }]
      })
    ])
  })

  it('does not mistake code for a document', () => {
    expect(looksLikeMarkdown(report)).toBe(true)
    for (const code of [
      '# comment\nimport os\n# more\n- 1',
      'const a = 1\n// **bold**\n',
      '<!doctype html><h1>x</h1>',
      '#!/bin/sh\n# a\n# b\n',
      '{\n"a": 1}'
    ])
      expect(looksLikeMarkdown(code)).toBe(false)
  })
})
