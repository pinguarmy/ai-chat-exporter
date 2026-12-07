/**
 * Scheduled runs pace provider reads adaptively, ride out short throttles
 * inside the run and cool a provider down (persisted, per platform) when it
 * needs longer. The sendMessage double stands in for the content script; no
 * provider is contacted and nothing here is a live test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type ExportablePlatform } from '../../src/core/types'
import { getDefaultScheduledExportSettings } from '../../src/core/scheduled-export'
import { PROVIDER_RATE_LIMITED_ERROR } from '../../src/core/provider-rate-limit'
import { scheduledRateLimitKey } from '../../src/core/scheduled-rate-limit'
import {
  must,
  type ConfiguredStorageState,
  type DownloadFn,
  type RuntimeMessageListener,
  type SchedulerChromeApi
} from '../helpers/chrome-mock'

interface ContentMessage {
  type: string
  data?: { id?: string; deadline?: { notAfter: number } }
}
type DownloadChange = { id: number; state: { current: string } }
type Reply = unknown

const MINUTE = 60_000
const local = (hours: number, minutes = 0, seconds = 0) =>
  new Date(2026, 9, 23, hours, minutes, seconds).getTime() // Friday

let stored: ConfiguredStorageState
let listener: RuntimeMessageListener
let changes: Array<(delta: DownloadChange) => void>
let alarmListener: (alarm: { name: string }) => Promise<void>
let items: Array<{ id: string; platform: string; title: string; url: string }>
let tabCreate: ReturnType<typeof vi.fn<(options: { url: string }) => Promise<{ id: number }>>>
let sendMessage: ReturnType<
  typeof vi.fn<(tabId: number, message: ContentMessage) => Promise<unknown>>
>
let api: SchedulerChromeApi
/** Per conversation id: scripted replies, consumed in order (the last one repeats). */
let detailScript: Record<string, Reply[]>
let listReply: (() => Reply) | undefined
let detailTimes: Array<{ id: string; at: number }>

const schedule = () => must(stored.settings.scheduledExport, 'scheduledExport settings')
const status = () => must(stored.scheduledExportStatus, 'scheduledExportStatus')
const lastRun = (platform: ExportablePlatform) => stored[`scheduledExport-lastRun-${platform}`]
const cooldown = (platform: ExportablePlatform = 'chatgpt') =>
  stored[scheduledRateLimitKey(platform)] as { until: number; streak: number } | undefined
const detailReads = () =>
  sendMessage.mock.calls
    .map(([, message]) => message)
    .filter(message => message.type === 'FETCH_CONVERSATION_DETAIL')
    .map(message => message.data?.id)

const throttled = (retryAfterMs?: number): Reply => ({
  error: PROVIDER_RATE_LIMITED_ERROR,
  meta: { rateLimited: true, ...(retryAfterMs ? { retryAfterMs } : {}) }
})

function conversation(id: string) {
  return {
    id,
    platform: 'chatgpt',
    title: 'Synthetic',
    url: `https://chatgpt.com/c/${id}`,
    source: 'api',
    sourceCompleteness: 'verified',
    messages: [
      { id: 'u', role: 'user', content: 'Question' },
      { id: 'r', role: 'assistant', content: 'Answer' }
    ]
  }
}

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  // No jitter: every wait is exactly the computed one.
  vi.spyOn(Math, 'random').mockReturnValue(0)
  vi.setSystemTime(local(10))
  changes = []
  detailScript = {}
  listReply = undefined
  detailTimes = []
  const settings = getDefaultScheduledExportSettings()
  settings.enabled = true
  for (const platform of Object.keys(settings.platforms) as ExportablePlatform[]) {
    settings.platforms[platform].enabled = platform === 'chatgpt'
  }
  settings.platforms.chatgpt.frequency = 'hourly'
  settings.allowedDays = null
  settings.dailyWindow = null
  items = ['a', 'b', 'c'].map(id => ({
    id,
    platform: 'chatgpt',
    title: 'Synthetic',
    url: `https://chatgpt.com/c/${id}`
  }))
  stored = {
    settings: { ...DEFAULT_SETTINGS, scheduledExport: settings },
    conversationSnapshotSweepDoneV2: true
  } as ConfiguredStorageState
  const event = { addListener: vi.fn(), removeListener: vi.fn() }
  sendMessage = vi.fn(async (_tabId: number, message: ContentMessage) => {
    if (message.type === 'DETECT_PLATFORM') return { data: { platform: 'chatgpt' } }
    if (message.type === 'FETCH_ALL_CONVERSATIONS') {
      return listReply ? listReply() : { data: items, meta: { source: 'api', complete: true } }
    }
    const id = message.data?.id ?? 'a'
    detailTimes.push({ id, at: Date.now() })
    const script = detailScript[id]
    const reply = script && script.length > 1 ? script.shift() : script?.[0]
    return reply ?? { data: conversation(id) }
  })
  tabCreate = vi.fn(async (_options: { url: string }) => ({ id: 9 }))
  api = {
    runtime: {
      id: 'test',
      onInstalled: event,
      onMessage: {
        addListener: (next: RuntimeMessageListener) => {
          listener = next
        }
      }
    },
    storage: {
      onChanged: event,
      local: {
        get: async (keys: string | string[]) =>
          Object.fromEntries(
            (Array.isArray(keys) ? keys : [keys]).map(key => [key, structuredClone(stored[key])])
          ),
        set: async (values: Record<string, unknown>) => {
          Object.assign(stored, structuredClone(values))
        },
        remove: async (keys: string | string[]) => {
          ;(Array.isArray(keys) ? keys : [keys]).forEach(key => delete stored[key])
        }
      }
    },
    alarms: {
      onAlarm: {
        addListener: (next: typeof alarmListener) => {
          alarmListener = next
        }
      },
      get: (_: string, cb: (value?: unknown) => void) => cb(undefined),
      create: vi.fn(),
      clear: vi.fn()
    },
    tabs: {
      create: tabCreate,
      get: async () => ({ id: 9, status: 'complete', url: 'https://chatgpt.com/' }),
      remove: vi.fn(),
      onUpdated: event,
      sendMessage: (tabId: number, message: ContentMessage) => sendMessage(tabId, message)
    },
    downloads: {
      download: vi.fn<DownloadFn>(async () => 42),
      search: vi.fn(async () => [{ id: 42, state: 'complete' }]),
      cancel: vi.fn(async () => undefined),
      onChanged: {
        addListener: (cb: (delta: DownloadChange) => void) => changes.push(cb),
        removeListener: (cb: (delta: DownloadChange) => void) => {
          changes = changes.filter(value => value !== cb)
        }
      }
    }
  }
  vi.stubGlobal('chrome', api)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function wake(advanceMs = 0) {
  await alarmListener({ name: 'scheduled-export-check' })
  await vi.advanceTimersByTimeAsync(advanceMs)
}

async function runNow() {
  await new Promise(resolve => listener({ type: 'SCHEDULED_EXPORT_RUN' }, { id: 'test' }, resolve))
  await vi.advanceTimersByTimeAsync(0)
}

describe('a throttled direct read', () => {
  it('never opens a provider page as a fallback', async () => {
    detailScript.a = [throttled(10 * MINUTE)]
    await import('../../src/background')
    await wake(MINUTE)

    // One tab for the run itself; the page fallback would open another.
    expect(tabCreate).toHaveBeenCalledTimes(1)
    expect(detailReads()).toEqual(['a'])
    expect(api.downloads.download).not.toHaveBeenCalled()
  })

  it('waits out a short throttle, honours Retry-After and retries the same item without a failure', async () => {
    schedule().maxTotalPerRun = 1
    detailScript.a = [throttled(60_000), { data: conversation('a') }]
    await import('../../src/background')
    const startedAt = Date.now()
    await wake(1000)
    expect(detailReads()).toEqual(['a'])

    await vi.advanceTimersByTimeAsync(58_000)
    expect(detailReads()).toEqual(['a'])
    await vi.advanceTimersByTimeAsync(5000)
    expect(detailReads()).toEqual(['a', 'a'])
    expect(detailTimes[1].at - detailTimes[0].at).toBeGreaterThanOrEqual(60_000)
    expect(detailTimes[0].at).toBeGreaterThanOrEqual(startedAt)

    await vi.advanceTimersByTimeAsync(10_000)
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    // The retry reused the claim: the budget of one request stopped item b.
    expect(detailReads()).toEqual(['a', 'a'])
    expect(status()).toMatchObject({ lastRunExported: 1, lastRunFailed: 0, isRunning: false })
    expect(status().lastRunFailureBreakdown).toEqual({})
    expect(cooldown()).toBeUndefined()
  })

  it('never waits into a closed window: it cools the provider down instead', async () => {
    schedule().allowedDays = [1, 2, 3, 4, 5]
    schedule().dailyWindow = { start: '09:00', end: '17:00' }
    vi.setSystemTime(local(16, 59, 0))
    detailScript.a = [throttled(3 * MINUTE), { data: conversation('a') }]
    await import('../../src/background')
    await wake(10 * MINUTE)

    // The 3 minute wait would end after 17:00, so there is no second read.
    expect(detailReads()).toEqual(['a'])
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(cooldown()?.until).toBeGreaterThanOrEqual(local(17, 2, 0))
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status().lastRunFailed).toBe(0)
  })
})

describe('a throttle that needs a longer pause', () => {
  beforeEach(() => {
    detailScript.b = [throttled(10 * MINUTE)]
  })

  it('persists the cooldown, leaves untried items alone and does not advance lastRun', async () => {
    await import('../../src/background')
    const startedAt = Date.now()
    await wake(30_000)

    expect(detailReads()).toEqual(['a', 'b'])
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    expect(cooldown()).toEqual({ until: expect.any(Number), streak: 1 })
    expect(cooldown()!.until).toBeGreaterThanOrEqual(startedAt + 10 * MINUTE)
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status()).toMatchObject({
      lastRunExported: 1,
      lastRunFailed: 0,
      lastRunRateLimitedPlatforms: ['chatgpt'],
      platformStatuses: { chatgpt: { state: 'rate_limited' } }
    })
    expect(status().lastRunFailureBreakdown).toEqual({})
  })

  it('does not consume the repeat-cadence slot when resuming only refreshes overwritten files', async () => {
    schedule().platforms.chatgpt.skipAlreadyExported = false
    schedule().platforms.chatgpt.overwriteExistingFiles = true
    await import('../../src/background')
    await wake(30_000)
    expect(detailReads()).toEqual(['a', 'b'])
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(cooldown()).toEqual({ until: expect.any(Number), streak: 1 })
  })

  it('keeps the repeat cadence once part of the batch was delivered without overwrite', async () => {
    // Resuming would re-export "a" as a numbered copy, so the batch counts as attempted.
    schedule().platforms.chatgpt.skipAlreadyExported = false
    schedule().platforms.chatgpt.overwriteExistingFiles = false
    await import('../../src/background')
    await wake(30_000)
    expect(detailReads()).toEqual(['a', 'b'])
    expect(lastRun('chatgpt')).toBeTypeOf('number')
    expect(cooldown()).toEqual({ until: expect.any(Number), streak: 1 })
  })

  it('does not consume the repeat cadence when nothing was delivered before the throttle', async () => {
    detailScript.a = [throttled(10 * MINUTE)]
    schedule().platforms.chatgpt.skipAlreadyExported = false
    schedule().platforms.chatgpt.overwriteExistingFiles = false
    await import('../../src/background')
    await wake(30_000)
    expect(detailReads()).toEqual(['a'])
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(cooldown()).toEqual({ until: expect.any(Number), streak: 1 })
  })

  it('is skipped by the due scan until the cooldown ends, then resumes and clears it', async () => {
    await import('../../src/background')
    await wake(30_000)
    const until = cooldown()!.until
    expect(tabCreate).toHaveBeenCalledTimes(1)

    vi.setSystemTime(until - 1000)
    await wake(30_000)
    expect(tabCreate).toHaveBeenCalledTimes(1)

    detailScript.b = [{ data: conversation('b') }]
    vi.setSystemTime(until)
    await wake(30_000)
    expect(tabCreate).toHaveBeenCalledTimes(2)
    // 'a' was exported before the pause and is skipped by history; b and c finish.
    expect(detailReads().slice(2)).toEqual(['b', 'c'])
    expect(cooldown()).toBeUndefined()
    expect(lastRun('chatgpt')).toBeTypeOf('number')
  })

  it('Run now ignores the cooldown', async () => {
    stored[scheduledRateLimitKey('chatgpt')] = { until: Date.now() + 60 * MINUTE, streak: 3 }
    await import('../../src/background')
    await wake(30_000)
    expect(tabCreate).not.toHaveBeenCalled()

    detailScript.b = [{ data: conversation('b') }]
    await runNow()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(tabCreate).toHaveBeenCalledTimes(1)
    expect(api.downloads.download).toHaveBeenCalled()
    expect(cooldown()).toBeUndefined()
  })
})

describe('a throttled list fetch', () => {
  it('cools the provider down with a growing streak and a success clears it', async () => {
    listReply = () => throttled()
    await import('../../src/background')
    const first = Date.now()
    await wake(1000)
    expect(detailReads()).toEqual([])
    expect(cooldown()).toEqual({ until: first + 2 * MINUTE, streak: 1 })
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status().lastRunFailed).toBe(0)

    vi.setSystemTime(first + 2 * MINUTE)
    const second = Date.now()
    await wake(1000)
    expect(cooldown()).toEqual({ until: second + 5 * MINUTE, streak: 2 })

    vi.setSystemTime(second + 5 * MINUTE)
    const third = Date.now()
    await wake(1000)
    expect(cooldown()).toEqual({ until: third + 10 * MINUTE, streak: 3 })

    listReply = undefined
    vi.setSystemTime(third + 10 * MINUTE)
    await wake(30_000)
    expect(cooldown()).toBeUndefined()
    expect(api.downloads.download).toHaveBeenCalled()
  })

  it('uses Retry-After when the provider gives one, and skips a list cut short by a throttle', async () => {
    listReply = () => ({
      data: items.slice(0, 1),
      meta: { source: 'api', complete: false, rateLimited: true, retryAfterMs: 30 * MINUTE }
    })
    await import('../../src/background')
    const startedAt = Date.now()
    await wake(1000)
    expect(detailReads()).toEqual([])
    expect(cooldown()).toEqual({ until: startedAt + 30 * MINUTE, streak: 1 })
  })
})

describe('malformed or legacy storage', () => {
  it('treats a garbage cooldown record as no cooldown', async () => {
    stored[scheduledRateLimitKey('chatgpt')] = { until: 'soon' }
    await import('../../src/background')
    await wake(30_000)
    expect(tabCreate).toHaveBeenCalledTimes(1)
  })
})
