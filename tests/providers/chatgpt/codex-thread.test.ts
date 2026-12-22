import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  codexThreadId,
  codexThreadRequestId,
  fetchCodexThread,
  parseCodexThread
} from '../../../src/providers/codex-thread'

const ID = '00000000-0000-4000-8000-000000000001'
const thread = {
  id: ID,
  name: 'Synthetic thread',
  createdAt: 1_760_000_000,
  model: 'gpt-synthetic'
}
const entry = (item: Record<string, unknown>) => ({ turnId: 't', item })
const ENTRIES = [
  entry({ id: '1', type: 'userMessage', content: [{ type: 'text', text: 'List primes\n' }] }),
  entry({ id: '2', type: 'agentMessage', phase: 'commentary', text: 'Writing the script.' }),
  entry({
    id: '3',
    type: 'commandExecution',
    command: "/bin/bash -lc 'python3 p.py'",
    commandActions: [{ type: 'unknown', command: 'python3 p.py' }],
    aggregatedOutput: '2 3 5\n',
    exitCode: 0
  }),
  entry({
    id: '4',
    type: 'fileChange',
    changes: [{ path: 'p.py', kind: { type: 'update' }, diff: '-a\n+b' }]
  }),
  entry({
    id: '5',
    type: 'mcpToolCall',
    server: 'mail',
    tool: 'read',
    arguments: { q: 'PRIVATE' }
  }),
  entry({
    id: '6',
    type: 'webSearch',
    query: 'primes',
    action: { type: 'search', query: 'primes' }
  }),
  entry({
    id: '7',
    type: 'agentMessage',
    phase: 'final_answer',
    text: 'See [p.py](/workspace/p.py) and [docs](https://example.com/).\n\n```md\n[x](/y)\n```'
  })
]

afterEach(() => vi.unstubAllGlobals())

describe('Codex threads', () => {
  it('recognizes thread pages and keeps their ids apart from chat ids', () => {
    const request = codexThreadRequestId(`https://chatgpt.com/local/${ID}?a=1`)
    expect(request).toBe(`codex:${ID}`)
    expect(codexThreadId(request!)).toBe(ID)
    expect(codexThreadId(ID)).toBeNull()
    expect(codexThreadRequestId(`https://chatgpt.com/c/${ID}`)).toBeNull()
  })

  it('turns items into one reply with its steps', () => {
    const conversation = parseCodexThread(ID, { thread, entries: ENTRIES, finished: true })!
    expect(conversation).toMatchObject({ title: 'Synthetic thread', platform: 'chatgpt' })
    expect(conversation.messages.map(m => [m.role, m.channel])).toEqual([
      ['user', undefined],
      ['assistant', 'commentary'],
      ['assistant', 'final']
    ])
    const answer = conversation.messages[2]
    expect(answer.content).toBe(
      'See `p.py` and [docs](https://example.com/).\n\n```md\n[x](/y)\n```'
    )
    expect(answer.activity).toEqual([
      { kind: 'tool', title: 'Command', text: 'python3 p.py', output: '2 3 5' },
      { kind: 'tool', title: 'Edit p.py', text: '-a\n+b' },
      { kind: 'tool', title: 'mail: read' },
      { kind: 'search', queries: ['primes'] }
    ])
    expect(conversation.sourceCompleteness).toBe('verified')
    expect(
      parseCodexThread(ID, { thread, entries: ENTRIES, finished: false })!.sourceCompleteness
    ).toBe('unverified')
  })

  it('pages with read-only requests until the server has no further cursor', async () => {
    const sent: { method: string; params?: Record<string, unknown> }[] = []
    class FakeSocket extends EventTarget {
      constructor(
        readonly url: string,
        readonly protocols: string[]
      ) {
        super()
        queueMicrotask(() => this.dispatchEvent(new Event('open')))
      }
      send(data: string) {
        const request = JSON.parse(data)
        sent.push(request)
        if (!request.id) return
        const second = request.params?.cursor === 'next'
        const result =
          request.method === 'thread/read'
            ? { thread }
            : request.method === 'thread/items/list'
              ? {
                  data: second ? ENTRIES.slice(3) : ENTRIES.slice(0, 3),
                  nextCursor: second ? null : 'next'
                }
              : {}
        queueMicrotask(() =>
          this.dispatchEvent(
            new MessageEvent('message', { data: JSON.stringify({ id: request.id, result }) })
          )
        )
      }
      close() {
        this.dispatchEvent(new Event('close'))
      }
    }
    vi.stubGlobal('WebSocket', FakeSocket)
    const conversation = await fetchCodexThread(ID, 'synthetic')
    expect(sent.map(request => request.method)).toEqual([
      'initialize',
      'initialized',
      'thread/read',
      'thread/items/list',
      'thread/items/list'
    ])
    expect(conversation?.messages).toHaveLength(3)
    expect(conversation?.sourceCompleteness).toBe('verified')
  })

  it('reports a refused connection as an error', async () => {
    class Refused extends EventTarget {
      constructor() {
        super()
        queueMicrotask(() => this.dispatchEvent(new Event('error')))
      }
      close() {}
    }
    vi.stubGlobal('WebSocket', Refused)
    await expect(fetchCodexThread(ID, 'synthetic')).rejects.toThrow('Codex request failed')
  })
})
