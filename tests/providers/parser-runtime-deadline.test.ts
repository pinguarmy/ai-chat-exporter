// @vitest-environment jsdom
/**
 * The serialized `{ deadline: { notAfter } }` carried by automatic scheduled
 * requests flows through the shared content-script runtime into the real
 * parsers. A window that closes mid-request must answer an explicit
 * `windowClosed` result: never partial data, a sidebar list, a cached failure
 * or a failure the scheduler could mistake for an attempted provider error.
 * Messages without a deadline (manual exports, Run now) are unchanged.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getAutomaticRunDeadline } from '../../src/core/scheduled-window'
import { globalWithChrome, withSessionMirror, type StorageData } from '../helpers/chrome-mock'

type Respond = (value?: unknown) => void
type Listener = (message: unknown, sender: unknown, respond: Respond) => unknown

const settings = { allowedDays: [1, 2, 3, 4, 5], dailyWindow: { start: '09:00', end: '17:00' } }
const at = (hours: number, minutes = 0, seconds = 0) =>
  new Date(2026, 9, 23, hours, minutes, seconds).getTime()
const CLOSE = at(17, 1)

const reply = (status: number, data: unknown = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => data,
  text: async () => (typeof data === 'string' ? data : JSON.stringify(data))
})
const rows = (count: number) =>
  Array.from({ length: count }, (_, i) => ({ id: `c${i}`, title: `Synthetic ${i}` }))

const storageData: StorageData = {}
let listeners: Listener[] = []

function installChrome() {
  listeners = []
  globalWithChrome.chrome = {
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
    runtime: {
      id: 'test',
      getURL: (path: string) => path,
      onMessage: { addListener: (next: Listener) => listeners.push(next) }
    }
  }
}

async function chatGptListener(): Promise<Listener> {
  vi.resetModules()
  installChrome()
  await import('../../src/contents/chatgpt-parser')
  return listeners[listeners.length - 1]
}

function send(listener: Listener, message: unknown, sender: unknown = { id: 'test' }) {
  return new Promise<{ data?: unknown; error?: string; meta?: Record<string, unknown> }>(resolve =>
    listener(message, sender, resolve as Respond)
  )
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(at(12))
  document.body.innerHTML = ''
  window.history.pushState({}, '', '/')
  for (const key of Object.keys(storageData)) delete storageData[key]
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function listFetch() {
  return vi.fn(async (url: string) => {
    if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
    if (url.includes('offset=0')) {
      vi.setSystemTime(CLOSE)
      return reply(200, { items: rows(100) })
    }
    return reply(200, { items: rows(1) })
  })
}

describe('FETCH_ALL_CONVERSATIONS with an automatic-run deadline', () => {
  it('answers windowClosed, not a partial/sidebar list, when page 2 would start after the close', async () => {
    const fetchMock = listFetch()
    vi.stubGlobal('fetch', fetchMock)
    const listener = await chatGptListener()
    vi.setSystemTime(at(17, 0, 59))
    const deadline = getAutomaticRunDeadline(settings, Date.now())!

    const response = await send(listener, { type: 'FETCH_ALL_CONVERSATIONS', data: { deadline } })

    expect(response.data).toBeUndefined()
    expect(response.meta).toMatchObject({ windowClosed: true, complete: false })
    expect(response.error).not.toMatch(/c0|Synthetic/)
    expect(fetchMock.mock.calls.map(call => call[0]).some(url => url.includes('offset=100'))).toBe(
      false
    )
  })

  it('the same crossing without a deadline (manual / Run now) is unchanged and complete', async () => {
    vi.stubGlobal('fetch', listFetch())
    const listener = await chatGptListener()
    vi.setSystemTime(at(17, 0, 59))

    const manual = await send(listener, { type: 'FETCH_ALL_CONVERSATIONS' })

    expect((manual.data as unknown[]).length).toBe(101)
    expect(manual.meta).toMatchObject({ source: 'api', complete: true })
    expect(manual.meta).not.toHaveProperty('windowClosed')
  })

  it('a deadline that has not passed is also transparent', async () => {
    vi.stubGlobal('fetch', listFetch())
    const listener = await chatGptListener()
    vi.setSystemTime(at(10))
    const response = await send(listener, {
      type: 'FETCH_ALL_CONVERSATIONS',
      data: { deadline: { notAfter: CLOSE + 3_600_000 } }
    })
    expect((response.data as unknown[]).length).toBe(101)
    expect(response.meta).toMatchObject({ complete: true })
  })

  it('rejects a malformed deadline instead of silently running unrestricted', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    const listener = await chatGptListener()
    for (const deadline of [{ notAfter: 'soon' }, 5, null, {}]) {
      const response = await send(listener, { type: 'FETCH_ALL_CONVERSATIONS', data: { deadline } })
      expect(response).toEqual({ error: 'Invalid provider request' })
    }
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('detail requests with an automatic-run deadline', () => {
  const detailFetch = () =>
    vi.fn(async (url: string) => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      vi.setSystemTime(CLOSE)
      return reply(401) // would trigger the token-refresh retry
    })

  it('FETCH_CONVERSATION_DETAIL pauses instead of retrying after a 401 crosses the close', async () => {
    const fetchMock = detailFetch()
    vi.stubGlobal('fetch', fetchMock)
    const listener = await chatGptListener()
    vi.setSystemTime(at(17, 0, 59))
    const deadline = getAutomaticRunDeadline(settings, Date.now())!

    const response = await send(listener, {
      type: 'FETCH_CONVERSATION_DETAIL',
      data: { id: 'conv-1', deadline }
    })

    expect(response.meta).toMatchObject({ windowClosed: true })
    expect(response.data).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('PARSE_CONVERSATION (page fallback) honors the deadline before its API read', async () => {
    const fetchMock = vi.fn(async () => reply(200, {}))
    vi.stubGlobal('fetch', fetchMock)
    window.history.pushState({}, '', '/c/00000000-0000-4000-8000-000000000001')
    const listener = await chatGptListener()
    vi.setSystemTime(CLOSE)

    const response = await send(listener, {
      type: 'PARSE_CONVERSATION',
      data: { deadline: { notAfter: CLOSE } }
    })

    expect(response.meta).toMatchObject({ windowClosed: true })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('FETCH_RECENT_CHATGPT_PAGE and DETAIL pause without any provider request', async () => {
    const fetchMock = vi.fn(async () => reply(200, {}))
    vi.stubGlobal('fetch', fetchMock)
    const listener = await chatGptListener()
    vi.setSystemTime(CLOSE)
    const deadline = { notAfter: CLOSE }

    const page = await send(listener, { type: 'FETCH_RECENT_CHATGPT_PAGE', data: { deadline } })
    const detail = await send(listener, {
      type: 'FETCH_RECENT_CHATGPT_DETAIL',
      data: { id: '00000000-0000-4000-8000-000000000002', deadline }
    })

    expect(page.meta).toMatchObject({ windowClosed: true })
    expect(detail.meta).toMatchObject({ windowClosed: true })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('Gemini handlers (own FETCH_ALL / detail overrides)', () => {
  async function geminiListener(): Promise<Listener> {
    vi.resetModules()
    installChrome()
    storageData.gemini_credentials = { at: 'synthetic-token', sid: '1234567890' }
    await import('../../src/contents/gemini-parser')
    return listeners[listeners.length - 1]
  }

  it('FETCH_ALL pauses when the retry back-off crosses the close', async () => {
    const fetchMock = vi.fn(async () => reply(500))
    vi.stubGlobal('fetch', fetchMock)
    const listener = await geminiListener()
    vi.setSystemTime(at(17, 0, 59))
    const deadline = getAutomaticRunDeadline(settings, Date.now())!

    const pending = send(listener, { type: 'FETCH_ALL_CONVERSATIONS', data: { deadline } })
    await vi.advanceTimersByTimeAsync(1_500)
    const response = await pending

    expect(response.meta).toMatchObject({ windowClosed: true, complete: false })
    expect(response.data).toBeUndefined()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })

  it('FETCH_CONVERSATION_DETAIL pauses without a request once closed', async () => {
    const fetchMock = vi.fn(async () => reply(200, ''))
    vi.stubGlobal('fetch', fetchMock)
    const listener = await geminiListener()
    vi.setSystemTime(CLOSE)
    const response = await send(listener, {
      type: 'FETCH_CONVERSATION_DETAIL',
      data: { id: 'abc123', deadline: { notAfter: CLOSE } }
    })
    expect(response.meta).toMatchObject({ windowClosed: true })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
