// @vitest-environment jsdom
/**
 * Foreground popup bulk export under provider throttling (issue #46): reads are
 * paced, a throttle waits and retries the same conversation with a visible
 * countdown, the run pauses (keeping untried items retryable) only after the
 * foreground limits, and Stop works during a wait. Mocked runtime, fake timers;
 * nothing here talks to a real provider.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, renderHook, screen } from '@testing-library/react'
import {
  PROVIDER_RATE_LIMITED_ERROR,
  ProviderRateLimitError
} from '../../../src/core/provider-rate-limit'
import type { ConversationListItem, ExtensionSettings } from '../../../src/core/types'

vi.mock('../../../src/platform/export-download', () => ({ exportConversationFile: vi.fn() }))
vi.mock('../../../src/core/conversation-integrity', () => ({
  analyzeConversationIntegrity: vi.fn(() => ({})),
  conversationIntegrityError: vi.fn(() => 'Integrity error'),
  isConversationExportable: vi.fn(() => true),
  isTranscriptVerified: vi.fn(() => true)
}))

import { exportConversationFile } from '../../../src/platform/export-download'
import { useBulkExport } from '../../../src/components/popup/hooks/useBulkExport'
import { createConversationFetcher } from '../../../src/components/popup/bulk-fetch'
import { BulkProgressBar } from '../../../src/components/popup/BulkProgressBar'
import { formatCountdown } from '../../../src/components/popup/popup-utils'
import { FOREGROUND_THROTTLE_LIMITS } from '../../../src/core/adaptive-throttle'

const exportMock = vi.mocked(exportConversationFile)
const T = (key: string, ...args: Array<string | number>) =>
  args.reduce<string>((text, arg, index) => text.replace(`{${index}}`, String(arg)), key)

const item = (id: string, platform: ConversationListItem['platform'] = 'claude') =>
  ({
    id,
    title: `Title ${id}`,
    url: `https://claude.ai/chat/${id}`,
    platform
  }) as ConversationListItem

const limited = (retryAfterMs?: number) => ({
  error: PROVIDER_RATE_LIMITED_ERROR,
  meta: { rateLimited: true, ...(retryAfterMs ? { retryAfterMs } : {}) }
})
const okDetail = (id: string) => ({
  data: {
    id,
    title: `Title ${id}`,
    platform: 'claude',
    messages: [{ id: 'm', role: 'user', content: 'x' }]
  }
})

type Reply = (id: string) => unknown
let calls: Array<{ id: string; at: number }>
let replies: Reply
let sendMessage: ReturnType<typeof vi.fn>
let runtimeSendMessage: ReturnType<typeof vi.fn>

function setup(items: ConversationListItem[]) {
  const run = {
    setLoading: vi.fn(),
    setStoppingExport: vi.fn(),
    activeExportControllerRef: { current: null as AbortController | null },
    activeBackgroundFetchIdsRef: { current: new Set<string>() },
    backgroundFetchSequenceRef: { current: 0 }
  }
  const status = {
    setError: vi.fn(),
    setSuccess: vi.fn(),
    setExportNotice: vi.fn(),
    setExportResult: vi.fn()
  }
  const hook = renderHook(() =>
    useBulkExport({
      T,
      format: 'pdf',
      settings: { skipAlreadyExported: false } as ExtensionSettings,
      selectedIds: items.map(i => i.id),
      conversationList: items,
      exportedConversationIds: [],
      setExportedConversationIds: vi.fn(),
      setManualJob: vi.fn(),
      run: run as never,
      status: status as never
    })
  )
  return { run, status, hook }
}

/** Start a run inside act without awaiting it, so timers can be driven afterwards. */
function begin(hook: { result: { current: { handleBulkExport: () => Promise<void> } } }) {
  let finished!: Promise<void>
  act(() => {
    finished = hook.result.current.handleBulkExport()
  })
  return finished
}

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms)
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T12:00:00Z'))
  vi.spyOn(Math, 'random').mockReturnValue(0)
  calls = []
  replies = id => okDetail(id)
  exportMock.mockReset()
  exportMock.mockResolvedValue(undefined as never)
  sendMessage = vi.fn(async (_tab: number, message: { data: { id: string } }) => {
    calls.push({ id: message.data.id, at: Date.now() })
    return replies(message.data.id)
  })
  runtimeSendMessage = vi.fn(async () => ({}))
  vi.stubGlobal('chrome', {
    tabs: { query: vi.fn(async () => [{ id: 7 }]), sendMessage },
    runtime: { sendMessage: runtimeSendMessage }
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('foreground bulk export pacing', () => {
  it('spaces provider reads by the throttle interval', async () => {
    const { hook } = setup([item('a'), item('b'), item('c')])
    const finished = begin(hook)
    await advance(20_000)
    await finished
    expect(calls.map(c => c.id)).toEqual(['a', 'b', 'c'])
    expect(calls[1].at - calls[0].at).toBeGreaterThanOrEqual(2000)
    expect(calls[2].at - calls[1].at).toBeGreaterThanOrEqual(2000)
    expect(hook.result.current.bulkProgress).toMatchObject({
      completed: 3,
      failed: 0,
      status: 'done'
    })
  })
})

describe('foreground bulk export throttling', () => {
  it('waits with a countdown, retries the same conversation, and does not count a failure', async () => {
    let bThrottles = 1
    replies = id => (id === 'b' && bThrottles-- > 0 ? limited() : okDetail(id))
    const { hook, status } = setup([item('a'), item('b'), item('c')])
    const finished = begin(hook)
    await advance(3000)
    const progress = hook.result.current.bulkProgress
    expect(progress.status).toBe('waiting')
    expect(progress.waitingPlatform).toBe('claude')
    expect(progress.resumeAt).toBeGreaterThanOrEqual(Date.now() + 25_000)
    expect(progress.failed).toBe(0)

    await advance(40_000)
    await finished
    expect(calls.map(c => c.id)).toEqual(['a', 'b', 'b', 'c'])
    expect(hook.result.current.bulkProgress).toMatchObject({
      completed: 3,
      failed: 0,
      status: 'done'
    })
    expect(hook.result.current.bulkFailedItems).toEqual([])
    expect(status.setError).toHaveBeenLastCalledWith(null)
  })

  it('honours Retry-After when it exceeds the escalating step', async () => {
    let throttled = false
    replies = id => {
      if (id === 'a' && !throttled) {
        throttled = true
        return limited(120_000)
      }
      return okDetail(id)
    }
    const { hook } = setup([item('a')])
    const finished = begin(hook)
    await advance(100)
    const throttledAt = calls[0].at
    expect(hook.result.current.bulkProgress.resumeAt).toBeGreaterThanOrEqual(throttledAt + 120_000)
    await advance(119_000)
    expect(calls).toHaveLength(1)
    await advance(5000)
    await finished
    expect(calls).toHaveLength(2)
    expect(calls[1].at - throttledAt).toBeGreaterThanOrEqual(120_000)
  })

  it('never starts the prefetch (or any read) during a back-off', async () => {
    // a's export is slow so b is prefetched meanwhile; b is throttled.
    let bThrottles = 1
    replies = id => (id === 'b' && bThrottles-- > 0 ? limited() : okDetail(id))
    exportMock.mockImplementation(
      () => new Promise(resolve => setTimeout(() => resolve(undefined as never), 6000)) as never
    )
    const { hook } = setup([item('a'), item('b'), item('c')])
    const finished = begin(hook)
    await advance(8000)
    const resumeAt = hook.result.current.bulkProgress.resumeAt as number
    expect(hook.result.current.bulkProgress.status).toBe('waiting')
    expect(calls.map(c => c.id)).toEqual(['a', 'b'])
    await advance(resumeAt - Date.now() - 1000)
    expect(calls.map(c => c.id)).toEqual(['a', 'b'])
    await advance(40_000)
    await finished
    expect(calls.map(c => c.id)).toEqual(['a', 'b', 'b', 'c'])
    expect(calls[2].at).toBeGreaterThanOrEqual(resumeAt)
    expect(calls[3].at).toBeGreaterThanOrEqual(calls[2].at)
  })

  it('pauses after the foreground limits, keeping finished files and untried items retryable', async () => {
    replies = id => (id === 'a' ? okDetail(id) : limited())
    const { hook, status } = setup([item('a'), item('b'), item('c'), item('d')])
    const finished = begin(hook)
    await advance(3 * 60 * 60_000)
    await finished
    // 1 + (max consecutive throttles + 1) reads of b, none of c or d.
    expect(calls.filter(c => c.id === 'b')).toHaveLength(
      FOREGROUND_THROTTLE_LIMITS.maxConsecutiveThrottles + 1
    )
    expect(calls.some(c => c.id === 'c' || c.id === 'd')).toBe(false)
    expect(hook.result.current.bulkProgress.status).toBe('error')
    expect(hook.result.current.bulkProgress.completed).toBe(1)
    expect(hook.result.current.bulkFailedItems).toEqual([
      { id: 'b', category: 'rate_limited' },
      { id: 'c', category: 'rate_limited' },
      { id: 'd', category: 'rate_limited' }
    ])
    const message = status.setError.mock.calls.at(-1)?.[0] as string
    expect(message).toMatch(
      /^Claude is still limiting requests\. Export paused; use Retry failed after .+\.$/
    )
  })

  it('a throttle does not feed the consecutive-failure breaker, real failures still do', async () => {
    const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map(id => item(id))
    replies = () => ({ error: 'verification failed: incomplete' })
    const { hook } = setup(items)
    const finished = begin(hook)
    await advance(60_000)
    await finished
    expect(calls).toHaveLength(5)
    expect(hook.result.current.bulkFailedItems).toHaveLength(7)
    expect(hook.result.current.bulkProgress.status).toBe('error')
  })

  it('Stop during a wait cancels promptly without further reads', async () => {
    replies = () => limited()
    const { hook, run, status } = setup([item('a'), item('b')])
    const finished = begin(hook)
    await advance(3000)
    expect(hook.result.current.bulkProgress.status).toBe('waiting')
    act(() => run.activeExportControllerRef.current?.abort())
    await advance(0)
    await finished
    expect(calls).toHaveLength(1)
    expect(hook.result.current.bulkProgress.status).toBe('cancelled')
    expect(status.setExportNotice).toHaveBeenLastCalledWith(
      'Export stopped. Completed files were kept.'
    )
    expect(vi.getTimerCount()).toBe(0)
  })
})

describe('createConversationFetcher rate limiting', () => {
  const refs = () => ({
    activeBackgroundFetchIdsRef: { current: new Set<string>() },
    backgroundFetchSequenceRef: { current: 0 }
  })

  it('throws ProviderRateLimitError with Retry-After and never opens the background-tab fallback', async () => {
    sendMessage.mockResolvedValue(limited(7000))
    const fetchConversation = createConversationFetcher({
      tabId: 7,
      signal: new AbortController().signal,
      ...refs()
    })
    const error = await fetchConversation(item('x', 'chatgpt')).catch(e => e)
    expect(error).toBeInstanceOf(ProviderRateLimitError)
    expect(error.retryAfterMs).toBe(7000)
    expect(runtimeSendMessage).not.toHaveBeenCalled()
  })

  it("also treats today's plain sentinel string and a thrown runtime error as throttled", async () => {
    const fetchConversation = createConversationFetcher({
      tabId: 7,
      signal: new AbortController().signal,
      ...refs()
    })
    sendMessage.mockResolvedValueOnce({ error: PROVIDER_RATE_LIMITED_ERROR })
    await expect(fetchConversation(item('x', 'gemini'))).rejects.toBeInstanceOf(
      ProviderRateLimitError
    )
    sendMessage.mockRejectedValueOnce(new Error('429 Too Many Requests'))
    await expect(fetchConversation(item('y', 'gemini'))).rejects.toBeInstanceOf(
      ProviderRateLimitError
    )
    expect(runtimeSendMessage).not.toHaveBeenCalled()
  })

  it('still uses the background-tab fallback for an ordinary non-throttle miss', async () => {
    sendMessage.mockResolvedValue({ error: 'nothing here' })
    const fetchConversation = createConversationFetcher({
      tabId: 7,
      signal: new AbortController().signal,
      ...refs()
    })
    await fetchConversation(item('x', 'gemini')).catch(() => undefined)
    expect(runtimeSendMessage).toHaveBeenCalledTimes(1)
  })
})

describe('BulkProgressBar waiting state', () => {
  it('shows a ticking countdown but announces politely only once', async () => {
    const resumeAt = Date.now() + 83_000
    render(
      <BulkProgressBar
        bulkProgress={{
          total: 3,
          completed: 1,
          failed: 0,
          current: 'Title b',
          status: 'waiting',
          resumeAt,
          waitingPlatform: 'claude'
        }}
        stoppingExport={false}
        T={T as never}
        stopActiveExport={() => undefined}
      />
    )
    expect(
      screen.getByText('Claude is limiting requests. Resuming automatically in 1:23')
    ).toBeTruthy()
    const live = screen.getByRole('status')
    expect(live.getAttribute('aria-live')).toBe('polite')
    expect(live.textContent).toBe(
      'Claude is limiting requests. The export will resume automatically.'
    )
    const announcement = live.textContent
    await advance(5000)
    expect(
      screen.getByText('Claude is limiting requests. Resuming automatically in 1:18')
    ).toBeTruthy()
    expect(screen.getByRole('status').textContent).toBe(announcement)
    expect(
      screen
        .getByText('Claude is limiting requests. Resuming automatically in 1:18')
        .getAttribute('aria-hidden')
    ).toBe('true')
  })

  it('formats countdowns as m:ss, rounding up', () => {
    expect(formatCountdown(83_000)).toBe('1:23')
    expect(formatCountdown(500)).toBe('0:01')
    expect(formatCountdown(-5)).toBe('0:00')
  })
})
