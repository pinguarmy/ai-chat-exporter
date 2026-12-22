import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  claudeCodeSessionId,
  fetchClaudeCodeSession,
  parseClaudeCodeSession
} from '../../../src/providers/claude-code-session'
import { conversationToMarkdown } from '../../../src/core/export-markdown'

const ID = 'session_01Synthetic'
const session = {
  title: 'Synthetic session',
  created_at: '2026-01-02T03:04:05Z',
  config: { model: 'claude-synthetic-1' }
}

let n = 0
const event = (type: string, payload: Record<string, unknown>, sequence: number) => ({
  event_type: type,
  event_id: `e${++n}`,
  sequence_num: String(sequence),
  created_at: '2026-01-02T03:04:06Z',
  payload: { type, uuid: `u${n}`, parent_tool_use_id: null, ...payload }
})
const said = (...content: unknown[]) => ({
  message: { role: 'assistant', model: 'claude-synthetic-1', content }
})
const typed = (content: unknown) => ({ message: { role: 'user', content } })
const numbered = (items: [string, Record<string, unknown>][]) =>
  items.map(([type, payload], index) => event(type, payload, index + 1))

const EVENTS = () =>
  numbered([
    ['system', { subtype: 'init' }],
    [
      'user',
      {
        ...typed('@"/root/.claude/uploads/x/a-notes.md" Fix the bug'),
        file_attachments: [{ file_name: 'notes.md', file_uuid: 'f', is_image: false }]
      }
    ],
    [
      'assistant',
      { ...said({ type: 'thinking', thinking: 'Look first.' }), thinking_duration_ms: 3000 }
    ],
    ['assistant', said({ type: 'text', text: 'I will look at [a.ts](/repo/src/a.ts).' })],
    [
      'assistant',
      said({
        type: 'tool_use',
        id: 't1',
        name: 'Bash',
        input: { command: 'npm test', description: 'Run tests' }
      })
    ],
    ['user', typed([{ type: 'tool_result', tool_use_id: 't1', content: '1 failed' }])],
    [
      'assistant',
      said({ type: 'tool_use', id: 't2', name: 'mcp__mail__read', input: { q: 'PRIVATE-ARG' } })
    ],
    ['user', typed([{ type: 'tool_result', tool_use_id: 't2', content: 'PRIVATE-RESULT' }])],
    ['assistant', { ...said({ type: 'text', text: 'SUBAGENT-TEXT' }), parent_tool_use_id: 't9' }],
    ['user', { ...typed('SUMMARY-FOR-THE-MODEL'), isSynthetic: true }],
    [
      'user',
      {
        ...typed('<task-notification>x</task-notification>'),
        origin: { kind: 'task-notification' }
      }
    ],
    [
      'assistant',
      said({
        type: 'tool_use',
        id: 't3',
        name: 'Edit',
        input: { file_path: '/repo/src/a.ts', old_string: 'a', new_string: 'b' }
      })
    ],
    ['assistant', said({ type: 'text', text: 'Fixed.' })],
    ['user', typed([{ type: 'text', text: 'Thanks' }])]
  ])

afterEach(() => vi.unstubAllGlobals())

describe('Claude Code sessions', () => {
  it('recognizes session pages only', () => {
    expect(claudeCodeSessionId(`https://claude.ai/code/${ID}?x=1`)).toBe(ID)
    expect(claudeCodeSessionId('https://claude.ai/code/new')).toBeNull()
    expect(claudeCodeSessionId('https://claude.ai/chat/abc')).toBeNull()
  })

  it('keeps what the user and Claude said and drops runtime and subagent messages', () => {
    const conversation = parseClaudeCodeSession(ID, session, { events: EVENTS(), finished: true })!
    expect(conversation.messages.map(m => [m.role, m.content])).toEqual([
      ['user', 'Fix the bug'],
      ['assistant', 'I will look at `a.ts`.'],
      ['assistant', 'Fixed.'],
      ['user', 'Thanks']
    ])
    expect(conversation.verification?.transcript.verified).toBe(true)
    expect(conversation.messages[0].attachments?.[0]).toMatchObject({ name: 'notes.md', url: '' })
    expect(conversation.messages[1].activity).toEqual([
      { kind: 'thinking', text: 'Look first.', durationMs: 3000 }
    ])
    expect(conversation.messages[2].activity?.map(step => step.title)).toEqual([
      'Run tests',
      'mail: read',
      'Edit /repo/src/a.ts'
    ])
    expect(conversation.messages[2].activity?.[0].output).toBe('1 failed')
    expect(JSON.stringify(conversation.messages)).not.toContain('PRIVATE')
  })

  it('prints one reply per turn, with steps only on request', () => {
    const conversation = parseClaudeCodeSession(ID, session, { events: EVENTS(), finished: true })!
    const plain = conversationToMarkdown(conversation, { format: 'markdown' } as never)
    expect(plain.match(/^### /gm)).toHaveLength(3)
    expect(plain).not.toContain('npm test')
    const full = conversationToMarkdown(conversation, {
      format: 'markdown',
      includeThinking: true,
      includeSearchDetails: true
    } as never)
    expect(full).toContain('npm test')
    expect(full).toContain('Look first.')
  })

  it('does not call a session complete when an event is missing', () => {
    const events = EVENTS()
    events.splice(4, 1)
    const gap = parseClaudeCodeSession(ID, session, { events, finished: true })!
    expect(gap.verification?.transcript).toMatchObject({
      verified: false,
      reasons: ['event_sequence_gap']
    })
    const cut = parseClaudeCodeSession(ID, session, { events: EVENTS(), finished: false })!
    expect(cut.verification?.transcript.reasons).toEqual(['event_pages_unfinished'])
  })

  it('follows event pages to the end', async () => {
    const events = EVENTS()
    const urls: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      urls.push(url)
      const body = !url.includes('/events')
        ? { response_shape: session }
        : url.includes('cursor=c%2F1')
          ? { data: events.slice(5) }
          : { data: events.slice(0, 5), next_cursor: 'c/1' }
      return new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } })
    })
    const result = await fetchClaudeCodeSession(ID)
    expect(urls).toHaveLength(3)
    expect(result.status === 'ok' && result.conversation?.sourceCompleteness).toBe('verified')
  })
})
