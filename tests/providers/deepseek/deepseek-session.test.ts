// @vitest-environment jsdom
/**
 * DeepSeek's sign-in, history paging and rendered messages. Requests and markup
 * follow DeepSeek's web client of December 2026; all content is synthetic (jsdom).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DeepSeekParser } from '../../../src/contents/deepseek-parser'
import { advanceDeepSeekCursor } from '../../../src/providers/deepseek-session'

vi.hoisted(() => {
  ;(globalThis as { chrome?: unknown }).chrome = {
    runtime: { onMessage: { addListener: () => {} } }
  }
})

const answer = (body: unknown) => ({ ok: true, status: 200, json: async () => body })
const ok = (biz: unknown) => answer({ code: 0, data: { biz_code: 0, biz_data: biz } })
const signedOut = () => answer({ code: 40003, msg: 'INVALID_TOKEN', data: null })
const stubFetch = (reply: (url: URL, init: RequestInit) => unknown) => {
  const mock = vi.fn(async (url: string, init: RequestInit) => reply(new URL(url), init))
  vi.stubGlobal('fetch', mock)
  return mock
}
const authorization = (init: RequestInit) => (init.headers as Record<string, string>).Authorization

beforeEach(() => {
  localStorage.clear()
  document.body.innerHTML = ''
})

describe('DeepSeek sign-in', () => {
  it.each([
    ['the wrapped value', JSON.stringify({ value: 'synthetic', __version: '0' })],
    ['the bare value of older builds', JSON.stringify('synthetic')]
  ])('sends the page token from %s to both endpoints', async (_name, stored) => {
    localStorage.setItem('userToken', stored)
    const mock = stubFetch(() => ok({ chat_sessions: [], has_more: false }))
    const parser = new DeepSeekParser()
    await parser.fetchAllConversations()
    await parser.fetchConversationDetail('chat')
    expect(mock.mock.calls.map(([, init]) => authorization(init))).toEqual([
      'Bearer synthetic',
      'Bearer synthetic'
    ])
  })

  it.each([
    ['nothing stored', null],
    ['a signed-out page', JSON.stringify({ value: null, __version: '0' })],
    ['an unreadable value', '{']
  ])('sends no token with %s', async (_name, stored) => {
    if (stored !== null) localStorage.setItem('userToken', stored)
    const mock = stubFetch(signedOut)
    await new DeepSeekParser().fetchAllConversations()
    expect(authorization(mock.mock.calls[0][1])).toBeUndefined()
  })

  it('reports a refused token as signed out, not as an account without chats', async () => {
    document.body.innerHTML = '<a href="/a/chat/s/visible-chat">Visible chat</a>'
    stubFetch(signedOut)
    const parser = new DeepSeekParser()
    const list = await parser.fetchAllConversations()
    expect(list.map(item => item.id)).toEqual(['visible-chat'])
    expect(parser.isAuthenticationRequired()).toBe(true)
    expect(parser.getConversationListMeta()).toEqual({ source: 'sidebar', complete: false })
  })

  it.each([
    ['another error code', { code: 50000, data: null }],
    ['an inner error code', { code: 0, data: { biz_code: 5, biz_data: null } }],
    ['an answer without a list', { code: 0, data: { biz_code: 0, biz_data: {} } }]
  ])('never calls a list complete after %s', async (_name, body) => {
    stubFetch(() => answer(body))
    const parser = new DeepSeekParser()
    await parser.fetchAllConversations()
    expect(parser.getConversationListMeta().complete).toBe(false)
    expect(parser.isAuthenticationRequired()).toBe(false)
  })

  it('returns no conversation when the detail request is refused', async () => {
    stubFetch(signedOut)
    expect(await new DeepSeekParser().fetchConversationDetail('chat')).toBeNull()
  })
})

describe('DeepSeek history paging', () => {
  /** Answers like the service: pinned chats first, the cursor's own row included. */
  const service = (rows: { id: string; pinned: boolean; updated_at: number }[], size: number) =>
    stubFetch(url => {
      const at = url.searchParams.get('lte_cursor.updated_at')
      const pinned = url.searchParams.get('lte_cursor.pinned') === 'true'
      const rest = rows.filter(row =>
        at === null
          ? true
          : row.pinned === pinned
            ? row.updated_at <= Number(at)
            : pinned && !row.pinned
      )
      return ok({ chat_sessions: rest.slice(0, size), has_more: rest.length > size })
    })
  const row = (id: string, updated_at: number, pinned = false) => ({ id, updated_at, pinned })

  it('reads pinned and older chats to the end, each once', async () => {
    const rows = [
      row('p1', 50, true),
      row('p2', 10, true),
      row('p3', 5, true),
      row('a', 99.5),
      row('b', 80),
      row('c', 70),
      row('d', 60)
    ]
    const mock = service(rows, 3)
    const parser = new DeepSeekParser()
    const list = await parser.fetchAllConversations()
    expect(list.map(item => item.id)).toEqual(rows.map(item => item.id))
    expect(parser.getConversationListMeta()).toMatchObject({ source: 'api', complete: true })
    expect(mock.mock.calls.map(([url]) => new URL(url).search)).toEqual([
      '?lte_cursor.pinned=false',
      '?lte_cursor.pinned=true&lte_cursor.updated_at=5',
      '?lte_cursor.pinned=false&lte_cursor.updated_at=80'
    ])
  })

  it('stops as incomplete when the position cannot advance', async () => {
    const mock = stubFetch(() => ok({ chat_sessions: [row('a', 1), row('b', 1)], has_more: true }))
    const parser = new DeepSeekParser()
    await parser.fetchAllConversations()
    expect(mock).toHaveBeenCalledTimes(2)
    expect(parser.getConversationListMeta().complete).toBe(false)
  })

  it('leaves the pinned part for good and ignores rows without a time', () => {
    const cursor = advanceDeepSeekCursor(null, [row('p', 5, true), row('a', 90), { id: 'x' }])
    expect(cursor).toEqual({ pinned: false, updatedAt: 90 })
    expect(advanceDeepSeekCursor(cursor, [row('p', 1, true)])).toEqual(cursor)
    expect(advanceDeepSeekCursor(null, [{ id: 'x' }])).toBeNull()
  })
})

describe('DeepSeek rendered page', () => {
  const question = (text: string) =>
    `<div><div class="d29f3d7d ds-message _63c77b1"><div class="fbb737a4"><div class="ds-collapsible-text"><div><span>${text}</span></div></div><div class="ds-collapsible-text-toggle-button"><div></div></div></div></div></div>`
  const reply = (text: string, before = '') =>
    `<div><div class="ds-message _63c77b1">${before}<div class="ds-markdown ds-assistant-message-main-content"><p class="ds-markdown-paragraph"><span>${text}</span></p></div></div></div>`
  const parse = async (html: string) => {
    document.body.innerHTML = html
    return (await new DeepSeekParser().parseCurrentConversation())!
  }

  it('keeps every question and reply in page order', async () => {
    const turns = [1, 2, 3, 4, 5]
    const conversation = await parse(turns.map(n => question(`Q${n}`) + reply(`A${n}`)).join(''))
    expect(conversation.messages.map(({ role, content }) => [role, content])).toEqual(
      turns.flatMap(n => [
        ['user', `Q${n}`],
        ['assistant', `A${n}`]
      ])
    )
    expect(conversation.sourceCompleteness).toBe('unverified')
    expect(conversation.verification?.transcript.reasons).toEqual(['source_unverified'])
  })

  it('keeps the line breaks and spacing of a question', async () => {
    const { messages } = await parse(question('one\n  two &lt;b&gt;') + reply('A'))
    expect(messages[0].content).toBe('one\n  two <b>')
  })

  it('keeps thinking apart from the reply and drops code controls', async () => {
    const thinking =
      '<div><span>Thought for 3 seconds</span><div class="ds-think-content"><div class="ds-markdown"><p>Synthetic step</p></div></div></div>'
    const code =
      '<div class="md-code-block"><div class="md-code-block-banner-wrap"><span>js</span><div role="button">Copy</div><div role="button">Download</div></div><pre>run()</pre></div>'
    const { messages } = await parse(question('Q') + reply(`A${code}`, thinking))
    expect(messages[1].content.replace(/\s+/g, ' ')).toBe('A run()')
    expect(messages[1].activity).toEqual([{ kind: 'thinking', text: 'Synthetic step' }])
  })

  it('says so when a message has no recognizable role, and never guesses it', async () => {
    const unknown = '<div class="ds-message"><div>Something new</div></div>'
    const interrupted = '<div class="ds-message"><div></div></div>'
    const conversation = await parse(question('Q') + interrupted + unknown + reply('A'))
    expect(conversation.messages.map(message => message.role)).toEqual(['user', 'assistant'])
    expect(conversation.verification?.transcript.reasons).toEqual([
      'source_unverified',
      'message_role_not_found'
    ])
  })
})
