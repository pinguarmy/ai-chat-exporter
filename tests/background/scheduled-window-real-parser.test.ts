// @vitest-environment jsdom
/**
 * End to end across the real boundary: the scheduler's tab messages are
 * answered by the REAL content-script runtime and the REAL ChatGPTParser
 * (mocked `fetch`, fake clock). This is the regression for the review of #29:
 * a 09:00-17:00 window whose page 1 starts at 17:00:59 must not request page 2
 * (offset=100) at 17:01:00, must leave the list incomplete with the paused
 * reason, and must not advance any checkpoint or consume the repeat slot.
 * Nothing here is a live provider test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type ExportablePlatform } from '../../src/core/types'
import { getDefaultScheduledExportSettings } from '../../src/core/scheduled-export'
import {
  must,
  type ConfiguredStorageState,
  type DownloadFn,
  type RuntimeMessageListener,
  type SchedulerChromeApi
} from '../helpers/chrome-mock'

type Respond = (value?: unknown) => void
type ContentMessage = { type: string; data?: { id?: string; deadline?: { notAfter: number } } }

const FRIDAY = 23
const MONDAY = 26
const at = (day: number, hours: number, minutes = 0, seconds = 0) =>
  new Date(2026, 9, day, hours, minutes, seconds).getTime()
const CLOSE = at(FRIDAY, 17, 1)

let stored: ConfiguredStorageState
let listeners: RuntimeMessageListener[]
let backgroundListener: RuntimeMessageListener
let contentListener: RuntimeMessageListener
let alarmListener: (alarm: { name: string }) => Promise<void>
let api: SchedulerChromeApi
let sent: ContentMessage[]
let fetchUrls: string[]
let fetchMock: ReturnType<typeof vi.fn<(url: string) => Promise<unknown>>>
/** The provider-side behaviour of the mocked network, per scenario. */
let provider: (url: string) => Promise<unknown>

const reply = (status: number, data: unknown = {}) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => data,
  text: async () => JSON.stringify(data)
})
const ids = (count: number, prefix = '0000') =>
  Array.from(
    { length: count },
    (_, i) => `${prefix}0000-0000-4000-8000-${String(i).padStart(12, '0')}`
  )
const listPage = (count: number, prefix?: string) =>
  reply(200, { items: ids(count, prefix).map(id => ({ id, title: `Synthetic ${id.slice(-3)}` })) })
const detail = (id: string) =>
  reply(200, {
    id,
    current_node: 'answer',
    mapping: {
      root: { parent: null, children: ['question'] },
      question: {
        parent: 'root',
        children: ['answer'],
        message: { id: 'question', author: { role: 'user' }, content: { parts: ['Question'] } }
      },
      answer: {
        parent: 'question',
        children: [],
        message: { id: 'answer', author: { role: 'assistant' }, content: { parts: ['Answer'] } }
      }
    }
  })

const schedule = () => must(stored.settings.scheduledExport, 'scheduledExport settings')
const status = () => must(stored.scheduledExportStatus, 'scheduledExportStatus')
const checkpoint = () => stored['scheduledExport-lastRun-chatgpt']
const requested = (needle: string) => fetchUrls.filter(url => url.includes(needle))

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, FRIDAY, 10))
  sent = []
  fetchUrls = []
  listeners = []
  const settings = getDefaultScheduledExportSettings()
  settings.enabled = true
  for (const platform of Object.keys(settings.platforms) as ExportablePlatform[]) {
    settings.platforms[platform].enabled = platform === 'chatgpt'
  }
  settings.platforms.chatgpt.frequency = 'hourly'
  settings.allowedDays = [1, 2, 3, 4, 5]
  settings.dailyWindow = { start: '09:00', end: '17:00' }
  stored = {
    settings: { ...DEFAULT_SETTINGS, scheduledExport: settings },
    conversationSnapshotSweepDoneV2: true
  } as ConfiguredStorageState

  provider = async url => {
    if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
    if (url.includes('/backend-api/conversations?')) return listPage(2)
    const id = decodeURIComponent(url.split('/backend-api/conversation/')[1] ?? '')
    return detail(id)
  }
  fetchMock = vi.fn(async (url: string) => {
    fetchUrls.push(url)
    return provider(url)
  })
  vi.stubGlobal('fetch', fetchMock)

  const event = { addListener: vi.fn(), removeListener: vi.fn() }
  api = {
    runtime: {
      id: 'test',
      onInstalled: event,
      onMessage: {
        addListener: (next: RuntimeMessageListener) => {
          listeners.push(next)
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
      create: vi.fn(async () => ({ id: 9 })),
      get: async () => ({ id: 9, status: 'complete', url: 'https://chatgpt.com/' }),
      remove: vi.fn(),
      onUpdated: event,
      // The tab is answered by the real content-script runtime + ChatGPTParser.
      sendMessage: (_tabId: number, message: ContentMessage) => {
        sent.push(structuredClone(message))
        return new Promise(resolve => contentListener(message, { id: 'test' }, resolve as Respond))
      }
    },
    downloads: {
      download: vi.fn<DownloadFn>(async () => 42),
      search: vi.fn(async () => [{ id: 42, state: 'complete' }]),
      cancel: vi.fn(),
      onChanged: event
    }
  }
  vi.stubGlobal('chrome', api)
  await import('../../src/background')
  backgroundListener = listeners[0]
  await import('../../src/contents/chatgpt-parser')
  contentListener = listeners[listeners.length - 1]
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function alarm() {
  await alarmListener({ name: 'scheduled-export-check' })
  await vi.advanceTimersByTimeAsync(0)
}

async function runNow() {
  await new Promise(resolve =>
    backgroundListener({ type: 'SCHEDULED_EXPORT_RUN' }, { id: 'test' }, resolve)
  )
  await vi.advanceTimersByTimeAsync(20_000)
}

describe('ChatGPT list pagination across the closing minute (real parser)', () => {
  beforeEach(() => {
    provider = async url => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      if (url.includes('offset=0')) {
        vi.setSystemTime(CLOSE) // page 1 started at 17:00:59 and finishes at 17:01:00
        return listPage(100)
      }
      return listPage(1, 'late')
    }
  })

  it('does not request offset=100, ends incomplete and leaves every checkpoint untouched', async () => {
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    await vi.advanceTimersByTimeAsync(5_000)

    expect(requested('offset=0')).toHaveLength(1)
    expect(requested('offset=100')).toHaveLength(0)
    // The deadline reached the real parser through the real message path.
    expect(sent.find(message => message.type === 'FETCH_ALL_CONVERSATIONS')?.data).toEqual({
      deadline: { notAfter: CLOSE }
    })
    expect(sent.some(message => message.type === 'FETCH_CONVERSATION_DETAIL')).toBe(false)
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(checkpoint()).toBeUndefined()
    expect(status()).toMatchObject({
      isRunning: false,
      lastRunWindowClosed: true,
      lastRunFailed: 0
    })
    expect(status().lastRunError).toBeUndefined()
    expect(status().platformStatuses?.chatgpt?.state).not.toBe('error')
  })

  it('does not consume the repeat slot (#27) for the paused list, and the next window starts fresh', async () => {
    schedule().platforms.chatgpt.skipAlreadyExported = false
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(checkpoint()).toBeUndefined()

    // A normal later window: the list completes, so the run proceeds and checkpoints.
    provider = async url => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      if (url.includes('/backend-api/conversations?')) return listPage(1)
      return detail(decodeURIComponent(url.split('/backend-api/conversation/')[1]))
    }
    vi.setSystemTime(new Date(2026, 9, MONDAY, 9))
    await alarm()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    expect(checkpoint()).toBeTypeOf('number')
  })

  it('Run now keeps paginating through the same crossing and reports a complete list', async () => {
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await runNow()

    expect(requested('offset=100')).toHaveLength(1)
    expect(
      sent
        .filter(message => message.type === 'FETCH_ALL_CONVERSATIONS')
        .map(message => message.data)
    ).toEqual([undefined])
    expect(status()).toMatchObject({ lastRunWindowClosed: false })
    expect(status().lastRunError).toBeUndefined()
  })
})

describe('ChatGPT detail across the closing minute (real parser)', () => {
  const convA = ids(2)[0]
  const convB = ids(2)[1]

  beforeEach(() => {
    schedule().platforms.chatgpt.skipAlreadyExported = false
    provider = async url => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      if (url.includes('/backend-api/conversations?')) return listPage(2)
      if (url.includes(convA)) {
        vi.setSystemTime(CLOSE) // detail A started inside the window and returns after the close
        return detail(convA)
      }
      return detail(convB)
    }
  })

  it('lets the started read finish, starts no download or second read, and keeps the repeat slot', async () => {
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    await vi.advanceTimersByTimeAsync(10_000)

    expect(requested(`/backend-api/conversation/${convA}`)).toHaveLength(1)
    expect(requested(`/backend-api/conversation/${convB}`)).toHaveLength(0)
    expect(api.downloads.download).not.toHaveBeenCalled()
    // Repeat mode would normally consume the slot after an attempt; a window pause must not.
    expect(checkpoint()).toBeUndefined()
    expect(status()).toMatchObject({
      isRunning: false,
      lastRunWindowClosed: true,
      lastRunExported: 0,
      lastRunFailed: 0
    })
    expect(status().lastRunFailureBreakdown).toEqual({})
  })

  it('a provider failure inside the window still consumes the repeat slot (the cases stay separate)', async () => {
    provider = async url => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      if (url.includes('/backend-api/conversations?')) return listPage(2)
      return reply(500)
    }
    schedule().platforms.chatgpt.maxPerRun = 1
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 12))
    await alarm()
    await vi.advanceTimersByTimeAsync(60_000)

    expect(status().lastRunFailed).toBeGreaterThan(0)
    expect(status().lastRunWindowClosed).toBe(false)
    expect(checkpoint()).toBeTypeOf('number')
  })

  it('Run now completes both reads and downloads across the close and advances the slot', async () => {
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await runNow()
    expect(requested(`/backend-api/conversation/${convB}`)).toHaveLength(1)
    expect(api.downloads.download).toHaveBeenCalledTimes(2)
    expect(status().lastRunWindowClosed).toBe(false)
    expect(checkpoint()).toBeTypeOf('number')
  })
})

describe('auth retry across the closing minute (real parser)', () => {
  it('does not refresh the token and re-request the list page after a 401 crosses the close', async () => {
    provider = async url => {
      if (url.endsWith('/api/auth/session')) return reply(200, { accessToken: 'synthetic' })
      vi.setSystemTime(CLOSE)
      return reply(401)
    }
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(requested('/api/auth/session')).toHaveLength(1)
    expect(requested('/backend-api/conversations?')).toHaveLength(1)
    expect(checkpoint()).toBeUndefined()
    expect(status()).toMatchObject({ lastRunWindowClosed: true })
    // A paused list is not "sign-in required".
    expect(status().platformStatuses?.chatgpt?.state).not.toBe('auth_required')
    expect(status().lastRunFailureBreakdown?.authentication_required).toBeUndefined()
  })
})
