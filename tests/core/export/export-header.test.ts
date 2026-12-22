// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { conversationToHtml } from '../../../src/core/export-html'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import {
  conversationDetails,
  formatConversationDate,
  messageModelChange,
  formatModelDisplayName
} from '../../../src/core/export-header'
import { buildExportOptions } from '../../../src/core/export-options'
import { selectConversationMessages } from '../../../src/core/message-selection'
import { asUnverifiedCopy } from '../../../src/core/export-scope'
import {
  mergeExtensionSettings,
  type Conversation,
  type ExportOptions
} from '../../../src/core/types'

const CREATED = Date.UTC(2026, 11, 1, 9, 30)
const FIRST = Date.UTC(2026, 11, 2, 8, 0)

const conversation = (overrides: Partial<Conversation> = {}): Conversation => ({
  id: 'header-test',
  title: 'Header test',
  platform: 'chatgpt',
  url: 'https://chatgpt.com/c/header-test',
  modelName: 'gpt-5-6-thinking',
  createdAt: CREATED,
  source: 'api',
  sourceCompleteness: 'verified',
  messages: [
    { id: 'u1', role: 'user', content: 'Question', timestamp: FIRST },
    {
      id: 'a1',
      role: 'assistant',
      content: 'Answer',
      timestamp: FIRST + 60_000,
      modelName: 'gpt-5-6-thinking'
    }
  ],
  ...overrides
})

const options: ExportOptions = {
  format: 'markdown',
  includeMetadata: true,
  includeCodeBlocks: true,
  includeImages: true,
  exportedAt: Date.UTC(2026, 11, 15, 10, 30)
}

const ARCHIVAL_FIELDS = [
  'Transcript source',
  'Source verification',
  'provider_created_at',
  'last_visible_message_at',
  'message_timestamp_coverage',
  'validation_scope'
]

describe('export header', () => {
  it('renders a title and one compact details line by default', () => {
    const markdown = conversationToMarkdown(conversation(), options)
    expect(markdown.split('\n').slice(0, 4)).toEqual([
      '# Header test',
      '',
      'ChatGPT · GPT-5.6 Thinking · December 1, 2026 · [Open original chat](https://chatgpt.com/c/header-test)',
      ''
    ])
    for (const field of ARCHIVAL_FIELDS) expect(markdown).not.toContain(field)
    expect(markdown).not.toContain('2 messages')
    // The export time appears once, in the footer, as a readable date.
    expect(markdown).toContain('*Exported from ChatGPT on December 15, 2026 at 10:30 AM*')
    expect(markdown).not.toContain('2026-12-15T')

    const html = conversationToHtml(conversation(), { ...options, format: 'pdf' })
    const header = new DOMParser().parseFromString(html, 'text/html').querySelector('header')!
    expect(header.querySelector('h1')?.textContent).toBe('Header test')
    expect(header.querySelector('.details-line')?.textContent).toBe(
      'ChatGPT · GPT-5.6 Thinking · December 1, 2026 · Open original chat'
    )
    expect(header.querySelector('a')?.getAttribute('href')).toBe(
      'https://chatgpt.com/c/header-test'
    )
    for (const field of ARCHIVAL_FIELDS) expect(html).not.toContain(field)
  })

  it('keeps the title and drops the details when includeMetadata is off', () => {
    const off = { ...options, includeMetadata: false, includeTechnicalDetails: true }
    const markdown = conversationToMarkdown(conversation(), off)
    expect(markdown.startsWith('# Header test\n\n### 👤 User')).toBe(true)
    expect(markdown).not.toContain('Open original chat')
    expect(markdown).not.toContain('validation_scope')
    // Message times are part of the details setting too.
    expect(markdown).not.toContain('2026-12-02 · 08:00')

    const html = conversationToHtml(conversation(), { ...off, format: 'pdf' })
    expect(html).toContain('<h1>Header test</h1>')
    expect(html).not.toContain('details-line')
    expect(html).not.toContain('validation_scope')
  })

  it('omits unknown model, date and link without dangling separators', () => {
    const bare = conversation({
      modelName: undefined,
      createdAt: undefined,
      url: '',
      messages: [
        { id: 'u1', role: 'user', content: 'Question' },
        { id: 'a1', role: 'assistant', content: 'Answer' }
      ]
    })
    expect(conversationToMarkdown(bare, options)).toContain('# Header test\n\nChatGPT\n\n### ')
    const html = conversationToHtml(bare, { ...options, format: 'pdf' })
    expect(html).toContain('<p class="details-line">ChatGPT</p>')

    // Without a provider creation time, the first message time dates the chat.
    const noCreated = conversation({ createdAt: undefined })
    expect(conversationDetails(noCreated).date).toBe('December 2, 2026')
    expect(conversationToMarkdown(noCreated, { ...options, includeMessageCount: true })).toContain(
      'ChatGPT · GPT-5.6 Thinking · December 2, 2026 · 2 messages · [Open original chat]('
    )
  })

  it('never links an unsafe conversation URL', () => {
    const unsafe = conversation({ url: 'javascript:alert(1)' })
    expect(conversationDetails(unsafe).url).toBeUndefined()
    expect(conversationToMarkdown(unsafe, options)).not.toContain('javascript:')
    expect(conversationToHtml(unsafe, { ...options, format: 'pdf' })).not.toContain('javascript:')
  })

  it('adds the message count and technical details only when asked', () => {
    const both = { ...options, includeMessageCount: true, includeTechnicalDetails: true }
    const markdown = conversationToMarkdown(conversation(), both)
    expect(markdown).toContain(
      'ChatGPT · GPT-5.6 Thinking · December 1, 2026 · 2 messages · [Open original chat]('
    )
    expect(markdown).toContain('**Technical Details**\n\n- **Transcript source:** Provider API')
    expect(markdown).toContain('- **Source verification:** Verified by provider structure')
    expect(markdown).toContain('- **provider_created_at:** 2026-12-01T09:30:00.000Z')
    expect(markdown).toContain('- **message_timestamp_coverage:** 2/2')
    expect(markdown).toContain('- **exported_at:** 2026-12-15T10:30:00.000Z')
    expect(markdown).toContain('- **models_observed:** gpt-5-6-thinking')
    expect(markdown).toContain(
      '- **validation_scope:** visible transcript structure; not authenticity or complete execution history'
    )

    const html = conversationToHtml(conversation(), { ...both, format: 'pdf' })
    const header = new DOMParser().parseFromString(html, 'text/html').querySelector('header')!
    expect(header.querySelector('.details-line')?.textContent).toContain('2 messages')
    for (const field of ARCHIVAL_FIELDS)
      expect(header.querySelector('.technical-details')?.textContent).toContain(field)
  })

  it('shows a per-message model line only when the model changes', () => {
    const switched = conversation({
      messages: [
        { id: 'u1', role: 'user', content: 'Q1' },
        { id: 'a1', role: 'assistant', content: 'A1', modelName: 'gpt-5-6-thinking' },
        { id: 'u2', role: 'user', content: 'Q2' },
        { id: 'a2', role: 'assistant', content: 'A2', modelName: 'gpt-4o' }
      ]
    })
    const markdown = conversationToMarkdown(switched, options)
    expect(markdown.match(/\*Model: /g)).toHaveLength(1)
    expect(markdown).toContain('*Model: GPT-4o*')
    expect(messageModelChange(switched.messages[1], switched)).toBeUndefined()
    expect(messageModelChange(switched.messages[3], switched)).toBe('gpt-4o')
    expect(conversationToMarkdown(switched, { ...options, includeMetadata: false })).not.toContain(
      '*Model:'
    )

    // Without a conversation model, the first named model is the baseline.
    const inferred = { ...switched, modelName: undefined }
    expect(conversationToMarkdown(inferred, options)).toContain(
      'ChatGPT · GPT-5.6 Thinking · December 1, 2026'
    )
    expect(conversationToMarkdown(inferred, options).match(/\*Model: /g)).toHaveLength(1)
  })

  it('renders readable local message times', () => {
    const markdown = conversationToMarkdown(conversation(), options)
    expect(markdown).toContain('*2026-12-02 · 08:00*')
    expect(markdown).not.toContain('2026-12-02T08:00:00.000Z')
    expect(
      conversationToMarkdown(conversation(), { ...options, showMessageTimestamps: false })
    ).not.toContain('2026-12-02 · 08:00')
    expect(formatConversationDate(CREATED, 'en')).toBe('December 1, 2026')
  })

  it('keeps scope, unverified and share notices whatever the header settings', () => {
    const selected = selectConversationMessages(conversation(), 'selected', [1])!
    const unverified = asUnverifiedCopy(conversation())
    for (const includeMetadata of [true, false]) {
      const opts = { ...options, includeMetadata }
      expect(conversationToMarkdown(selected, opts)).toContain('> Partial export: 1 of 2 messages.')
      expect(conversationToHtml(selected, { ...opts, format: 'pdf' })).toContain(
        'partial-export-notice'
      )
      expect(conversationToMarkdown(unverified, opts)).toContain('> Unverified copy:')
      expect(conversationToHtml(unverified, { ...opts, format: 'pdf' })).toContain(
        'Unverified copy:'
      )
      expect(conversationToMarkdown(conversation(), { ...opts, safeShare: true })).toContain(
        '> Heuristic credential redaction only.'
      )
    }
    // A verified, complete transcript shows no warning.
    expect(conversationToMarkdown(conversation(), options)).not.toContain('> ')
  })

  it('merges stored settings from older versions with the extras off', () => {
    const legacy = { includeMetadata: true, defaultFormat: 'pdf' as const }
    const merged = mergeExtensionSettings(legacy)
    expect(merged.includeMessageCount).toBe(false)
    expect(merged.includeTechnicalDetails).toBe(false)
    const built = buildExportOptions('markdown', legacy)
    expect(built).toMatchObject({
      includeMetadata: true,
      includeMessageCount: false,
      includeTechnicalDetails: false
    })
    expect(buildExportOptions('markdown', { includeTechnicalDetails: true })).toMatchObject({
      includeTechnicalDetails: true
    })
  })
})

describe('formatModelDisplayName', () => {
  it.each([
    ['claude-opus-4-5-20251101', 'Claude Opus 4.5'],
    ['claude-3-5-sonnet-latest', 'Claude 3.5 Sonnet'],
    ['claude-sonnet-4-20250514', 'Claude Sonnet 4'],
    ['gpt-5-6-thinking', 'GPT-5.6 Thinking'],
    ['claude', 'claude'],
    ['claude-Custom name', 'claude-Custom name']
  ])('names %s', (slug, name) => expect(formatModelDisplayName(slug)).toBe(name))
})
