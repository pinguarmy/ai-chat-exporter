// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Conversation } from '../../../src/core/types'
import { selectChatGptMessageText } from '../../../src/providers/chatgpt-rich-content'
import { hasUnrenderableChatGptUi } from '../../../src/core/static-chatgpt-ui'

// Synthetic payloads only: the `model_dil_v2` shape is reverse-engineered from a
// third-party exporter and is absent from the captured real fixture.
const renderable = `<grid columns={2}>
<grid-item>
<box><title>Ready</title></box>
</grid-item>
</grid>`
const carousel = `Here are some options:

<carousel items={products} />`
const fallback = (markdown: unknown) => ({ model_dil_v2: { fallbackMarkdown: markdown } })

describe('hasUnrenderableChatGptUi', () => {
  it('accepts ordinary Markdown, common inline HTML and fully renderable layout markup', () => {
    expect(hasUnrenderableChatGptUi('# Title\n\nSome *text* with a <br> tag.')).toBe(false)
    expect(hasUnrenderableChatGptUi('<details>\n<summary>More</summary>\nBody\n</details>')).toBe(
      false
    )
    expect(hasUnrenderableChatGptUi('See <https://example.com> or <user@example.com>')).toBe(false)
    expect(hasUnrenderableChatGptUi(renderable)).toBe(false)
  })
  it('flags unknown component tags and rejected layout roots, but not fenced code', () => {
    expect(hasUnrenderableChatGptUi(carousel)).toBe(true)
    expect(hasUnrenderableChatGptUi('<Chart data={x} />')).toBe(true)
    expect(hasUnrenderableChatGptUi('<box onClick={run}><title>x</title></box>')).toBe(true)
    expect(hasUnrenderableChatGptUi('```jsx\n<carousel items={x} />\n```')).toBe(false)
  })
})

describe('selectChatGptMessageText', () => {
  it('uses fallbackMarkdown for unrenderable component markup', () => {
    expect(selectChatGptMessageText(carousel, fallback(' - Option A\n'), 'assistant')).toBe(
      '- Option A'
    )
  })
  it('uses fallbackMarkdown when the parts carry no text at all', () => {
    expect(selectChatGptMessageText('  ', fallback('Plain reply'), 'assistant')).toBe('Plain reply')
  })
  it('keeps the parts text for Markdown, renderable markup, users and malformed fallbacks', () => {
    expect(selectChatGptMessageText('Plain **reply**', fallback('Other'), 'assistant')).toBe(
      'Plain **reply**'
    )
    expect(selectChatGptMessageText(renderable, fallback('Ready'), 'assistant')).toBe(renderable)
    expect(selectChatGptMessageText(carousel, fallback('Other'), 'user')).toBe(carousel)
    for (const metadata of [
      undefined,
      {},
      { model_dil_v2: 'x' },
      fallback(''),
      fallback('   '),
      fallback(42),
      fallback({ text: 'x' })
    ])
      expect(selectChatGptMessageText(carousel, metadata, 'assistant')).toBe(carousel)
  })
})

let ChatGPTParser: typeof import('../../../src/contents/chatgpt-parser').ChatGPTParser
const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })

beforeAll(async () => {
  vi.stubGlobal('chrome', {
    storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(), remove: vi.fn() } },
    runtime: { onMessage: { addListener: vi.fn() } }
  })
  ;({ ChatGPTParser } = await import('../../../src/contents/chatgpt-parser'))
})

async function parse(detail: unknown): Promise<Conversation> {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      ok(String(url).includes('/api/auth/session') ? { accessToken: 'test-token' } : detail)
    )
  )
  return (await new ChatGPTParser().fetchConversationDetail('synthetic'))!
}

describe('ChatGPT parser with Intelligent UI replies (synthetic payload)', () => {
  it('exports the fallback Markdown and still resolves citation markers in it', async () => {
    const marker = '\uE200cite\uE202turn0search0\uE201'
    const parsed = await parse({
      id: 'synthetic',
      current_node: 'a1',
      mapping: {
        u1: {
          id: 'u1',
          parent: null,
          children: ['a1'],
          message: {
            id: 'u1',
            author: { role: 'user' },
            content: { content_type: 'text', parts: ['Compare options'] }
          }
        },
        a1: {
          id: 'a1',
          parent: 'u1',
          children: [],
          message: {
            id: 'a1',
            author: { role: 'assistant' },
            content: { content_type: 'text', parts: [carousel] },
            metadata: {
              ...fallback(`Option A is cheaper ${marker}.`),
              content_references: [
                {
                  type: 'webpage',
                  matched_text: marker,
                  items: [{ title: 'Example', url: 'https://example.com', ref_id: 'turn0search0' }]
                }
              ]
            }
          }
        }
      }
    })
    expect(parsed.messages.map(m => m.content)).toEqual([
      'Compare options',
      'Option A is cheaper [Example].'
    ])
    expect(parsed.messages[1].citationSpans).toEqual([
      { start: 20, end: 29, referenceIndexes: [0] }
    ])
    expect(parsed.verification?.transcript.verified).toBe(true)
  })
})
