// @vitest-environment jsdom
/**
 * The automatic-run timing policy must be enforced at every provider HTTP
 * request, not only when a run starts. These tests drive the REAL parsers'
 * pagination and retry loops (mocked `fetch`, fake clock) across the closing
 * minute of a 09:00-17:00 window, whose last allowed instant is 17:00:59.999.
 * Nothing here talks to a provider: it proves the request gate, not that any
 * live integration currently works.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAutomaticRunDeadline } from '../../src/core/scheduled-window'
import { WindowClosedError, createRunGuard, type RunGuard } from '../../src/core/run-deadline'
import { globalWithChrome, withSessionMirror, type StorageData } from '../helpers/chrome-mock'

const window0900to1700 = {
  allowedDays: [1, 2, 3, 4, 5],
  dailyWindow: { start: '09:00', end: '17:00' }
}
// Friday 2026-10-23 in the device time zone (the same wall clock in any TZ).
const at = (hours: number, minutes = 0, seconds = 0, ms = 0) =>
  new Date(2026, 9, 23, hours, minutes, seconds, ms).getTime()
const CLOSE = at(17, 1)

function startRun(now: number): { guard: RunGuard; notAfter: number } {
  vi.setSystemTime(now)
  const deadline = getAutomaticRunDeadline(window0900to1700, now)
  expect(deadline).toEqual({ notAfter: CLOSE })
  return { guard: createRunGuard(deadline), notAfter: deadline!.notAfter }
}

interface FakeResponse {
  status: number
  ok: boolean
  json: () => Promise<unknown>
  text: () => Promise<string>
}
const reply = (status: number, data: unknown = {}): FakeResponse => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => data,
  text: async () => (typeof data === 'string' ? data : JSON.stringify(data))
})

const storageData: StorageData = {}
const chromeStub = {
  storage: withSessionMirror({
    get: vi.fn(async (keys: string | string[]) =>
      Object.fromEntries(
        (Array.isArray(keys) ? keys : [keys])
          .filter(key => storageData[key] !== undefined)
          .map(key => [key, storageData[key]])
      )
    ),
    set: vi.fn(async (items: StorageData) => {
      Object.assign(storageData, items)
    }),
    remove: vi.fn(async () => {})
  }),
  runtime: { onMessage: { addListener: vi.fn() }, getURL: (path: string) => path }
}

beforeAll(() => {
  globalWithChrome.chrome = chromeStub
})

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(at(12))
  document.body.innerHTML = ''
  for (const key of Object.keys(storageData)) delete storageData[key]
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('ChatGPT pagination and retries', () => {
  const page = (count: number, prefix = 'c') =>
    Array.from({ length: count }, (_, i) => ({ id: `${prefix}${i}`, title: `Synthetic ${i}` }))

  async function loadParser() {
    const { ChatGPTParser } = await import('../../src/contents/chatgpt-parser')
    return new ChatGPTParser('https://chatgpt.com')
  }

  /** Page 1 starts at 17:00:59 (inside the window); it takes until `finishAt`. */
  function paginatedFetch(finishAt: number) {
    return vi.fn(async (url: string) => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      if (url.includes('offset=0')) {
        vi.setSystemTime(finishAt)
        return reply(200, { items: page(100) })
      }
      return reply(200, { items: page(1, 'late') })
    })
  }

  it('control: without a deadline the same crossing still reports a complete two-page list', async () => {
    const fetchMock = paginatedFetch(CLOSE)
    vi.stubGlobal('fetch', fetchMock)
    vi.setSystemTime(at(17, 0, 59))
    const parser = await loadParser()
    const list = await parser.fetchAllConversations()
    expect(list).toHaveLength(101)
    expect(parser.getConversationListMeta()).toMatchObject({ complete: true, pagesFetched: 2 })
  })

  it('does not request page 2 when the window closes after page 1 started at 17:00:59', async () => {
    const fetchMock = paginatedFetch(CLOSE)
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const parser = await loadParser()

    const list = await parser.fetchAllConversations({ guard })

    const urls = fetchMock.mock.calls.map(call => call[0])
    expect(urls).toHaveLength(2) // session token + offset=0 only
    expect(urls.some(url => url.includes('offset=100'))).toBe(false)
    expect(guard.closed).toBe(true)
    // Incomplete, with an explicit paused reason; never the 100 fetched rows as "the list".
    expect(parser.getConversationListMeta()).toEqual({
      source: 'sidebar',
      complete: false,
      windowClosed: true
    })
    expect(list).toEqual([])
  })

  it('still fetches page 2 up to the last allowed millisecond', async () => {
    const fetchMock = paginatedFetch(CLOSE - 1)
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const parser = await loadParser()
    const list = await parser.fetchAllConversations({ guard })
    expect(list).toHaveLength(101)
    expect(guard.closed).toBe(false)
    expect(parser.getConversationListMeta()).toMatchObject({ complete: true, pagesFetched: 2 })
  })

  it('does not start the session-token request after the window closed', async () => {
    const fetchMock = vi.fn(async () => reply(200, {}))
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(16, 59, 59))
    vi.setSystemTime(CLOSE)
    const parser = await loadParser()
    await expect(parser.fetchAllConversations({ guard })).rejects.toBeInstanceOf(WindowClosedError)
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not refresh the token and retry the page when a 401 arrives after the close', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      vi.setSystemTime(CLOSE)
      return reply(401)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const parser = await loadParser()
    await parser.fetchAllConversations({ guard })
    expect(fetchMock).toHaveBeenCalledTimes(2) // no second session request, no retried page
    expect(guard.closed).toBe(true)
    expect(parser.getConversationListMeta()).toMatchObject({ complete: false, windowClosed: true })
    // A paused list is not an authentication failure.
    expect(parser.isAuthenticationRequired()).toBe(false)
  })

  it('does not retry detail after a 401 that crosses the close; paused is not a failure', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      vi.setSystemTime(CLOSE)
      return reply(401)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const parser = await loadParser()
    await expect(
      parser.fetchConversationDetail('conv-1', undefined, { guard })
    ).rejects.toBeInstanceOf(WindowClosedError)
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(guard.closed).toBe(true)
  })

  it('manual detail reads carry no guard and are never paused', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      vi.setSystemTime(CLOSE + 3_600_000)
      return reply(404)
    })
    vi.stubGlobal('fetch', fetchMock)
    const parser = await loadParser()
    await expect(parser.fetchConversationDetail('conv-1')).resolves.toBeNull()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('gates the recent-ChatGPT page and detail requests too', async () => {
    const fetchMock = vi.fn(async () => reply(200, { accessToken: 'synthetic' }))
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(16, 59))
    vi.setSystemTime(CLOSE)
    const parser = await loadParser()
    await expect(parser.fetchRecentChatGptPage({ guard })).rejects.toBeInstanceOf(WindowClosedError)
    await expect(
      parser.fetchRecentChatGptDetail('00000000-0000-4000-8000-000000000000', { guard })
    ).rejects.toBeInstanceOf(WindowClosedError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Claude pagination and detail fallbacks', () => {
  const ORG = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const row = (i: number) => ({
    uuid: `bbbbbbbb-bbbb-4bbb-8bbb-${String(i).padStart(12, '0')}`,
    name: `S${i}`
  })

  async function loadParser() {
    const { ClaudeParser } = await import('../../src/contents/claude-parser')
    return new ClaudeParser()
  }

  it('does not request page 2 after the window closes during page 1', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/auth/session')) return reply(200, { orgID: ORG })
      if (url.includes('offset=0')) {
        vi.setSystemTime(CLOSE)
        return reply(
          200,
          Array.from({ length: 100 }, (_, i) => row(i))
        )
      }
      return reply(200, [row(500)])
    })
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const parser = await loadParser()

    const list = await parser.fetchAllConversations({ guard })

    expect(fetchMock.mock.calls.map(call => call[0]).some(url => url.includes('offset=100'))).toBe(
      false
    )
    expect(guard.closed).toBe(true)
    expect(parser.getConversationListMeta()).toMatchObject({ complete: false, windowClosed: true })
    expect(list.length).toBeLessThanOrEqual(100)
  })

  it('does not probe other memberships after a 404 that crosses the close', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/api/auth/session')) return reply(200, { orgID: ORG })
      vi.setSystemTime(CLOSE)
      return reply(404)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const parser = await loadParser()
    await expect(
      parser.fetchConversationDetail('cccccccc-cccc-4ccc-8ccc-cccccccccccc', undefined, { guard })
    ).resolves.toBeNull()
    const urls = fetchMock.mock.calls.map(call => call[0])
    expect(urls.some(url => url.includes('/api/bootstrap'))).toBe(false)
    expect(urls).toHaveLength(2)
    expect(guard.closed).toBe(true)
  })
})

describe('DeepSeek pagination and endpoint fallback', () => {
  const sessions = (count: number) =>
    Array.from({ length: count }, (_, i) => ({ id: `id_${i}`, title: `Synthetic ${i}` }))
  const history = (items: unknown[], hasMore: boolean) =>
    reply(200, { code: 0, data: { biz_data: { chat_sessions: items, has_more: hasMore } } })

  async function loadParser() {
    const { DeepSeekParser } = await import('../../src/contents/deepseek-parser')
    return new DeepSeekParser()
  }

  it('does not request page 2 after the window closes during page 1', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (!url.includes('lte_cursor.id')) {
        vi.setSystemTime(CLOSE)
        return history(sessions(100), true)
      }
      return history(sessions(1), false)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const parser = await loadParser()
    const list = await parser.fetchAllConversations({ guard })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(guard.closed).toBe(true)
    expect(parser.getConversationListMeta()).toEqual({
      source: 'sidebar',
      complete: false,
      windowClosed: true
    })
    expect(list).toEqual([])
  })

  it('does not try the fallback history endpoint once the window has closed', async () => {
    const fetchMock = vi.fn(async () => {
      vi.setSystemTime(CLOSE)
      return reply(404)
    })
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const parser = await loadParser()
    await parser.fetchAllConversations({ guard })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(parser.getConversationListMeta()).toMatchObject({ complete: false, windowClosed: true })
  })

  it('does not start a detail read after the close', async () => {
    const fetchMock = vi.fn(async () => reply(200, {}))
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(16, 59, 59))
    vi.setSystemTime(CLOSE)
    const parser = await loadParser()
    await expect(
      parser.fetchConversationDetail('id_1', undefined, { guard })
    ).rejects.toBeInstanceOf(WindowClosedError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Grok pagination and the three-request detail read', () => {
  const listPage = (ids: string[], next?: string) =>
    reply(200, {
      conversations: ids.map(id => ({ conversationId: id, title: id })),
      nextPageToken: next
    })

  it('does not request page 2 after the window closes during page 1', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (!url.includes('pageToken')) {
        vi.setSystemTime(CLOSE)
        return listPage(['a', 'b'], 'next')
      }
      return listPage(['c'])
    })
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const { GrokParser } = await import('../../src/contents/grok-parser')
    const parser = new GrokParser()
    await expect(parser.fetchAllConversations({ guard })).rejects.toBeInstanceOf(WindowClosedError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(parser.getConversationListMeta()).toMatchObject({ complete: false, windowClosed: true })
  })

  it('stops the sequential detail requests when the window closes between them', async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url.includes('/conversations_v2/')) {
        vi.setSystemTime(CLOSE)
        return reply(200, { conversation: { conversationId: 'g1', title: 'Synthetic' } })
      }
      return reply(200, { responseNodes: [{ responseId: 'r1' }] })
    })
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const { GrokParser } = await import('../../src/contents/grok-parser')
    await expect(
      new GrokParser().fetchConversationDetail('g1', undefined, { guard })
    ).rejects.toBeInstanceOf(WindowClosedError)
    expect(fetchMock).toHaveBeenCalledTimes(1) // no response-node or load-responses request
  })
})

describe('Gemini list retries and detail', () => {
  async function loadParser() {
    storageData.gemini_credentials = { at: 'synthetic-token', sid: '1234567890' }
    const { GeminiParser } = await import('../../src/contents/gemini-parser')
    return new GeminiParser()
  }

  it('does not retry a failed list page after the window closes during the retry wait', async () => {
    const fetchMock = vi.fn(async () => reply(500))
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(17, 0, 59))
    const parser = await loadParser()

    const pending = parser.fetchAllConversationsWithStatus({ guard })
    // The 1 s retry back-off carries the clock past 17:01:00.
    await vi.advanceTimersByTimeAsync(1_500)
    const result = await pending

    expect(fetchMock).toHaveBeenCalledTimes(2) // one first attempt per list stream, no retries
    expect(result).toMatchObject({ source: 'sidebar', complete: false, windowClosed: true })
    expect(guard.closed).toBe(true)
  })

  it('without a guard the same failing list keeps retrying (manual behaviour unchanged)', async () => {
    const fetchMock = vi.fn(async () => reply(500))
    vi.stubGlobal('fetch', fetchMock)
    vi.setSystemTime(at(17, 0, 59))
    const parser = await loadParser()
    const pending = parser.fetchAllConversationsWithStatus()
    await vi.advanceTimersByTimeAsync(5_000)
    const result = await pending
    expect(fetchMock.mock.calls.length).toBeGreaterThan(2)
    expect(result.windowClosed).toBeUndefined()
  })

  it('does not start a detail request after the window closed', async () => {
    const fetchMock = vi.fn(async () => reply(200, ''))
    vi.stubGlobal('fetch', fetchMock)
    const { guard } = startRun(at(16, 59, 59))
    vi.setSystemTime(CLOSE)
    const parser = await loadParser()
    await expect(
      parser.fetchConversationDetail('abc123', undefined, { guard })
    ).rejects.toBeInstanceOf(WindowClosedError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
