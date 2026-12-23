// @vitest-environment jsdom
/** The AI Mode history request and reading its threads; synthetic answers, mocked frame. */
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchHistory,
  historyListItem,
  parseHistory,
  threadPageUrl
} from '../../../src/providers/google-ai-mode/history'
import { ProviderRateLimitError } from '../../../src/core/provider-rate-limit'

const page = readFileSync('tests/fixtures/providers/google-ai-mode/conversation.html', 'utf8')
const FIRST = 'thread-synthetic-1'
const SECOND = 'thread-synthetic-2'
const token = (id: string) => `state-token-of-${id}`

function entry(id: string, title: string, question = 'How do I start?') {
  const row: unknown[] = Array(25).fill(null)
  row[0] = [token(id), id]
  row[1] = title
  row[5] = [1_760_000_000, 5]
  row[6] = [1_760_000_900, 5]
  row[20] = question
  return row
}
const body = (...entries: unknown[]) => `)]}'\n${JSON.stringify([entries, null, 1])}`

describe('history request', () => {
  it('reads threads with their dates', () => {
    expect(parseHistory(body(entry(FIRST, ' Synthetic\nguide ')))).toEqual([
      {
        id: FIRST,
        stateToken: token(FIRST),
        title: 'Synthetic guide',
        firstQuestion: 'How do I start?',
        createdAt: 1_760_000_000_000,
        updatedAt: 1_760_000_900_000
      }
    ])
  })

  it('skips repeated and unusable entries, and accepts an empty history', () => {
    const noToken = entry('thread-synthetic-3', 'No token')
    noToken[0] = [null, 'thread-synthetic-3']
    const threads = parseHistory(body(entry(FIRST, 'A'), entry(FIRST, 'Again'), noToken, 'x'))
    expect(threads.map(thread => thread.title)).toEqual(['A'])
    expect(parseHistory(")]}'\n[null,null,1]")).toEqual([])
  })

  it.each(['<html>', '{}', body(['x'])])('rejects an unknown answer', answer => {
    expect(() => parseHistory(answer)).toThrow(/AI Mode history/)
  })

  it('keeps the state token out of the list item', () => {
    const [thread] = parseHistory(body(entry(FIRST, 'A')))
    const url = 'https://www.google.com/search?udm=50&authuser=1&q=secret'
    expect(JSON.stringify(historyListItem(thread, url))).not.toContain('token')
    const opened = new URL(threadPageUrl(thread, url))
    expect(Object.fromEntries(opened.searchParams)).toEqual({
      udm: '50',
      authuser: '1',
      mstk: token(FIRST),
      mtid: FIRST,
      csuir: '1'
    })
  })

  it('asks the same site and account, and reports throttling', async () => {
    const request = vi.fn(async (_url: string, _init?: RequestInit) => new Response(body()))
    vi.stubGlobal('fetch', request)
    await fetchHistory('https://www.google.de/search?udm=50&authuser=2')
    const url = new URL(request.mock.calls[0][0])
    expect(url.origin + url.pathname).toBe(
      'https://www.google.de/httpservice/web/AimThreadsService/ListThreads'
    )
    expect(url.searchParams.get('authuser')).toBe('2')
    request.mockResolvedValue(new Response('', { status: 429 }))
    await expect(fetchHistory('https://www.google.de/search?udm=50')).rejects.toBeInstanceOf(
      ProviderRateLimitError
    )
    vi.unstubAllGlobals()
  })
})

describe('parser with the account history', () => {
  type Listener = (message: unknown, sender: unknown, respond: (value: unknown) => void) => unknown
  type Reply = {
    data?: { id: string; title: string; url: string; verification?: { transcript: object } }
    error?: string
    meta?: Record<string, unknown>
  }
  let listener: Listener
  let request: ReturnType<typeof vi.fn>
  let frame: ReturnType<typeof vi.fn>
  const send = (message: unknown) =>
    new Promise<Reply>(resolve => listener(message, {}, value => resolve(value as Reply)))
  const detail = (id: string) => send({ type: 'FETCH_CONVERSATION_DETAIL', data: { id } })
  const settle = async <T>(pending: Promise<T>) => {
    await vi.advanceTimersByTimeAsync(40_000)
    return pending
  }
  /** What the frame would hold: the fixture page showing thread `id`. */
  const framed = (id: string) => {
    const root = document.implementation.createHTMLDocument()
    root.body.innerHTML = page.replaceAll(FIRST, 'swap').replaceAll(SECOND, FIRST)
    root.body.innerHTML = root.body.innerHTML.replaceAll('swap', id)
    return root
  }

  beforeEach(async () => {
    vi.useFakeTimers()
    document.body.innerHTML = page
    delete (globalThis as { __aceGoogleAiMode?: true }).__aceGoogleAiMode
    request = vi.fn(async () => new Response(body(entry(FIRST, 'A'), entry(SECOND, 'Second'))))
    vi.stubGlobal('fetch', request)
    vi.stubGlobal('chrome', {
      runtime: { onMessage: { addListener: (value: Listener) => (listener = value) } }
    })
    frame = vi.fn(async (thread, read) => read(framed(thread.id), location.href))
    vi.resetModules()
    vi.doMock('../../../src/providers/google-ai-mode/thread-frame', async original => ({
      ...(await original<object>()),
      readThreadInFrame: frame
    }))
    await import('../../../src/contents/google-ai-mode-parser')
  })
  afterEach(() => {
    vi.doUnmock('../../../src/providers/google-ai-mode/thread-frame')
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('lists the account history without scrolling, and never as complete', async () => {
    const response = await send({ type: 'FETCH_ALL_CONVERSATIONS' })
    expect(response.data).toEqual([
      expect.objectContaining({ id: FIRST, createdAt: 1_760_000_000_000 }),
      expect.objectContaining({ id: SECOND, title: 'Second' })
    ])
    expect(response.meta).toMatchObject({ source: 'api', complete: false })
    expect(JSON.stringify(response)).not.toContain('state-token')
  })

  it('reads a thread from the frame and leaves the page alone', async () => {
    const click = vi.spyOn(HTMLElement.prototype, 'click')
    const response = await settle(detail(SECOND))
    expect(response.data).toMatchObject({ id: SECOND, title: 'Second', url: '' })
    expect(JSON.stringify(response)).not.toContain('state-token')
    expect(click).not.toHaveBeenCalled()
    click.mockRestore()
  })

  it('says so when the opening question is not on the page', async () => {
    request.mockResolvedValue(new Response(body(entry(FIRST, 'A', 'An earlier question'))))
    const response = await settle(detail(FIRST))
    expect(response.data?.verification?.transcript).toMatchObject({
      verified: false,
      reasons: ['rendered_page_only', 'opening_question_not_found']
    })
  })

  it('opens the thread in the page when the frame fails, and stops trying frames', async () => {
    frame.mockRejectedValue(new Error('refused'))
    expect((await settle(detail(FIRST))).data?.id).toBe(FIRST)
    expect((await settle(detail(FIRST))).data?.id).toBe(FIRST)
    expect(frame).toHaveBeenCalledTimes(1)
  })

  it('does not go on after a human check or a newer read', async () => {
    const click = vi.spyOn(HTMLElement.prototype, 'click')
    frame.mockRejectedValue(new ProviderRateLimitError(60_000))
    expect((await settle(detail(SECOND))).meta).toMatchObject({ rateLimited: true })
    const { ThreadReadReplacedError } =
      await import('../../../src/providers/google-ai-mode/thread-frame')
    frame.mockRejectedValue(new ThreadReadReplacedError('replaced'))
    expect((await settle(detail(SECOND))).error).toBe('replaced')
    expect(click).not.toHaveBeenCalled()
    click.mockRestore()
  })
})
