// @vitest-environment jsdom
// Synthetic payloads following the shapes of captured conversations.
import { afterEach, describe, expect, it, vi } from 'vitest'

const web = (ref: number, title: string) => ({
  type: 'search_result',
  url: `https://example.com/${ref}`,
  title,
  ref_id: { turn_index: 0, ref_type: 'search', ref_index: ref }
})

async function parse(messages: Array<Record<string, unknown>>) {
  const mapping: Record<string, unknown> = { root: { id: 'root', message: null, parent: null } }
  let parent = 'root'
  messages.forEach((message, i) => {
    const id = `m${i}`
    mapping[id] = { id, parent, message: { id, ...message } }
    parent = id
  })
  const payload = { title: 'T', current_node: parent, mapping, conversation_id: 'c1' }
  vi.stubGlobal('chrome', { runtime: { onMessage: { addListener: vi.fn() } } })
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () =>
        String(input).includes('/api/auth/session') ? { accessToken: 'synthetic' } : payload
    }))
  )
  const { ChatGPTParser } = await import('../../../src/contents/chatgpt-parser')
  return new ChatGPTParser().fetchConversationDetail('c1')
}

const user = (text: string) => ({
  author: { role: 'user' },
  recipient: 'all',
  content: { content_type: 'text', parts: [text] }
})
const answer = (text: string, metadata = {}) => ({
  author: { role: 'assistant' },
  recipient: 'all',
  content: { content_type: 'text', parts: [text] },
  metadata
})

afterEach(() => vi.unstubAllGlobals())

describe('ChatGPT thinking and search steps', () => {
  it('attaches steps to the answer that follows and leaves the transcript unchanged', async () => {
    const conversation = await parse([
      user('Tea?'),
      {
        author: { role: 'assistant' },
        recipient: 'all',
        content: {
          content_type: 'thoughts',
          thoughts: [{ summary: 'Planning', content: 'Search first.' }]
        }
      },
      {
        author: { role: 'assistant' },
        recipient: 'web.run',
        content: { content_type: 'code', text: '{"search_query":[{"q":"tea prices"}]}' }
      },
      {
        author: { role: 'tool', name: 'web.run' },
        recipient: 'all',
        content: { content_type: 'text', parts: [''] },
        metadata: { search_result_groups: [{ domain: 'example.com', entries: [web(0, 'Prices')] }] }
      },
      {
        author: { role: 'assistant' },
        recipient: 'web.run',
        content: { content_type: 'code', text: '{"open":[{"ref_id":"turn0search0"}]}' }
      },
      {
        author: { role: 'assistant' },
        recipient: 'gmail.search',
        content: { content_type: 'code', text: '{"query":"private words"}' }
      },
      {
        author: { role: 'assistant' },
        recipient: 'all',
        metadata: { finished_duration_sec: 24 },
        content: { content_type: 'reasoning_recap', content: 'Thought for 24s' }
      },
      answer('Green tea.')
    ])
    expect(conversation?.messages.map(message => message.content)).toEqual(['Tea?', 'Green tea.'])
    expect(conversation?.messages[1].activity).toEqual([
      { kind: 'thinking', title: 'Planning', text: 'Search first.', durationMs: 24_000 },
      {
        kind: 'search',
        queries: ['tea prices'],
        results: [
          expect.objectContaining({ title: 'Prices', url: 'https://example.com/0', private: false })
        ]
      },
      { kind: 'open', results: [expect.objectContaining({ title: 'Prices' })] },
      // A connector call names the tool only; its input may be private.
      { kind: 'tool', title: 'gmail search' }
    ])
  })

  it('ignores hidden messages and drops steps of a stopped reply', async () => {
    const conversation = await parse([
      user('One'),
      {
        author: { role: 'assistant' },
        recipient: 'all',
        content: { content_type: 'thoughts', thoughts: [{ summary: 'Stopped', content: 'x' }] }
      },
      user('Two'),
      {
        author: { role: 'assistant' },
        recipient: 'all',
        metadata: { is_visually_hidden_from_conversation: true },
        content: { content_type: 'thoughts', thoughts: [{ summary: 'Hidden', content: 'x' }] }
      },
      answer('Done')
    ])
    expect(conversation?.messages.at(-1)?.activity).toBeUndefined()
  })

  it('resolves <Cite> ids of an Intelligent UI reply through the search results', async () => {
    const conversation = await parse([
      user('Tea?'),
      {
        author: { role: 'tool', name: 'web.run' },
        recipient: 'all',
        content: { content_type: 'text', parts: [''] },
        metadata: {
          search_result_groups: [
            { domain: 'example.com', entries: [web(0, 'Unused'), web(1, 'Harvest')] }
          ]
        }
      },
      answer('Tea is green. <Cite refs={["turn0search1"]}/>\n\n<card>Hi</card>', {
        model_dil_v2: { fallbackMarkdown: 'x' }
      })
    ])
    const message = conversation!.messages[1]
    expect(message.content).toBe('Tea is green. [Harvest]\n\nHi')
    expect(message.references).toEqual([
      expect.objectContaining({ title: 'Harvest', url: 'https://example.com/1' })
    ])
    expect(message.interactive).toMatchObject({
      kind: 'chatgpt-dil',
      citations: { turn0search1: 0 }
    })
  })
})
