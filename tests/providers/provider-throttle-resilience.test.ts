// @vitest-environment jsdom
/**
 * Provider throttling is reported the same way by every provider read: a
 * rate-limit error (or the `{ error, meta: { rateLimited, retryAfterMs } }`
 * runtime answer) that carries Retry-After, never a generic failure, a sign-out
 * or a silently truncated list. These are mocked-fetch tests: they prove the
 * parser/runtime contract, not that any signed-in provider currently behaves
 * this way.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  PROVIDER_RATE_LIMITED_ERROR,
  type ProviderRateLimitError,
  readRateLimit
} from '../../src/core/provider-rate-limit'
import { createRunGuard } from '../../src/core/run-deadline'
import { globalWithChrome, withSessionMirror, type StorageData } from '../helpers/chrome-mock'

type Respond = (value?: unknown) => void
type Listener = (message: unknown, sender: unknown, respond: Respond) => unknown
type Reply = { data?: unknown; error?: string; meta?: Record<string, unknown> }

const storageData: StorageData = {}
let listeners: Listener[] = []

function installChrome(extra: StorageData = {}) {
  listeners = []
  for (const key of Object.keys(storageData)) delete storageData[key]
  Object.assign(storageData, extra)
  globalWithChrome.chrome = {
    storage: withSessionMirror({
      get: vi.fn(async () => storageData),
      set: vi.fn(async (items: StorageData) => {
        Object.assign(storageData, items)
      }),
      remove: vi.fn(async () => {})
    }),
    runtime: {
      id: 'test',
      getURL: (path: string) => path,
      onMessage: { addListener: (next: Listener) => listeners.push(next) }
    }
  }
}

function send(listener: Listener, message: unknown, sender: unknown = { id: 'test' }) {
  return new Promise<Reply>(resolve => listener(message, sender, resolve as Respond))
}

const headers = (values: Record<string, string> = {}) => ({
  get: (name: string) => values[name.toLowerCase()] ?? null
})
const reply = (status: number, body: unknown = {}, headerValues: Record<string, string> = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  headers: headers(headerValues),
  json: async () => body,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body))
})
const throttled = (retryAfter = '1') => reply(429, {}, { 'retry-after': retryAfter })
const cloudflare403 = () => reply(403, {}, { 'content-type': 'text/html; charset=UTF-8' })
const json403 = () => reply(403, {}, { 'content-type': 'application/json' })
const rows = (count: number, prefix = 'c') =>
  Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}`, title: `Synthetic ${i}` }))

/** Run a promise to completion while fake timers drive its retry waits. */
async function settle<T>(promise: Promise<T>) {
  const outcome = promise.then(
    value => ({ value }) as { value: T; error?: undefined },
    error => ({ error }) as { value?: undefined; error: unknown }
  )
  await vi.runAllTimersAsync()
  return outcome
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, 23, 12, 0, 0))
  document.body.innerHTML = ''
  window.history.pushState({}, '', '/')
  installChrome()
  vi.resetModules()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Claude', () => {
  const org = 'a1b2c3d4-e5f6-7890-abcd-ef1234567890'
  const session = () => reply(200, { orgID: org })
  const listUrl = (offset: number) => `chat_conversations?limit=100&offset=${offset}`
  const claude = async () => new (await import('../../src/contents/claude-parser')).ClaudeParser()

  function listFetch(page2: () => ReturnType<typeof reply>) {
    return vi.fn(async (url: string) => {
      if (url.endsWith('/api/auth/session')) return session()
      if (url.includes(listUrl(0))) return reply(200, rows(100))
      if (url.includes(listUrl(100))) return page2()
      return reply(200, [])
    })
  }
  const listCalls = (fetchMock: ReturnType<typeof listFetch>, offset: number) =>
    fetchMock.mock.calls.filter(([url]) => String(url).includes(listUrl(offset))).length

  it('retries a throttled list page and finishes complete', async () => {
    let calls = 0
    const fetchMock = listFetch(() => (calls++ === 0 ? throttled() : reply(200, rows(3, 'late'))))
    vi.stubGlobal('fetch', fetchMock)
    const parser = await claude()

    const { value } = await settle(parser.fetchAllConversations())

    expect(value).toHaveLength(103)
    expect(parser.getConversationListMeta()).toMatchObject({ source: 'api', complete: true })
    expect(parser.getConversationListMeta()).not.toHaveProperty('rateLimited')
    expect(listCalls(fetchMock, 100)).toBe(2)
  })

  it('throws with Retry-After when nothing was fetched and retries are exhausted', async () => {
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('/api/auth/session') ? session() : throttled('7')
    )
    vi.stubGlobal('fetch', fetchMock)

    const { error } = await settle((await claude()).fetchAllConversations())

    expect(error).toMatchObject({ name: 'ProviderRateLimitError' })
    expect((error as ProviderRateLimitError).retryAfterMs).toBe(7000)
    expect(fetchMock).toHaveBeenCalledTimes(1 + 4) // session + first try + 3 retries
  })

  it('returns the partial list flagged rateLimited when a later page stays throttled', async () => {
    const fetchMock = listFetch(() => throttled('9'))
    vi.stubGlobal('fetch', fetchMock)
    const parser = await claude()

    const { value } = await settle(parser.fetchAllConversations())

    expect(value).toHaveLength(100)
    expect(parser.getConversationListMeta()).toMatchObject({
      source: 'api',
      complete: false,
      pagesFetched: 1,
      rateLimited: true,
      retryAfterMs: 9000
    })
    expect(listCalls(fetchMock, 100)).toBe(4)
  })

  it('waits max(Retry-After, 5 s / 15 s / 45 s) between retries', async () => {
    const fetchMock = listFetch(() => throttled('20'))
    vi.stubGlobal('fetch', fetchMock)
    const parser = await claude()
    const done = parser.fetchAllConversations()

    await vi.advanceTimersByTimeAsync(0)
    expect(listCalls(fetchMock, 100)).toBe(1)
    await vi.advanceTimersByTimeAsync(19_999)
    expect(listCalls(fetchMock, 100)).toBe(1) // max(20 s, 5 s)
    await vi.advanceTimersByTimeAsync(1)
    expect(listCalls(fetchMock, 100)).toBe(2)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(listCalls(fetchMock, 100)).toBe(3) // max(20 s, 15 s)
    await vi.advanceTimersByTimeAsync(44_999)
    expect(listCalls(fetchMock, 100)).toBe(3) // max(20 s, 45 s)
    await vi.advanceTimersByTimeAsync(1)
    expect(listCalls(fetchMock, 100)).toBe(4)
    await vi.runAllTimersAsync()
    await done
  })

  it('does not wait in-parser for a Retry-After above two minutes', async () => {
    const fetchMock = listFetch(() => throttled('180'))
    vi.stubGlobal('fetch', fetchMock)
    const parser = await claude()

    const { value } = await settle(parser.fetchAllConversations())

    expect(listCalls(fetchMock, 100)).toBe(1)
    expect(value).toHaveLength(100)
    expect(parser.getConversationListMeta()).toMatchObject({
      rateLimited: true,
      retryAfterMs: 180_000
    })
  })

  it('stops retrying when the automatic-run guard closes during the wait', async () => {
    const fetchMock = listFetch(() => throttled('1'))
    vi.stubGlobal('fetch', fetchMock)
    const parser = await claude()
    const guard = createRunGuard({ notAfter: Date.now() + 3_000 })

    // Page 1 succeeds; page 2 throttles; the 5 s wait crosses the deadline.
    await settle(parser.fetchAllConversations({ guard }))

    expect(guard.closed).toBe(true)
    expect(listCalls(fetchMock, 100)).toBe(1)
    expect(parser.getConversationListMeta()).toMatchObject({ windowClosed: true })
  })

  it('reports a Cloudflare 403 HTML detail as throttling with Retry-After, JSON 403 as auth', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(session())
        .mockResolvedValueOnce(reply(403, {}, { 'content-type': 'text/html', 'retry-after': '12' }))
    )
    const parser = await claude()
    const first = await settle(parser.fetchConversationDetail('conversation-id'))
    expect(readRateLimit(first.error)).toEqual({ rateLimited: true, retryAfterMs: 12_000 })
    expect(parser.isAuthenticationRequired()).toBe(false)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json403())
    )
    const authParser = await claude()
    await expect(authParser.fetchConversationDetail('conversation-id')).resolves.toBeNull()
    expect(authParser.isAuthenticationRequired()).toBe(true)
  })

  describe('runtime', () => {
    const id = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
    async function listener() {
      await import('../../src/contents/claude-parser')
      return listeners[listeners.length - 1]
    }

    it('FETCH_ALL_CONVERSATIONS answers the rate-limited shape with retryAfterMs', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          url.endsWith('/api/auth/session') ? session() : throttled('7')
        )
      )
      const l = await listener()
      const pending = send(l, { type: 'FETCH_ALL_CONVERSATIONS' })
      await vi.runAllTimersAsync()
      const response = await pending
      expect(response.error).toBe(PROVIDER_RATE_LIMITED_ERROR)
      expect(response.meta).toMatchObject({ rateLimited: true, retryAfterMs: 7000 })
      expect(response.data).toBeUndefined()
    })

    it('FETCH_ALL_CONVERSATIONS partial list carries meta.rateLimited next to complete:false', async () => {
      vi.stubGlobal(
        'fetch',
        listFetch(() => throttled('9'))
      )
      const l = await listener()
      const pending = send(l, { type: 'FETCH_ALL_CONVERSATIONS' })
      await vi.runAllTimersAsync()
      const response = await pending
      expect(response.data).toHaveLength(100)
      expect(response.meta).toMatchObject({
        complete: false,
        rateLimited: true,
        retryAfterMs: 9000
      })
    })

    it('FETCH_CONVERSATION_DETAIL answers the rate-limited shape', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          url.endsWith('/api/auth/session') ? session() : throttled('4')
        )
      )
      const l = await listener()
      const response = await send(l, { type: 'FETCH_CONVERSATION_DETAIL', data: { id } })
      expect(response).toEqual({
        error: PROVIDER_RATE_LIMITED_ERROR,
        meta: { rateLimited: true, retryAfterMs: 4000 }
      })
    })

    it('PARSE_CONVERSATION throttled answers rate-limited, not apiDetailUnavailable, and caches under 30 s', async () => {
      window.history.pushState({}, '', `/chat/${id}`)
      const fetchMock = vi.fn(async (url: string) =>
        url.endsWith('/api/auth/session') ? session() : throttled('20')
      )
      vi.stubGlobal('fetch', fetchMock)
      const l = await listener()

      const first = await send(l, { type: 'PARSE_CONVERSATION' })
      expect(first.error).toBe(PROVIDER_RATE_LIMITED_ERROR)
      expect(first.meta).toEqual({ rateLimited: true, retryAfterMs: 20_000 })
      expect(first.meta).not.toHaveProperty('apiDetailRequired')
      const afterFirst = fetchMock.mock.calls.length

      vi.advanceTimersByTime(10_000)
      const cached = await send(l, { type: 'PARSE_CONVERSATION' })
      expect(fetchMock.mock.calls.length).toBe(afterFirst)
      expect(cached.error).toBe(PROVIDER_RATE_LIMITED_ERROR)
      expect(cached.meta).toEqual({ rateLimited: true, retryAfterMs: 10_000 })

      // After a >= 30 s back-off the orchestrator's retry reaches the provider.
      vi.advanceTimersByTime(20_000)
      await send(l, { type: 'PARSE_CONVERSATION' })
      expect(fetchMock.mock.calls.length).toBeGreaterThan(afterFirst)
    })

    it('windowClosed keeps precedence over a throttle', async () => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async (url: string) =>
          url.endsWith('/api/auth/session') ? session() : throttled('1')
        )
      )
      const l = await listener()
      // The in-parser 5 s wait crosses the deadline, so the list pauses.
      const pending = send(l, {
        type: 'FETCH_ALL_CONVERSATIONS',
        data: { deadline: { notAfter: Date.now() + 3_000 } }
      })
      await vi.runAllTimersAsync()
      expect((await pending).meta).toMatchObject({ windowClosed: true })
    })
  })
})

describe('ChatGPT', () => {
  const chatgpt = async () =>
    new (await import('../../src/contents/chatgpt-parser')).ChatGPTParser()
  const pageUrl = (offset: number) => `/backend-api/conversations?offset=${offset}&limit=100`

  function fetchWith(handlers: {
    page2?: () => ReturnType<typeof reply>
    page1?: () => ReturnType<typeof reply>
    detail?: () => ReturnType<typeof reply>
  }) {
    return vi.fn(async (url: string) => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      if (url.includes(pageUrl(0)))
        return (handlers.page1 ?? (() => reply(200, { items: rows(100) })))()
      if (url.includes(pageUrl(100))) return (handlers.page2 ?? (() => reply(200, { items: [] })))()
      if (url.includes('/backend-api/conversation/'))
        return (handlers.detail ?? (() => reply(200, {})))()
      return reply(404)
    })
  }
  const pageCalls = (fetchMock: ReturnType<typeof fetchWith>, offset: number) =>
    fetchMock.mock.calls.filter(([url]) => String(url).includes(pageUrl(offset))).length

  it('retries a throttled list page and finishes complete', async () => {
    let calls = 0
    const fetchMock = fetchWith({
      page2: () => (calls++ === 0 ? reply(503) : reply(200, { items: rows(5, 'late') }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const parser = await chatgpt()

    const { value } = await settle(parser.fetchAllConversations())

    expect(value).toHaveLength(105)
    expect(parser.getConversationListMeta()).toMatchObject({ source: 'api', complete: true })
    expect(pageCalls(fetchMock, 100)).toBe(2)
  })

  it('throws with Retry-After when the first page stays throttled', async () => {
    const fetchMock = fetchWith({ page1: () => throttled('6') })
    vi.stubGlobal('fetch', fetchMock)

    const { error } = await settle((await chatgpt()).fetchAllConversations())

    expect(error).toMatchObject({ name: 'ProviderRateLimitError' })
    expect((error as ProviderRateLimitError).retryAfterMs).toBe(6000)
    expect(pageCalls(fetchMock, 0)).toBe(4)
  })

  it('returns the partial list flagged rateLimited when page 2 stays throttled', async () => {
    vi.stubGlobal('fetch', fetchWith({ page2: () => throttled('9') }))
    const parser = await chatgpt()

    const { value } = await settle(parser.fetchAllConversations())

    expect(value).toHaveLength(100)
    expect(parser.getConversationListMeta()).toMatchObject({
      source: 'api',
      complete: false,
      rateLimited: true,
      retryAfterMs: 9000
    })
  })

  it('classifies a Cloudflare 403 HTML list page as throttling but keeps a JSON 403 as auth', async () => {
    vi.stubGlobal('fetch', fetchWith({ page1: cloudflare403 }))
    const blocked = await settle((await chatgpt()).fetchAllConversations())
    expect(blocked.error).toMatchObject({ name: 'ProviderRateLimitError' })

    vi.stubGlobal('fetch', fetchWith({ page1: json403 }))
    const parser = await chatgpt()
    const { value, error } = await settle(parser.fetchAllConversations())
    expect(error).toBeUndefined()
    expect(value).toEqual([]) // sidebar fallback
    expect(parser.isAuthenticationRequired()).toBe(true)
    expect(parser.getConversationListMeta()).toMatchObject({ source: 'sidebar', complete: false })
  })

  it('still refreshes the token once on 401 before listing', async () => {
    let first = true
    const fetchMock = fetchWith({
      page1: () => {
        if (first) {
          first = false
          return reply(401)
        }
        return reply(200, { items: rows(2) })
      }
    })
    vi.stubGlobal('fetch', fetchMock)
    const parser = await chatgpt()
    const { value } = await settle(parser.fetchAllConversations())
    expect(value).toHaveLength(2)
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).endsWith('/api/auth/session'))
    ).toHaveLength(2)
  })

  it('does not retry detail reads in-parser and carries Retry-After', async () => {
    const fetchMock = fetchWith({ detail: () => reply(503, {}, { 'retry-after': '30' }) })
    vi.stubGlobal('fetch', fetchMock)

    const { error } = await settle((await chatgpt()).fetchConversationDetail('abc'))

    expect(readRateLimit(error)).toEqual({ rateLimited: true, retryAfterMs: 30_000 })
    expect(
      fetchMock.mock.calls.filter(([url]) => String(url).includes('/backend-api/conversation/'))
    ).toHaveLength(1)
  })

  it('keeps a JSON 403 detail as a non-throttle failure', async () => {
    vi.stubGlobal('fetch', fetchWith({ detail: json403 }))
    const { value, error } = await settle((await chatgpt()).fetchConversationDetail('abc'))
    expect(error).toBeUndefined()
    expect(value).toBeNull()
  })

  describe('runtime', () => {
    async function listener() {
      await import('../../src/contents/chatgpt-parser')
      return listeners[listeners.length - 1]
    }

    it('FETCH_ALL_CONVERSATIONS and FETCH_CONVERSATION_DETAIL answer the rate-limited shape', async () => {
      vi.stubGlobal(
        'fetch',
        fetchWith({ page1: () => throttled('3'), detail: () => throttled('4') })
      )
      const l = await listener()
      const listPending = send(l, { type: 'FETCH_ALL_CONVERSATIONS' })
      await vi.runAllTimersAsync()
      const list = await listPending
      expect(list.error).toBe(PROVIDER_RATE_LIMITED_ERROR)
      expect(list.meta).toMatchObject({ rateLimited: true, retryAfterMs: 3000 })

      const detail = await send(l, { type: 'FETCH_CONVERSATION_DETAIL', data: { id: 'abc' } })
      expect(detail).toEqual({
        error: PROVIDER_RATE_LIMITED_ERROR,
        meta: { rateLimited: true, retryAfterMs: 4000 }
      })
    })

    it('FETCH_RECENT_CHATGPT_PAGE answers rate-limited and keeps the restriction meta', async () => {
      vi.stubGlobal('fetch', fetchWith({ page1: () => throttled('30') }))
      const l = await listener()
      const response = await send(l, { type: 'FETCH_RECENT_CHATGPT_PAGE' })
      expect(response.error).toBe(PROVIDER_RATE_LIMITED_ERROR)
      expect(response.meta).toMatchObject({
        rateLimited: true,
        restriction: { reason: 'rate_limited' }
      })
      expect(response.meta?.retryAfterMs).toBeGreaterThan(29_000)
      expect(response.meta?.retryAfterMs).toBeLessThanOrEqual(30_000)
    })

    it('FETCH_RECENT_CHATGPT_PAGE treats a Cloudflare challenge as rate-limited and JSON 403 as auth', async () => {
      vi.stubGlobal('fetch', fetchWith({ page1: cloudflare403 }))
      const l = await listener()
      const blocked = await send(l, { type: 'FETCH_RECENT_CHATGPT_PAGE' })
      expect(blocked.meta).toMatchObject({ rateLimited: true })

      vi.stubGlobal('fetch', fetchWith({ page1: json403 }))
      const auth = await send(l, { type: 'FETCH_RECENT_CHATGPT_PAGE' })
      expect(auth.error).toBe('ChatGPT recent export request failed.')
      expect(auth.meta).toEqual({
        restriction: expect.objectContaining({ reason: 'authentication_required' })
      })
    })
  })
})

describe('DeepSeek', () => {
  const deepseek = async () =>
    new (await import('../../src/contents/deepseek-parser')).DeepSeekParser()
  const page = (n: number, hasMore: boolean) =>
    reply(200, { code: 0, data: { biz_data: { chat_sessions: rows(n), has_more: hasMore } } })
  /** The first history call returns a full page; later calls use `second`. */
  function paged(second: () => ReturnType<typeof reply>) {
    let list = 0
    return vi.fn(async (url: string) => {
      if (url.includes('history_messages')) return throttled('5')
      list++
      return list === 1 ? page(100, true) : second()
    })
  }

  it('retries a throttled list page and finishes complete', async () => {
    let calls = 0
    vi.stubGlobal(
      'fetch',
      paged(() => (calls++ === 0 ? reply(502) : page(0, false)))
    )
    const parser = await deepseek()
    const { value, error } = await settle(parser.fetchAllConversations())
    expect(error).toBeUndefined()
    expect(value).toHaveLength(100)
    expect(parser.getConversationListMeta()).toMatchObject({ source: 'api', complete: true })
  })

  it('returns the partial list flagged rateLimited when a later page stays throttled', async () => {
    vi.stubGlobal(
      'fetch',
      paged(() => throttled('9'))
    )
    const parser = await deepseek()
    const { value } = await settle(parser.fetchAllConversations())
    expect(value).toHaveLength(100)
    expect(parser.getConversationListMeta()).toMatchObject({
      source: 'api',
      complete: false,
      rateLimited: true,
      retryAfterMs: 9000
    })
  })

  it('throws when the first page stays throttled', async () => {
    const fetchMock = vi.fn(async () => throttled('5'))
    vi.stubGlobal('fetch', fetchMock)
    const { error } = await settle((await deepseek()).fetchAllConversations())
    expect(readRateLimit(error)).toEqual({ rateLimited: true, retryAfterMs: 5000 })
    expect(fetchMock).toHaveBeenCalledTimes(4)
  })

  it('classifies Cloudflare 403 HTML as throttling and keeps JSON 403 as auth', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => cloudflare403())
    )
    const blocked = await settle((await deepseek()).fetchAllConversations())
    expect(blocked.error).toMatchObject({ name: 'ProviderRateLimitError' })

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => json403())
    )
    const parser = await deepseek()
    const { error } = await settle(parser.fetchAllConversations())
    expect(error).toBeUndefined()
    expect(parser.isAuthenticationRequired()).toBe(true)
  })

  it('does not retry detail reads and carries Retry-After; HTML 200 is throttling', async () => {
    const fetchMock = vi.fn(async () => reply(503, {}, { 'retry-after': '8' }))
    vi.stubGlobal('fetch', fetchMock)
    const { error } = await settle((await deepseek()).fetchConversationDetail('abc'))
    expect(readRateLimit(error)).toEqual({ rateLimited: true, retryAfterMs: 8000 })
    expect(fetchMock).toHaveBeenCalledTimes(1)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ...reply(200, {}, { 'content-type': 'text/html' }),
        json: async () => {
          throw new SyntaxError('Unexpected token <')
        }
      }))
    )
    const html = await settle((await deepseek()).fetchConversationDetail('abc'))
    expect(html.error).toMatchObject({ name: 'ProviderRateLimitError' })
  })

  it('runtime answers the rate-limited shape for list and detail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => throttled('5'))
    )
    await import('../../src/contents/deepseek-parser')
    const l = listeners[listeners.length - 1]
    const pending = send(l, { type: 'FETCH_ALL_CONVERSATIONS' })
    await vi.runAllTimersAsync()
    expect(await pending).toMatchObject({
      error: PROVIDER_RATE_LIMITED_ERROR,
      meta: { rateLimited: true, retryAfterMs: 5000 }
    })
    expect(await send(l, { type: 'FETCH_CONVERSATION_DETAIL', data: { id: 'abc' } })).toEqual({
      error: PROVIDER_RATE_LIMITED_ERROR,
      meta: { rateLimited: true, retryAfterMs: 5000 }
    })
  })
})

describe('Grok', () => {
  const grok = () => import('../../src/providers/grok-api')
  const listPage = (n: number, next?: string) =>
    reply(200, {
      conversations: rows(n).map(r => ({ conversationId: r.id, title: r.title })),
      nextPageToken: next
    })

  it('retries a throttled page of the same token and finishes complete', async () => {
    const { fetchGrokConversationListWithStatus } = await grok()
    const urls: string[] = []
    let calls = 0
    const fetchFn = vi.fn(async (url: string) => {
      urls.push(url)
      if (!url.includes('pageToken')) return listPage(2, 'next')
      return calls++ === 0
        ? reply(503)
        : reply(200, { conversations: [{ conversationId: 'last' }] })
    })
    const sleep = vi.fn(async (_ms: number) => {})
    const result = await fetchGrokConversationListWithStatus(fetchFn, undefined, sleep)
    expect(result.conversations).toHaveLength(3)
    expect(result.throttled).toBeUndefined()
    expect(sleep).toHaveBeenCalledWith(5000)
    expect(urls.filter(u => u.includes('pageToken=next'))).toHaveLength(2)
  })

  it('throws when nothing was fetched and returns partial + error otherwise', async () => {
    const { fetchGrokConversationListWithStatus, fetchGrokConversationList } = await grok()
    const sleep = vi.fn(async (_ms: number) => {})
    await expect(
      fetchGrokConversationListWithStatus(async () => throttled('6'), undefined, sleep)
    ).rejects.toMatchObject({ retryAfterMs: 6000 })
    expect(sleep.mock.calls.map(c => c[0])).toEqual([6000, 15000, 45000])

    const partial = await fetchGrokConversationListWithStatus(
      async (url: string) => (url.includes('pageToken') ? throttled('9') : listPage(2, 'next')),
      undefined,
      async () => {}
    )
    expect(partial.conversations).toHaveLength(2)
    expect(readRateLimit(partial.throttled)).toEqual({ rateLimited: true, retryAfterMs: 9000 })

    // The plain form cannot flag a partial list, so it fails instead (a
    // Retry-After above two minutes is not waited for in-parser).
    await expect(
      fetchGrokConversationList(async (url: string) =>
        url.includes('pageToken') ? reply(429, {}, { 'retry-after': '121' }) : listPage(2, 'next')
      )
    ).rejects.toMatchObject({ name: 'ProviderRateLimitError' })
  })

  it('stops when the guard closes during the wait', async () => {
    const { fetchGrokConversationListWithStatus } = await grok()
    let now = 0
    const guard = createRunGuard({ notAfter: 1000 }, () => now)
    const fetchFn = vi.fn(async () => throttled('1'))
    await expect(
      fetchGrokConversationListWithStatus(fetchFn, guard, async () => {
        now = 5000
      })
    ).rejects.toMatchObject({ name: 'WindowClosedError' })
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('classifies detail throttles (HTML 403, 503) and keeps JSON 403 non-throttle', async () => {
    const { fetchGrokConversationDetail } = await grok()
    await expect(
      fetchGrokConversationDetail('abc', async () => cloudflare403())
    ).rejects.toMatchObject({ name: 'ProviderRateLimitError' })
    await expect(
      fetchGrokConversationDetail('abc', async () => reply(503, {}, { 'retry-after': '3' }))
    ).rejects.toMatchObject({ retryAfterMs: 3000 })
    await expect(fetchGrokConversationDetail('abc', async () => json403())).resolves.toBeNull()
  })

  it('keeps JSON 401/403 list failures as authentication errors', async () => {
    const { fetchGrokConversationListWithStatus } = await grok()
    await expect(fetchGrokConversationListWithStatus(async () => json403())).rejects.toThrow(
      'Authentication required'
    )
  })

  it('runtime answers the rate-limited shape for list and detail', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => throttled('5'))
    )
    await import('../../src/contents/grok-parser')
    const l = listeners[listeners.length - 1]
    const pending = send(l, { type: 'FETCH_ALL_CONVERSATIONS' })
    await vi.runAllTimersAsync()
    expect(await pending).toMatchObject({
      error: PROVIDER_RATE_LIMITED_ERROR,
      meta: { rateLimited: true, retryAfterMs: 5000 }
    })
    expect(await send(l, { type: 'FETCH_CONVERSATION_DETAIL', data: { id: 'abc' } })).toEqual({
      error: PROVIDER_RATE_LIMITED_ERROR,
      meta: { rateLimited: true, retryAfterMs: 5000 }
    })
  })
})

describe('Gemini', () => {
  const batch = (rpcId: string, payload: unknown) => {
    const outer = [['wrb.fr', rpcId, JSON.stringify(payload), null, null, null, 'generic']]
    return `)]}'\n${JSON.stringify(outer).length}\n${JSON.stringify(outer)}\n`
  }
  const mode = (init: RequestInit) => {
    const request = JSON.parse(new URLSearchParams(String(init.body)).get('f.req') || '[]')
    return (JSON.parse(request[0][0][1]) as [number, unknown, number[]])[2]?.[0]
  }
  const text = (status: number, body: string, headerValues: Record<string, string> = {}) => ({
    ...reply(status, body, headerValues),
    text: async () => body
  })
  const row = (id: string) => [`c_${id}`, `Title ${id}`]

  beforeEach(() => {
    installChrome({ gemini_credentials: { at: 'test-auth-token', sid: '123456789' } })
    window.history.replaceState({}, '', '/app/not-the-requested-chat')
  })

  const gemini = async () => new (await import('../../src/contents/gemini-parser')).GeminiParser()

  it('retries a throttled list page and finishes complete', async () => {
    let calls = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        if (mode(init) !== 0) return text(200, batch('MaZiqc', [null, null, []]))
        calls++
        if (calls === 1)
          return text(200, batch('MaZiqc', [null, 'next', [row('1234567890abcdef')]]))
        if (calls === 2) return text(429, '', { 'retry-after': '2' })
        return text(200, batch('MaZiqc', [null, null, [row('fedcba0987654321')]]))
      })
    )
    const { value } = await settle((await gemini()).fetchAllConversationsWithStatus())
    expect(value).toMatchObject({ source: 'api', complete: true })
    expect(value?.conversations).toHaveLength(2)
    expect(value).not.toHaveProperty('rateLimited')
  })

  it('returns a partial list flagged rateLimited, and throws when no stream fetched anything', async () => {
    let calls0 = 0
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        if (mode(init) !== 0) return text(200, batch('MaZiqc', [null, null, []]))
        return calls0++ === 0
          ? text(200, batch('MaZiqc', [null, 'next', [row('1234567890abcdef')]]))
          : text(503, '', { 'retry-after': '9' })
      })
    )
    const { value } = await settle((await gemini()).fetchAllConversationsWithStatus())
    expect(value).toMatchObject({
      source: 'api',
      complete: false,
      rateLimited: true,
      retryAfterMs: 9000
    })
    expect(value?.conversations).toHaveLength(1)

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => text(429, '', { 'retry-after': '4' }))
    )
    const { error } = await settle((await gemini()).fetchAllConversationsWithStatus())
    expect(readRateLimit(error)).toEqual({ rateLimited: true, retryAfterMs: 4000 })
  })

  it('treats 503 detail as throttling but never reclassifies a Google HTML auth page', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => text(503, ''))
    )
    const throttledDetail = await settle((await gemini()).fetchConversationDetail('abc'))
    expect(throttledDetail.error).toMatchObject({ name: 'ProviderRateLimitError' })

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => text(403, '<html></html>', { 'content-type': 'text/html' }))
    )
    const parser = await gemini()
    const html = await settle(parser.fetchConversationDetail('abc'))
    expect(html.error).toBeUndefined()
    expect(html.value).toBeNull()
    expect(parser.isAuthenticationRequired()).toBe(true)
  })

  it('runtime answers the rate-limited shape for detail and list', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => text(429, '', { 'retry-after': '4' }))
    )
    await import('../../src/contents/gemini-parser')
    const l = listeners[listeners.length - 1]
    expect(await send(l, { type: 'FETCH_CONVERSATION_DETAIL', data: { id: 'abc' } })).toEqual({
      error: PROVIDER_RATE_LIMITED_ERROR,
      meta: { rateLimited: true, retryAfterMs: 4000 }
    })
    const pending = send(l, { type: 'FETCH_ALL_CONVERSATIONS' })
    await vi.runAllTimersAsync()
    expect(await pending).toMatchObject({
      error: PROVIDER_RATE_LIMITED_ERROR,
      meta: { rateLimited: true, retryAfterMs: 4000 }
    })
  })
})
