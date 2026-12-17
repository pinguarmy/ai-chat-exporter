// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { Conversation } from '../../../src/core/types'
import { selectChatGptMessageText } from '../../../src/providers/chatgpt-rich-content'
import { hasUnrenderableChatGptUi } from '../../../src/core/static-chatgpt-ui'
import { renderDilMarkdown } from '../../../src/core/dil-render'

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

// SYNTHETIC fixture: same constructs as one real Intelligent UI reply, invented content.
const FIXTURE = join(process.cwd(), 'tests/fixtures/chatgpt-intelligent-ui')
const dilParts = readFileSync(join(FIXTURE, 'synthetic-spring-parts.txt'), 'utf8')
const dilMetadata = JSON.parse(
  readFileSync(join(FIXTURE, 'synthetic-spring-metadata.json'), 'utf8')
) as Record<string, unknown> & { model_dil_v2: Record<string, unknown> }

function detail(parts: string, metadata: unknown): unknown {
  return {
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
          content: { content_type: 'text', parts: ['Explain springs'] }
        }
      },
      a1: {
        id: 'a1',
        parent: 'u1',
        children: [],
        message: {
          id: 'a1',
          author: { role: 'assistant' },
          content: { content_type: 'text', parts: [parts] },
          metadata
        }
      }
    }
  }
}

describe('Intelligent UI markup rendered statically (synthetic payload)', () => {
  it('prefers the static rendering over the lossy fallback', () => {
    const text = selectChatGptMessageText(dilParts, dilMetadata, 'assistant')
    expect(text).toBe(renderDilMarkdown(dilParts, dilMetadata))
    expect(text).toContain('Stretch **5 cm** · *slider 1–10*')
    expect(text).not.toContain('Current value unavailable')
  })

  it('needs model_dil_v2 metadata and keeps users, Markdown and renderable layout as before', () => {
    const { model_dil_v2: _dil, ...withoutDil } = dilMetadata
    expect(selectChatGptMessageText(dilParts, withoutDil, 'assistant')).toBe(dilParts)
    expect(selectChatGptMessageText(dilParts, dilMetadata, 'user')).toBe(dilParts)
    expect(selectChatGptMessageText('Plain **reply** {x}', dilMetadata, 'assistant')).toBe(
      'Plain **reply** {x}'
    )
    expect(selectChatGptMessageText(renderable, dilMetadata, 'assistant')).toBe(renderable)
  })

  it('exports the rendered Markdown through the parser with verified transcript', async () => {
    const parsed = await parse(detail(dilParts, dilMetadata))
    const reply = parsed.messages[1]
    expect(reply.content).toBe(renderDilMarkdown(dilParts, dilMetadata))
    expect(reply.content.match(/^```svg$/gm)).toHaveLength(4)
    expect(reply.content).toContain(
      '![Soft coil spring](https://images.openai.com/static-rsc-4/SYNTHETIC-soft-thumb?purpose=inline#ace-max-width=340)'
    )
    // The web images are attachments, so PDF/ZIP exports can embed their bytes.
    expect(reply.attachments?.map(attachment => attachment.assetRef)).toEqual(
      ['soft', 'stiff', 'single'].map(name => ({
        provider: 'chatgpt',
        kind: 'web-image',
        url: `https://images.openai.com/static-rsc-4/SYNTHETIC-${name}-thumb?purpose=inline`
      }))
    )
    expect(reply.referenceDiagnostics).toBeUndefined()
    expect(parsed.verification?.transcript.verified).toBe(true)
  })

  it('falls back to fallbackMarkdown when rendering fails, resolving image_group markers', async () => {
    const broken = `${dilParts}\n<card><Chart data={k}/></card>`
    const parsed = await parse(detail(broken, dilMetadata))
    const reply = parsed.messages[1]
    expect(reply.content).toContain(
      '**A spring pulls back because stretching it stores energy.**\n\n![Soft coil spring](https://images.openai.com/static-rsc-4/SYNTHETIC-soft-thumb?purpose=inline)\n\n**Soft spring (A)**'
    )
    expect(reply.content).toContain('Current value unavailable.')
    expect(reply.content).not.toContain('Unresolved reference')
    expect(reply.content).not.toMatch(/[\uE200-\uE2FF]/)
    expect(reply.referenceDiagnostics).toBeUndefined()
  })

  it('drops image_group markers whose images were not resolved', () => {
    const marker = '\uE200image_group\uE202{"query":["unknown query"]}\uE201'
    const metadata = { model_dil_v2: { fallbackMarkdown: `Intro\n\n${marker}\n\nOutro` } }
    expect(selectChatGptMessageText(carousel, metadata, 'assistant')).toBe('Intro\n\nOutro')
    const malformed = {
      model_dil_v2: { fallbackMarkdown: 'A \uE200image_group\uE202{bad\uE201 B' }
    }
    expect(selectChatGptMessageText(carousel, malformed, 'assistant')).toBe('A  B')
  })
})
