import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { zhCN } from '../../src/core/i18n/locales/zh-CN'
import { DEFAULT_SETTINGS, type ExportablePlatform } from '../../src/core/types'
import { getDefaultScheduledExportSettings, PLATFORM_URLS } from '../../src/core/scheduled-export'
import {
  must,
  type ConfiguredStorageState,
  type RuntimeMessageListener,
  type SchedulerChromeApi,
  type DownloadFn
} from '../helpers/chrome-mock'

let stored: ConfiguredStorageState
let listener: RuntimeMessageListener
let alarmListener: (alarm: { name: string }) => void
let api: SchedulerChromeApi
let ids: string[]
let activity: Record<string, number>
let revision: string
let listComplete: boolean
let throttleId: string | null
let authRequired: boolean
let failDownloads: boolean | 'second'
const scheduledStatus = () => must(stored.scheduledExportStatus, 'scheduledExportStatus')
const scheduledSettings = () => must(stored.settings.scheduledExport, 'settings.scheduledExport')
let reads: Array<{ platform: ExportablePlatform; id: string }>

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  ids = ['a', 'b', 'c', 'd']
  activity = {}
  revision = 'First answer'
  listComplete = true
  throttleId = null
  authRequired = false
  failDownloads = false
  reads = []
  const schedule = getDefaultScheduledExportSettings()
  schedule.enabled = true
  schedule.platforms.chatgpt.maxPerRun = 2
  stored = {
    settings: { ...DEFAULT_SETTINGS, scheduledExport: schedule },
    conversationSnapshotSweepDoneV2: true,
    'exportedIds-chatgpt': ['a'],
    'exportedIds-claude': ['a'],
    'exportedRecord-claude-a': { id: 'a', title: 'Synthetic prior export' },
    'scheduledExport-lastRun-claude': 123
  }
  const event = { addListener: vi.fn(), removeListener: vi.fn() }
  const tabs = new Map<number, ExportablePlatform>()
  const item = (platform: ExportablePlatform, id: string) => ({
    id,
    platform,
    title: `Synthetic ${id}`,
    url: `${PLATFORM_URLS[platform]}${platform === 'claude' ? 'chat' : 'c'}/${id}`
  })
  api = {
    runtime: {
      id: 'test',
      onInstalled: event,
      onMessage: {
        addListener: (next: typeof listener) => {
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
      create: vi.fn(async ({ url }: { url: string }) => {
        const id = tabs.size + 1
        tabs.set(
          id,
          (Object.keys(PLATFORM_URLS) as ExportablePlatform[]).find(
            platform => PLATFORM_URLS[platform] === url
          ) as ExportablePlatform
        )
        return { id }
      }),
      get: async (id: number) => ({ id, status: 'complete', url: PLATFORM_URLS[tabs.get(id)!] }),
      remove: vi.fn(),
      onUpdated: event,
      sendMessage: async (tabId: number, message: { type: string; data?: { id: string } }) => {
        const platform = tabs.get(tabId)!
        if (message.type === 'DETECT_PLATFORM') return { data: { platform } }
        if (message.type === 'FETCH_ALL_CONVERSATIONS') {
          if (authRequired) return { data: [], meta: { authRequired: true } }
          return {
            data: ids.map((id, index) => ({
              ...item(platform, id),
              createdAt: ids.length - index,
              updatedAt: activity[id]
            })),
            meta: { source: 'api', complete: listComplete }
          }
        }
        const detailId = must(message.data, 'detail request data').id
        reads.push({ platform, id: detailId })
        if (detailId === throttleId)
          return { error: 'rate limited', meta: { rateLimited: true, retryAfterMs: 600_000 } }
        return {
          data: {
            ...item(platform, detailId),
            source: 'api',
            sourceCompleteness: 'verified',
            messages: [
              { id: 'u', role: 'user', content: 'Question' },
              { id: 'r', role: 'assistant', content: revision }
            ]
          }
        }
      }
    },
    downloads: {
      download: vi.fn<DownloadFn>(async () => {
        if (
          failDownloads === true ||
          (failDownloads === 'second' && api.downloads.download.mock.calls.length === 2)
        ) {
          throw new Error('Synthetic download failure')
        }
        return api.downloads.download.mock.calls.length
      }),
      search: vi.fn(async ({ id }: { id: number }) => [{ id, state: 'complete' }]),
      cancel: vi.fn(),
      onChanged: event
    }
  }
  vi.stubGlobal('chrome', api)
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function run() {
  const response = await new Promise(resolve =>
    listener({ type: 'SCHEDULED_EXPORT_RUN' }, { id: 'test' }, resolve)
  )
  expect(response).toEqual({ data: true })
  await vi.advanceTimersByTimeAsync(15_000)
  expect(scheduledStatus().isRunning).toBe(false)
}

it('exports only new chats, and keeps going on the next check while a backlog remains', async () => {
  await import('../../src/background')
  await run()
  expect(reads.map(read => read.id)).toEqual(['b', 'c'])
  expect(api.downloads.download.mock.calls[0][0]).not.toHaveProperty('conflictAction')
  expect(stored['scheduledExport-lastRun-chatgpt']).toBeUndefined()
  await run()
  expect(reads.map(read => read.id)).toEqual(['b', 'c', 'd'])
  expect(stored['scheduledExport-lastRun-chatgpt']).toBeTypeOf('number')
  expect(stored['exportedIds-chatgpt']).toEqual(['a', 'b', 'c', 'd'])
})

it('exports an archived chat again once it was active after its export', async () => {
  ids = ['a', 'b']
  activity = { a: 100, b: 200 }
  await import('../../src/background')
  await run()
  // 'a' has no recorded time, so nothing shows that it changed.
  expect(reads.map(read => read.id)).toEqual(['b'])
  expect(stored['exportedRecord-chatgpt-b']).toMatchObject({ sourceUpdatedAt: 200 })

  await run()
  expect(reads).toHaveLength(1)
  activity = { a: 100, b: 201 }
  await run()
  expect(reads.map(read => read.id)).toEqual(['b', 'b'])
  await run()
  expect(reads).toHaveLength(2)
})

it('repeat mode re-exports the most recently active chats and then waits for the interval', async () => {
  activity = { a: 1, b: 3, c: 2, d: 4 }
  scheduledSettings().platforms.chatgpt.skipAlreadyExported = false
  await import('../../src/background')
  await run()
  expect(reads.map(read => read.id)).toEqual(['d', 'b'])
  expect(stored['scheduledExport-lastRun-chatgpt']).toBeTypeOf('number')

  // An ordinary alarm does not rerun a platform before its interval.
  alarmListener({ name: 'scheduled-export-check' })
  await vi.advanceTimersByTimeAsync(15_000)
  expect(reads).toHaveLength(2)

  revision = 'Updated answer'
  await run()
  const lastUrl = must(api.downloads.download.mock.calls.at(-1))[0].url
  expect(Buffer.from(lastUrl.split(',')[1], 'base64').toString()).toContain('Updated answer')
  // Other platforms' history is untouched.
  expect(stored['exportedIds-claude']).toEqual(['a'])
  expect(stored['scheduledExport-lastRun-claude']).toBe(123)
})

it('keeps provider order in repeat mode when an activity time is missing', async () => {
  activity = { b: 2, c: 3, d: 4 }
  scheduledSettings().platforms.chatgpt.skipAlreadyExported = false
  await import('../../src/background')
  await run()
  expect(reads.map(read => read.id)).toEqual(['a', 'b'])
})

it('overwrites the same path only when opted in', async () => {
  stored.settings.filenamePattern = '{platform}-{id}'
  scheduledSettings().platforms.chatgpt.skipAlreadyExported = false
  scheduledSettings().platforms.chatgpt.overwriteExistingFiles = true
  await import('../../src/background')
  await run()
  expect(api.downloads.download.mock.calls[0][0]).toMatchObject({
    filename: 'chatgpt-a.md',
    conflictAction: 'overwrite',
    saveAs: false
  })
})

it('pauses a throttled platform without failing the unread chat', async () => {
  throttleId = 'c'
  await import('../../src/background')
  await run()
  expect(reads.map(read => read.id)).toEqual(['b', 'c'])
  const status = scheduledStatus()
  expect(status.lastRunExported).toBe(1)
  expect(status.lastRunFailed).toBe(0)
  expect(status.platformStatuses?.chatgpt?.state).toBe('rate_limited')
  expect(status.platformStatuses?.chatgpt?.retryAt).toBeGreaterThan(Date.now())
  expect(stored['scheduledExport-lastRun-chatgpt']).toBeUndefined()

  // Automatic checks skip the platform until the pause ends.
  alarmListener({ name: 'scheduled-export-check' })
  await vi.advanceTimersByTimeAsync(15_000)
  expect(reads).toHaveLength(2)
})

it('records a sign-in problem and waits for the next interval', async () => {
  authRequired = true
  await import('../../src/background')
  await run()
  expect(reads).toHaveLength(0)
  expect(scheduledStatus().platformStatuses?.chatgpt?.state).toBe('auth_required')
  expect(scheduledStatus().lastRunFailed).toBe(1)
  expect(stored['scheduledExport-lastRun-chatgpt']).toBeTypeOf('number')
})

it('counts a failed download and retries the chat next time', async () => {
  failDownloads = true
  await import('../../src/background')
  await run()
  expect(scheduledStatus().lastRunFailed).toBe(2)
  expect(stored['exportedIds-chatgpt']).toEqual(['a'])
})

it('stops on request without advancing the checkpoint', async () => {
  scheduledSettings().platforms.chatgpt.skipAlreadyExported = false
  await import('../../src/background')
  await new Promise(resolve => listener({ type: 'SCHEDULED_EXPORT_RUN' }, { id: 'test' }, resolve))
  await vi.advanceTimersByTimeAsync(0)
  expect(reads).toHaveLength(1)
  const response = await new Promise(resolve =>
    listener({ type: 'SCHEDULED_EXPORT_STOP' }, { id: 'test' }, resolve)
  )
  expect(response).toEqual({ data: true })
  await vi.advanceTimersByTimeAsync(15_000)
  expect(scheduledStatus().isRunning).toBe(false)
  expect(scheduledStatus().lastRunCancelled).toBe(true)
  expect(stored['scheduledExport-lastRun-chatgpt']).toBeUndefined()
  expect(reads).toHaveLength(1)
})

describe('scheduled export language', () => {
  const decode = (url: string) => Buffer.from(url.split(',')[1], 'base64').toString()
  const readCatalogue = (locale: string) =>
    JSON.parse(
      readFileSync(resolve(__dirname, '../../src/core/i18n/generated', `${locale}.catalog`), 'utf8')
    )

  it('loads the configured locale in the worker before rendering the document', async () => {
    stored.settings.locale = 'zh-CN'
    const { setLocaleSource } = await import('../../src/core/i18n')
    const source = vi.fn(async (locale: string) => readCatalogue(locale))
    setLocaleSource(source)
    await import('../../src/background')
    await run()
    expect(source).toHaveBeenCalledTimes(1)
    expect(source).toHaveBeenCalledWith('zh-CN')
    const body = decode(api.downloads.download.mock.calls[0][0].url)
    expect(body).toContain(`[${zhCN['Open original chat']}](`)
    expect(body).not.toContain('[Open original chat](')
    expect(scheduledStatus().lastRunExported).toBe(2)
  })

  it('exports in English instead of failing when the locale catalogue cannot be loaded', async () => {
    stored.settings.locale = 'zh-CN'
    const { setLocaleSource } = await import('../../src/core/i18n')
    setLocaleSource(async () => {
      throw new Error('chunk missing')
    })
    await import('../../src/background')
    await run()
    const body = decode(api.downloads.download.mock.calls[0][0].url)
    expect(body).toContain('[Open original chat](')
    expect(scheduledStatus().lastRunExported).toBe(2)
  })
})

it('applies the share copy to scheduled files without collapsing overwrite paths', async () => {
  stored.settings.safeShare = true
  stored.settings.filenamePattern = '{platform}-{full_id}'
  scheduledSettings().platforms.chatgpt.skipAlreadyExported = false
  scheduledSettings().platforms.chatgpt.overwriteExistingFiles = true
  revision = 'Answer with password=example-private-value'
  await import('../../src/background')
  await run()
  const [first, second] = api.downloads.download.mock.calls.map(([options]) => options)
  expect(first.filename).toMatch(/^chatgpt-[0-9a-f]{28}\.md$/)
  expect(second.filename).toMatch(/^chatgpt-[0-9a-f]{28}\.md$/)
  expect(first.filename).not.toBe(second.filename)
  const decode = (url: string) => Buffer.from(url.split(',')[1], 'base64').toString()
  expect(decode(first.url)).toContain('Answer with password=')
  expect(decode(first.url)).not.toContain('example-private-value')

  await run()
  expect(api.downloads.download.mock.calls[2][0].filename).toBe(first.filename)
})
