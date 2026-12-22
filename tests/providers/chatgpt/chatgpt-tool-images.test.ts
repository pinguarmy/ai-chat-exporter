// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import chatgptFixture from '../../fixtures/providers/chatgpt/2026-08-24-normal.json'
import type { AttachmentAssetRef, Conversation } from '../../../src/core/types'
import {
  chatGptAssetRef,
  chatGptFileIdFromPointer,
  isChatGptFileId
} from '../../../src/providers/chatgpt-images'

const chatGptFileId = (ref: AttachmentAssetRef | undefined) =>
  ref && 'fileId' in ref ? ref.fileId : undefined

let ChatGPTParser: typeof import('../../../src/contents/chatgpt-parser').ChatGPTParser

interface FixtureMessage {
  id?: string
  author?: { role?: string }
  recipient?: string
  metadata?: {
    is_visually_hidden_from_conversation?: boolean
    aggregate_result?: { messages?: Array<{ message_type?: string }> }
  }
  content?: { content_type?: string; parts?: Array<{ content_type?: string } | string | null> }
}
interface FixtureNode {
  parent?: string | null
  message?: FixtureMessage | null
}

const ok = (body: unknown) => ({ ok: true, status: 200, json: async () => body })

beforeAll(async () => {
  vi.stubGlobal('chrome', {
    storage: { local: { get: vi.fn(async () => ({})), set: vi.fn(), remove: vi.fn() } },
    runtime: { onMessage: { addListener: vi.fn() } }
  })
  ;({ ChatGPTParser } = await import('../../../src/contents/chatgpt-parser'))
})

async function parse(detail: unknown, id = 'conversation'): Promise<Conversation> {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) =>
      ok(String(url).includes('/api/auth/session') ? { accessToken: 'test-token' } : detail)
    )
  )
  return (await new ChatGPTParser().fetchConversationDetail(id))!
}

function activeBranch(detail: { mapping: unknown; current_node: string }): FixtureMessage[] {
  const mapping = detail.mapping as Record<string, FixtureNode | undefined>
  const chain: FixtureMessage[] = []
  let id: string | null | undefined = detail.current_node
  while (id) {
    const node: FixtureNode | undefined = mapping[id]
    if (!node) break
    if (node.message) chain.unshift(node.message)
    id = node.parent
  }
  return chain
}

const visibleTool = (message: FixtureMessage) =>
  message.author?.role === 'tool' &&
  !message.metadata?.is_visually_hidden_from_conversation &&
  (!message.recipient || message.recipient === 'all')

function toolImageCount(message: FixtureMessage): number {
  const parts = (message.content?.parts || []).filter(
    part => typeof part === 'object' && part?.content_type === 'image_asset_pointer'
  ).length
  const results =
    message.content?.content_type === 'execution_output'
      ? (message.metadata?.aggregate_result?.messages || []).filter(
          result => result.message_type === 'image'
        ).length
      : 0
  return parts + results
}

describe('ChatGPT tool-message images (real sanitized capture)', () => {
  it('exports every visible tool image in branch order without changing verification', async () => {
    let total = 0
    for (const detail of chatgptFixture.payload.details) {
      const parsed = await parse(detail, detail.conversation_id)
      expect(parsed.verification?.transcript.verified).toBe(true)
      const branch = activeBranch(detail)
      for (const [index, message] of branch.entries()) {
        if (!visibleTool(message)) continue
        const expected = toolImageCount(message)
        if (!expected) continue
        total += expected
        // The next exported assistant turn before the next user turn carries
        // them, or the tool message itself becomes an image-only assistant turn.
        const later = branch.slice(index + 1)
        const nextUser = later.findIndex(m => m.author?.role === 'user')
        const window = nextUser === -1 ? later : later.slice(0, nextUser)
        const carrier =
          window
            .filter(m => m.author?.role === 'assistant')
            .map(m => parsed.messages.find(turn => turn.id === m.id))
            .find(Boolean) ?? parsed.messages.find(turn => turn.id === message.id)
        expect(carrier?.role).toBe('assistant')
        const images = carrier!.attachments!.filter(a => a.type === 'image' && !a.uploaded)
        expect(images).toHaveLength(expected)
        expect(images.every(image => image.url === '')).toBe(true)
        // Provider order: the carrier sits after every earlier visible turn.
        const position = parsed.messages.indexOf(carrier!)
        const earlierUser = branch
          .slice(0, index)
          .filter(m => m.author?.role === 'user')
          .map(m => parsed.messages.findIndex(turn => turn.id === m.id))
          .filter(i => i >= 0)
        expect(Math.max(-1, ...earlierUser)).toBeLessThan(position)
      }
    }
    // 27 image pointers in a multimodal tool message plus one chart image.
    expect(total).toBe(28)
  })

  it('never writes tool text into the transcript', async () => {
    for (const detail of chatgptFixture.payload.details) {
      const parsed = await parse(detail, detail.conversation_id)
      const toolIds = activeBranch(detail)
        .filter(m => m.author?.role === 'tool' && !toolImageCount(m))
        .map(m => m.id)
      expect(parsed.messages.some(turn => toolIds.includes(turn.id))).toBe(false)
    }
  })
})

describe('ChatGPT tool-message images (synthetic payloads)', () => {
  // Hand-written payload, not captured from the provider.
  const node = (id: string, parent: string | null, message: Record<string, unknown>) => ({
    [id]: { id, parent, children: [], message: { id, ...message } }
  })
  const synthetic = (nodes: Array<Record<string, unknown>>, current: string) => ({
    id: 'synthetic-conversation',
    current_node: current,
    mapping: Object.assign({}, ...nodes)
  })
  const toolImages = (...pointers: string[]) => ({
    author: { role: 'tool' },
    recipient: 'all',
    content: {
      content_type: 'multimodal_text',
      parts: pointers.map(asset_pointer => ({
        content_type: 'image_asset_pointer',
        asset_pointer
      }))
    }
  })
  const text = (role: string, value: string) => ({
    author: { role },
    content: { content_type: 'text', parts: [value] }
  })

  it('attaches de-duplicated tool images to the following assistant turn', async () => {
    const parsed = await parse(
      synthetic(
        [
          node('u1', null, text('user', 'Draw two cats')),
          node('t1', 'u1', toolImages('sediment://file_aaa', 'sediment://file_bbb')),
          node('t2', 't1', toolImages('sediment://file_aaa')),
          node('hidden', 't2', {
            ...toolImages('sediment://file_hidden'),
            metadata: { is_visually_hidden_from_conversation: true }
          }),
          node('private', 'hidden', { ...toolImages('sediment://file_private'), recipient: 'x' }),
          node('a1', 'private', text('assistant', 'Here they are'))
        ],
        'a1'
      )
    )
    expect(parsed.messages.map(m => m.id)).toEqual(['u1', 'a1'])
    expect(parsed.messages[1].attachments?.map(a => chatGptFileId(a.assetRef))).toEqual([
      'file_aaa',
      'file_bbb'
    ])
    expect(parsed.messages[1].attachments?.[0]).toMatchObject({
      type: 'image',
      url: '',
      uploaded: false,
      assetRef: {
        provider: 'chatgpt',
        fileId: 'file_aaa',
        conversationId: 'synthetic-conversation'
      }
    })
    expect(parsed.verification?.transcript.verified).toBe(true)
  })

  it('emits an image-only assistant turn when a user turn follows the tool output', async () => {
    const parsed = await parse(
      synthetic(
        [
          node('u1', null, text('user', 'Plot it')),
          node('t1', 'u1', {
            author: { role: 'tool' },
            recipient: 'all',
            create_time: 1_700_000_000,
            content: { content_type: 'execution_output', text: 'private tool text' },
            metadata: {
              aggregate_result: {
                messages: [
                  { message_type: 'stream', text: 'ignored' },
                  { message_type: 'image', image_url: 'file-service://file-Chart1' }
                ]
              }
            }
          }),
          node('a-empty', 't1', { author: { role: 'assistant' }, content: { parts: [] } }),
          node('u2', 'a-empty', text('user', 'Thanks'))
        ],
        'u2'
      )
    )
    expect(parsed.messages.map(m => [m.id, m.role])).toEqual([
      ['u1', 'user'],
      ['t1', 'assistant'],
      ['u2', 'user']
    ])
    expect(parsed.messages[1].content).toBe('')
    expect(parsed.messages[1].timestamp).toBe(1_700_000_000_000)
    expect(parsed.messages[1].attachments?.map(a => chatGptFileId(a.assetRef))[0]).toBe(
      'file-Chart1'
    )
    expect(JSON.stringify(parsed.messages)).not.toContain('private tool text')
  })

  it('keeps an unparseable pointer as an image without a download reference', async () => {
    const parsed = await parse(
      synthetic(
        [
          node('u1', null, text('user', 'Draw')),
          node('t1', 'u1', toolImages('https://evil.example/x.png', '../file_x'))
        ],
        't1'
      )
    )
    expect(parsed.messages.at(-1)?.attachments).toEqual([
      { type: 'image', url: '', name: 'Image', uploaded: false },
      { type: 'image', url: '', name: 'Image', uploaded: false }
    ])
  })
})

describe('ChatGPT asset pointers', () => {
  it.each([
    ['sediment://file_00000000abc123', 'file_00000000abc123'],
    ['file-service://file-AbC123xyz', 'file-AbC123xyz'],
    ['sediment://file_abc/../../x', undefined],
    ['sediment://other', undefined],
    ['https://chatgpt.com/file_abc', undefined],
    [42, undefined]
  ])('reads the file id of %s', (pointer, fileId) => {
    expect(chatGptFileIdFromPointer(pointer)).toBe(fileId)
    expect(chatGptAssetRef(pointer, 'c')?.fileId).toBe(fileId)
  })

  it('accepts only path-safe file ids', () => {
    expect(isChatGptFileId('file_abc-DEF_123')).toBe(true)
    expect(isChatGptFileId('file_abc?x=1')).toBe(false)
    expect(isChatGptFileId('file_')).toBe(false)
  })
})

it('leaves out pictures a reasoning model only looked at', async () => {
  const { collectChatGptToolImages } = await import('../../../src/providers/chatgpt-images')
  const result = (name: string, reasoning_status?: string) => ({
    author: { role: 'tool', name },
    metadata: {
      ...(reasoning_status ? { reasoning_status } : {}),
      aggregate_result: {
        messages: [{ message_type: 'image', image_url: 'sediment://file_0000000000000001' }]
      }
    },
    content: { content_type: 'execution_output' }
  })
  expect(collectChatGptToolImages(result('python', 'is_reasoning'))).toEqual([])
  expect(collectChatGptToolImages(result('python'))).toHaveLength(1)
  expect(collectChatGptToolImages(result('python_user_visible', 'is_reasoning'))).toHaveLength(1)
})
