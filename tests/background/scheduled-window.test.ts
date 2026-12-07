/**
 * Automatic scheduled runs honor the optional weekday/hour window; Run now
 * does not. The window gates tab opens, provider reads and new downloads, a
 * window-paused run is distinct from a provider failure (no checkpoint, not
 * even repeat mode's attempt cadence) and per-provider start times anchor the
 * checkpoint of queued providers. The sendMessage double stands in for the
 * content script; the real parsers are exercised in
 * scheduled-window-real-parser.test.ts and tests/providers.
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

interface ContentMessage {
  type: string
  data?: { id?: string; deadline?: { notAfter: number } }
}
type DownloadChange = { id: number; state: { current: string } }

const local = (day: number, hours = 0, minutes = 0, seconds = 0) =>
  new Date(2026, 9, day, hours, minutes, seconds).getTime()
const FRIDAY = 23
const SATURDAY = 24
const MONDAY = 26

let stored: ConfiguredStorageState
let listener: RuntimeMessageListener
let changes: Array<(delta: DownloadChange) => void>
let downloadState: string
let api: SchedulerChromeApi
let alarmListener: (alarm: { name: string }) => Promise<void>
let items: Array<{ id: string; platform: string; title: string; url: string }>
let tabCreate: ReturnType<typeof vi.fn<(options: { url: string }) => Promise<{ id: number }>>>
let tabGet: (id: number) => Promise<{ id: number; status: string; url: string }>
let sendMessage: ReturnType<
  typeof vi.fn<(tabId: number, message: ContentMessage) => Promise<unknown>>
>

const schedule = () => must(stored.settings.scheduledExport, 'scheduledExport settings')
const status = () => must(stored.scheduledExportStatus, 'scheduledExportStatus')
const lastRun = (platform: ExportablePlatform) => stored[`scheduledExport-lastRun-${platform}`]
const messagesOfType = (type: string) =>
  sendMessage.mock.calls.map(([, message]) => message).filter(message => message.type === type)

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 9, FRIDAY, 10))
  changes = []
  downloadState = 'in_progress'
  const settings = getDefaultScheduledExportSettings()
  settings.enabled = true
  for (const platform of Object.keys(settings.platforms) as ExportablePlatform[]) {
    settings.platforms[platform].enabled = platform === 'chatgpt'
  }
  const item = {
    id: 'a',
    platform: 'chatgpt',
    title: 'Synthetic',
    url: 'https://chatgpt.com/c/a'
  }
  items = [item]
  settings.allowedDays = [1, 2, 3, 4, 5]
  settings.dailyWindow = { start: '09:00', end: '17:00' }
  stored = {
    settings: { ...DEFAULT_SETTINGS, scheduledExport: settings },
    conversationSnapshotSweepDoneV2: true
  } as ConfiguredStorageState
  const event = { addListener: vi.fn(), removeListener: vi.fn() }
  sendMessage = vi.fn(async (_tabId: number, message: ContentMessage) => {
    if (message.type === 'DETECT_PLATFORM') return { data: { platform: 'chatgpt' } }
    if (message.type === 'FETCH_ALL_CONVERSATIONS') {
      return { data: items, meta: { source: 'api', complete: true } }
    }
    return {
      data: {
        ...item,
        id: message.data?.id ?? item.id,
        source: 'api',
        sourceCompleteness: 'verified',
        messages: [
          { id: 'u', role: 'user', content: 'Question' },
          { id: 'r', role: 'assistant', content: 'Answer' }
        ]
      }
    }
  })
  tabCreate = vi.fn(async (_options: { url: string }) => ({ id: 9 }))
  tabGet = async () => ({ id: 9, status: 'complete', url: 'https://chatgpt.com/' })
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
      get: (id: number) => tabGet(id),
      remove: vi.fn(),
      onUpdated: event,
      sendMessage: (tabId: number, message: ContentMessage) => sendMessage(tabId, message)
    },
    downloads: {
      download: vi.fn<DownloadFn>(async () => 42),
      search: vi.fn(async () => [{ id: 42, state: downloadState }]),
      cancel: vi.fn(async () => {
        throw new Error('cancel failed')
      }),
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

async function message(type: string): Promise<unknown> {
  return new Promise(resolve => listener({ type }, { id: 'test' }, resolve))
}

async function alarm() {
  await alarmListener({ name: 'scheduled-export-check' })
  await vi.advanceTimersByTimeAsync(0)
}

function completeDownload() {
  downloadState = 'complete'
  changes.forEach(cb => cb({ id: 42, state: { current: 'complete' } }))
}

describe('automatic runs outside the allowed days and hours', () => {
  it('does not open provider tabs, download or advance checkpoints outside the window or with no weekdays', async () => {
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, SATURDAY, 12))
    await alarm()
    expect(tabCreate).not.toHaveBeenCalled()
    vi.setSystemTime(new Date(2026, 9, MONDAY, 17, 1))
    await alarm()
    expect(tabCreate).not.toHaveBeenCalled()
    schedule().allowedDays = []
    vi.setSystemTime(new Date(2026, 9, MONDAY, 12))
    await alarm()
    expect(tabCreate).not.toHaveBeenCalled()
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(lastRun('chatgpt')).toBeUndefined()
  })

  it('starts at the inclusive boundary, keeps per-platform frequencies and does not replay missed intervals', async () => {
    downloadState = 'complete'
    schedule().platforms.chatgpt.frequency = 'hourly'
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, MONDAY, 9))
    await alarm()
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    expect(lastRun('chatgpt')).toBe(Date.now())
    await alarm()
    expect(tabCreate).toHaveBeenCalledTimes(1)
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
  })

  it('sets minute wake-ups for a narrow window without changing the hourly export frequency', async () => {
    schedule().checkIntervalMinutes = 60
    schedule().platforms.chatgpt.frequency = 'hourly'
    schedule().dailyWindow = { start: '09:01', end: '09:02' }
    downloadState = 'complete'
    await import('../../src/background')
    await vi.advanceTimersByTimeAsync(0)
    expect(api.alarms.create).toHaveBeenCalledWith('scheduled-export-check', {
      periodInMinutes: 1
    })
    vi.setSystemTime(new Date(2026, 9, MONDAY, 9, 0, 30))
    await alarm()
    expect(api.downloads.download).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(60_000)
    await alarm()
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    expect(schedule().platforms.chatgpt.frequency).toBe('hourly')
    await vi.advanceTimersByTimeAsync(60_000)
    await alarm()
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
  })
})

describe('Run now bypasses the window', () => {
  it('runs outside days/hours even when the automatic schedule is disabled, with no deadline sent', async () => {
    downloadState = 'complete'
    schedule().enabled = false
    schedule().allowedDays = []
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, SATURDAY, 23))
    await message('SCHEDULED_EXPORT_RUN')
    await vi.advanceTimersByTimeAsync(0)
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    expect(status().lastRunExported).toBe(1)
    expect(status().lastRunWindowClosed).toBe(false)
    for (const request of [
      ...messagesOfType('FETCH_ALL_CONVERSATIONS'),
      ...messagesOfType('FETCH_CONVERSATION_DETAIL')
    ]) {
      expect(JSON.stringify(request)).not.toContain('deadline')
    }
  })

  it('keeps running past the closing minute: nothing pauses a manual run', async () => {
    items.push({ ...items[0], id: 'b' })
    downloadState = 'complete'
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await message('SCHEDULED_EXPORT_RUN')
    await vi.advanceTimersByTimeAsync(15_000)
    expect(messagesOfType('FETCH_CONVERSATION_DETAIL')).toHaveLength(2)
    expect(api.downloads.download).toHaveBeenCalledTimes(2)
    expect(status()).toMatchObject({ isRunning: false, lastRunWindowClosed: false })
    expect(lastRun('chatgpt')).toBeTypeOf('number')
  })
})

describe('the serialized timing policy sent with automatic requests', () => {
  it('attaches the closing instant to the list and detail requests of an automatic run', async () => {
    downloadState = 'complete'
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 16, 30))
    await alarm()
    const deadline = { notAfter: local(FRIDAY, 17, 1) }
    expect(messagesOfType('FETCH_ALL_CONVERSATIONS')[0].data).toEqual({ deadline })
    expect(messagesOfType('FETCH_CONVERSATION_DETAIL')[0].data).toMatchObject({ deadline })
  })

  it('sends no deadline when no restriction is configured (legacy behavior untouched)', async () => {
    downloadState = 'complete'
    schedule().allowedDays = null
    schedule().dailyWindow = null
    await import('../../src/background')
    await alarm()
    expect(messagesOfType('FETCH_ALL_CONVERSATIONS')[0]).toEqual({
      type: 'FETCH_ALL_CONVERSATIONS'
    })
    expect(JSON.stringify(messagesOfType('FETCH_CONVERSATION_DETAIL'))).not.toContain('deadline')
    expect(status().lastRunWindowClosed).toBe(false)
  })
})

describe('a window that closes mid-run', () => {
  it('lets an active download finish but starts no next item or provider after the end boundary', async () => {
    items.push({ ...items[0], id: 'b' })
    schedule().platforms.claude.enabled = true
    schedule().maxConcurrentPlatforms = 1
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(4000)
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    expect(messagesOfType('FETCH_CONVERSATION_DETAIL')).toHaveLength(1)
    completeDownload()
    await vi.advanceTimersByTimeAsync(0)
    expect(stored['exportedIds-chatgpt']).toEqual(['a'])
    expect(api.downloads.cancel).not.toHaveBeenCalled()
    expect(tabCreate).toHaveBeenCalledTimes(1)
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(lastRun('claude')).toBeUndefined()
    expect(status()).toMatchObject({
      isRunning: false,
      lastRunWindowClosed: true,
      lastRunExported: 1,
      lastRunFailed: 0
    })
  })

  it('does not launch a download when an in-flight detail read resolves after the window closes', async () => {
    const respond = sendMessage.getMockImplementation()!
    sendMessage.mockImplementation(async (tabId, request) => {
      if (request.type === 'FETCH_CONVERSATION_DETAIL') {
        vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 1))
      }
      return respond(tabId, request)
    })
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status()).toMatchObject({
      isRunning: false,
      lastRunWindowClosed: true,
      lastRunExported: 0,
      lastRunFailed: 0
    })
  })

  it('does not launch a page fallback when direct detail pauses at the close', async () => {
    const respond = sendMessage.getMockImplementation()!
    sendMessage.mockImplementation(async (tabId, request) => {
      if (request.type === 'FETCH_CONVERSATION_DETAIL') {
        vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 1))
        return { error: 'closed', meta: { windowClosed: true } }
      }
      return respond(tabId, request)
    })
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    expect(tabCreate).toHaveBeenCalledTimes(1) // the provider tab only; no fallback tab
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status()).toMatchObject({
      isRunning: false,
      lastRunWindowClosed: true,
      lastRunFailed: 0
    })
    expect(status().lastRunFailureBreakdown).toEqual({})
  })

  it('does not launch a page fallback when direct detail turns incomplete after the close', async () => {
    const respond = sendMessage.getMockImplementation()!
    sendMessage.mockImplementation(async (tabId, request) => {
      if (request.type === 'FETCH_CONVERSATION_DETAIL') {
        vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 1))
        return { data: null }
      }
      return respond(tabId, request)
    })
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    expect(tabCreate).toHaveBeenCalledTimes(1)
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status()).toMatchObject({ isRunning: false, lastRunWindowClosed: true })
  })

  it('does not retry an empty conversation list after the window closes', async () => {
    items = []
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    await vi.advanceTimersByTimeAsync(1001)
    expect(messagesOfType('FETCH_ALL_CONVERSATIONS')).toHaveLength(1)
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status()).toMatchObject({
      isRunning: false,
      lastRunWindowClosed: true,
      lastRunFailed: 0
    })
  })

  it('treats a paused list as neither complete nor failed, and never exports from it', async () => {
    sendMessage.mockImplementation(async (_tabId, request) => {
      if (request.type === 'DETECT_PLATFORM') return { data: { platform: 'chatgpt' } }
      vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 1))
      // Even if a stale content script attached a (sidebar) list, the pause wins.
      return { data: items, meta: { source: 'sidebar', complete: false, windowClosed: true } }
    })
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    expect(messagesOfType('FETCH_CONVERSATION_DETAIL')).toHaveLength(0)
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status()).toMatchObject({ lastRunWindowClosed: true, lastRunFailed: 0 })
    expect(status().lastRunError).toBeUndefined()
    expect(status().platformStatuses?.chatgpt?.state).not.toBe('error')
  })

  it('stays incomplete after the pause: the next automatic check inside a later window runs the platform', async () => {
    schedule().platforms.chatgpt.frequency = 'hourly'
    downloadState = 'complete'
    const respond = sendMessage.getMockImplementation()!
    sendMessage.mockImplementation(async (tabId, request) => {
      if (request.type === 'FETCH_ALL_CONVERSATIONS' && Date.now() < local(MONDAY)) {
        vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 1))
        return { error: 'closed', meta: { windowClosed: true, complete: false } }
      }
      return respond(tabId, request)
    })
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(lastRun('chatgpt')).toBeUndefined()
    vi.setSystemTime(new Date(2026, 9, MONDAY, 9))
    await alarm()
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    expect(lastRun('chatgpt')).toBeTypeOf('number')
  })
})

describe('window pause versus the repeat-mode cadence (#27)', () => {
  beforeEach(() => {
    items.push({ ...items[0], id: 'b' })
    schedule().platforms.chatgpt.skipAlreadyExported = false
  })

  it('does not consume the repeat slot when the window pauses after an attempt', async () => {
    downloadState = 'complete'
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    // The 3 s request pacer (plus up to 25% jitter) carries the clock past 17:01 before item b starts.
    await vi.advanceTimersByTimeAsync(4000)
    expect(messagesOfType('FETCH_CONVERSATION_DETAIL')).toHaveLength(1)
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status()).toMatchObject({ isRunning: false, lastRunWindowClosed: true })

    // The next window may redo the whole repeat batch.
    vi.setSystemTime(new Date(2026, 9, MONDAY, 9))
    await alarm()
    await vi.advanceTimersByTimeAsync(4000)
    expect(messagesOfType('FETCH_CONVERSATION_DETAIL').length).toBeGreaterThanOrEqual(3)
  })

  it('still consumes the repeat slot after an attempted provider failure inside the window', async () => {
    sendMessage.mockImplementation(async (_tabId, request) => {
      if (request.type === 'DETECT_PLATFORM') return { data: { platform: 'chatgpt' } }
      if (request.type === 'FETCH_ALL_CONVERSATIONS') {
        return { data: items, meta: { source: 'api', complete: true } }
      }
      return { error: 'detail failed' }
    })
    schedule().platforms.chatgpt.maxPerRun = 1
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 12))
    await alarm()
    await vi.advanceTimersByTimeAsync(40_000) // includes the page-fallback polling window
    expect(status().lastRunFailed).toBeGreaterThan(0)
    expect(status().lastRunWindowClosed).toBe(false)
    expect(lastRun('chatgpt')).toBeTypeOf('number')
  })

  it('does not consume the slot when the window closes right after a failed attempt', async () => {
    sendMessage.mockImplementation(async (_tabId, request) => {
      if (request.type === 'DETECT_PLATFORM') return { data: { platform: 'chatgpt' } }
      if (request.type === 'FETCH_ALL_CONVERSATIONS') {
        return { data: items, meta: { source: 'api', complete: true } }
      }
      vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 1))
      return { error: 'detail failed' } // an attempt that failed, with the window now closed
    })
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(lastRun('chatgpt')).toBeUndefined()
    expect(status().lastRunWindowClosed).toBe(true)
  })
})

describe('per-provider start time for queued providers', () => {
  it('checkpoints a queued provider at its own start slot, not the earlier queue start', async () => {
    const config = schedule()
    config.maxConcurrentPlatforms = 1
    config.platforms.chatgpt.frequency = 'hourly'
    config.platforms.claude = { ...config.platforms.chatgpt, enabled: true }
    const respond = sendMessage.getMockImplementation()!
    tabCreate.mockImplementation(async ({ url }: { url: string }) => ({
      id: url.includes('claude') ? 10 : 9
    }))
    tabGet = async (id: number) => ({
      id,
      status: 'complete',
      url: id === 10 ? 'https://claude.ai/' : 'https://chatgpt.com/'
    })
    sendMessage.mockImplementation(async (id, request) => {
      if (id === 10 && request.type === 'DETECT_PLATFORM') return { data: { platform: 'claude' } }
      if (id === 10 && request.type === 'FETCH_ALL_CONVERSATIONS') {
        return { data: [], meta: { source: 'api', complete: true } }
      }
      return respond(id, request)
    })
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, MONDAY, 9, 59))
    await alarm()
    expect(tabCreate).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date(2026, 9, MONDAY, 10, 5))
    completeDownload()
    await vi.advanceTimersByTimeAsync(2100)
    expect(tabCreate).toHaveBeenCalledTimes(2)
    expect(lastRun('chatgpt')).toBe(new Date(2026, 9, MONDAY, 9, 59).getTime())
    expect(lastRun('claude')).toBe(new Date(2026, 9, MONDAY, 10, 5).getTime())
    vi.setSystemTime(new Date(2026, 9, MONDAY, 10, 6))
    await alarm()
    expect(
      tabCreate.mock.calls.filter(([tab]: [{ url: string }]) => tab.url.includes('claude'))
    ).toHaveLength(1)
  })

  it('does not start a queued provider whose turn comes after the window closed', async () => {
    const config = schedule()
    config.maxConcurrentPlatforms = 1
    config.platforms.claude = { ...config.platforms.chatgpt, enabled: true }
    const respond = sendMessage.getMockImplementation()!
    sendMessage.mockImplementation(async (id, request) => {
      if (request.type === 'FETCH_ALL_CONVERSATIONS') {
        vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 1)) // first provider overruns the close
        return { data: [], meta: { source: 'api', complete: true } }
      }
      return respond(id, request)
    })
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(tabCreate).toHaveBeenCalledTimes(1)
    expect(lastRun('claude')).toBeUndefined()
    expect(status().lastRunWindowClosed).toBe(true)
  })

  it('anchors actual automatic scans to start+interval across late wakes and settings saves', async () => {
    Object.assign(schedule().platforms.chatgpt, { frequency: 'custom', intervalMinutes: 120 })
    downloadState = 'complete'
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, MONDAY, 9, 7))
    await alarm()
    expect(tabCreate).toHaveBeenCalledTimes(1)
    stored.settings.scheduledExport = structuredClone(schedule())
    vi.setSystemTime(new Date(2026, 9, MONDAY, 10, 59))
    await alarm()
    expect(tabCreate).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date(2026, 9, MONDAY, 11, 0, 20))
    await alarm()
    expect(tabCreate).toHaveBeenCalledTimes(2)
    await alarm()
    expect(tabCreate).toHaveBeenCalledTimes(2)
    expect(lastRun('chatgpt')).toBe(new Date(2026, 9, MONDAY, 11, 0, 20).getTime())
  })

  it('runs an aligned final slot at 17:00:20 but never first-starts it at 17:01', async () => {
    Object.assign(schedule().platforms.chatgpt, { frequency: 'custom', intervalMinutes: 120 })
    stored['scheduledExport-lastRun-chatgpt'] = new Date(2026, 9, FRIDAY, 15, 20).getTime()
    downloadState = 'complete'
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 20))
    await alarm()
    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    vi.setSystemTime(new Date(2026, 9, MONDAY, 17, 1))
    await alarm()
    expect(tabCreate).toHaveBeenCalledTimes(1)
  })
})

describe('recent-ChatGPT mode honors the window too', () => {
  beforeEach(() => {
    schedule().platforms.chatgpt.recentChangedOnly = true
    schedule().platforms.chatgpt.frequency = 'hourly'
  })

  it('does not open a tab or consume its attempt slot outside the window', async () => {
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, SATURDAY, 12))
    await alarm()
    expect(tabCreate).not.toHaveBeenCalled()
    expect(stored['scheduledExport-chatgptRecentSchedule']).toBeUndefined()
  })

  it('sends the deadline with its page request and stops, unfailed, when that page is paused', async () => {
    const respond = sendMessage.getMockImplementation()!
    sendMessage.mockImplementation(async (tabId, request) => {
      if (request.type === 'FETCH_RECENT_CHATGPT_PAGE') {
        vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 1))
        return { error: 'closed', meta: { windowClosed: true } }
      }
      return respond(tabId, request)
    })
    await import('../../src/background')
    vi.setSystemTime(new Date(2026, 9, FRIDAY, 17, 0, 59))
    await alarm()
    const page = messagesOfType('FETCH_RECENT_CHATGPT_PAGE')
    expect(page).toHaveLength(1)
    expect(page[0].data).toEqual({ deadline: { notAfter: local(FRIDAY, 17, 1) } })
    expect(messagesOfType('FETCH_RECENT_CHATGPT_DETAIL')).toHaveLength(0)
    expect(api.downloads.download).not.toHaveBeenCalled()
    expect(status()).toMatchObject({
      isRunning: false,
      lastRunWindowClosed: true,
      lastRunFailed: 0
    })
  })
})
