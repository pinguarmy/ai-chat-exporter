// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { activityMarkdown, activityViews, formatDuration } from '../../src/core/activity'
import { conversationToMarkdown } from '../../src/core/export-markdown'
import { conversationToHtml } from '../../src/core/export-html'
import { prepareShareCopy } from '../../src/core/share-copy'
import type { ActivityStep, Conversation, ExportOptions } from '../../src/core/types'

const steps: ActivityStep[] = [
  {
    kind: 'thinking',
    title: 'Weighing *options*',
    text: '# Plan\nCompare both.',
    durationMs: 72_000
  },
  {
    kind: 'search',
    queries: ['tea prices', 'tea harvest'],
    results: [
      { type: 'web', title: 'Tea [index]', url: 'https://example.com/a(1)', private: false },
      { type: 'file', title: 'notes.pdf', private: true }
    ]
  },
  {
    kind: 'open',
    results: [{ type: 'web', title: 'Harvest', url: 'https://example.com/b', private: false }]
  },
  { kind: 'tool', title: 'Python', text: 'print("```")', output: 'ok' }
]
const conversation: Conversation = {
  id: 'c',
  title: 'Tea',
  url: '',
  platform: 'claude',
  createdAt: 0,
  messages: [
    { id: 'u', role: 'user', content: 'Which tea?' },
    { id: 'a', role: 'assistant', content: 'Green tea.', activity: steps }
  ]
}
const options: ExportOptions = {
  format: 'markdown',
  includeMetadata: false,
  includeCodeBlocks: true,
  includeImages: true,
  referenceExportMode: 'safe-links'
}
const all = { ...options, includeThinking: true, includeSearchDetails: true }

describe('thinking and search steps', () => {
  it('stay out of every format unless asked for', () => {
    for (const text of [
      conversationToMarkdown(conversation, options),
      conversationToHtml(conversation, options)
    ]) {
      expect(text).toContain('Green tea.')
      for (const hidden of ['Weighing', 'tea prices', 'Harvest', 'print(']) {
        expect(text).not.toContain(hidden)
      }
    }
  })

  it('are chosen independently', () => {
    const kinds = (o: ExportOptions) =>
      activityViews(conversation.messages[1], o, 'en').map(view => view.kind)
    expect(kinds({ ...options, includeThinking: true })).toEqual(['thinking'])
    expect(kinds({ ...options, includeSearchDetails: true })).toEqual(['search', 'open', 'tool'])
  })

  it('render as one quote before the answer', () => {
    const markdown = conversationToMarkdown(conversation, all)
    expect(markdown.indexOf('Thinking process · 1m 12s')).toBeLessThan(
      markdown.indexOf('Green tea.')
    )
    const lines = activityMarkdown(conversation.messages[1], all, 'en')
    expect(lines.every(line => line.startsWith('>'))).toBe(true)
    expect(lines).toContain('> **Weighing \\*options\\***')
    // A heading in a thought must not enter the document outline.
    expect(lines).toContain('> **Plan**')
    expect(lines).toContain('> *Searched: tea prices · tea harvest* — 2 results')
    expect(lines).toContain('> - [Tea \\[index\\]](https://example.com/a%281%29)')
    expect(lines).toContain('> ````')
  })

  it('follow the link policy and share redaction', () => {
    const off = activityMarkdown(
      conversation.messages[1],
      { ...all, referenceExportMode: 'off' },
      'en'
    ).join('\n')
    expect(off).not.toContain('example.com')
    expect(off).toContain('2 results')
    const copy = prepareShareCopy(conversation)
    expect(JSON.stringify(copy)).not.toContain('example.com')
    expect(copy.messages[1].activity).toHaveLength(4)
  })

  it('escape provider text in HTML', () => {
    const hostile: Conversation = {
      ...conversation,
      messages: [
        {
          id: 'a',
          role: 'assistant',
          content: 'x',
          activity: [{ kind: 'search', queries: ['<img src=x onerror=alert(1)>'] }]
        }
      ]
    }
    expect(conversationToHtml(hostile, all)).not.toContain('<img src=x')
  })

  it('formats durations compactly', () => {
    expect([undefined, 400, 24_000, 120_000, 72_000, 3_780_000].map(formatDuration)).toEqual([
      '',
      '',
      '24s',
      '2m',
      '1m 12s',
      '1h 3m'
    ])
  })
})
