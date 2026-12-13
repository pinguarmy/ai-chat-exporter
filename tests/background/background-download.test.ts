import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS, type ExportablePlatform } from '../../src/core/types'
import { getDefaultScheduledExportSettings, PLATFORM_URLS } from '../../src/core/scheduled-export'
import {
  must,
  type SchedulerChromeApi,
  type DownloadFn,
  type ExtensionStorageState,
  type RuntimeMessageListener
} from '../helpers/chrome-mock'

/**
 * Behavioral guards for the MV3 worker's download and cleanup contracts. These
 * used to grep the worker's source text; they now load the real worker against
 * a mocked `chrome` and assert what it does.
 */
let stored: ExtensionStorageState
let messageListener: RuntimeMessageListener
let installedListener: (details: { reason: string }) => void
let api: SchedulerChromeApi
let createObjectURL: ReturnType<typeof vi.fn>

const event = () => ({ addListener: vi.fn(), removeListener: vi.fn() })

function buildChrome() {
  const schedule = getDefaultScheduledExportSettings()
  schedule.enabled = true
  schedule.platforms.chatgpt.maxPerRun = 1
  stored = {
    settings: { ...DEFAULT_SETTINGS, scheduledExport: schedule },
    conversationSnapshotSweepDoneV2: true
  }
  const platform: ExportablePlatform = 'chatgpt'
  api = {
    runtime: {
      id: 'test',
      getURL: (path: string) => `chrome-extension://test/${path}`,
      onInstalled: {
        addListener: (next: typeof installedListener) => {
          installedListener = next
        }
      },
      onStartup: event(),
      onMessage: {
        addListener: (next: typeof messageListener) => {
          messageListener = next
        }
      }
    },
    storage: {
      onChanged: event(),
      local: {
        get: async (keys: string | string[] | null) =>
          keys === null
            ? structuredClone(stored)
            : Object.fromEntries(
                (Array.isArray(keys) ? keys : [keys]).map(key => [
                  key,
                  structuredClone(stored[key])
                ])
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
      onAlarm: event(),
      get: vi.fn((_name: string, cb: (value?: unknown) => void) => cb(undefined)),
      create: vi.fn(),
      clear: vi.fn()
    },
    tabs: {
      create: vi.fn(async () => ({ id: 1 })),
      get: async (id: number) => ({ id, status: 'complete', url: PLATFORM_URLS[platform] }),
      remove: vi.fn(),
      onUpdated: event(),
      onRemoved: event(),
      sendMessage: async (_tabId: number, message: { type: string }) => {
        if (message.type === 'DETECT_PLATFORM') return { data: { platform } }
        if (message.type === 'FETCH_ALL_CONVERSATIONS') {
          return {
            data: [
              { id: 'a', platform, title: 'Synthetic a', url: `${PLATFORM_URLS[platform]}c/a` }
            ],
            meta: { source: 'api', complete: true }
          }
        }
        return {
          data: {
            id: 'a',
            platform,
            title: 'Synthetic a',
            url: `${PLATFORM_URLS[platform]}c/a`,
            source: 'api',
            sourceCompleteness: 'verified',
            messages: [
              { id: 'u', role: 'user', content: 'Question' },
              { id: 'r', role: 'assistant', content: 'Answer' }
            ]
          }
        }
      }
    },
    downloads: {
      download: vi.fn<DownloadFn>(async () => 7),
      search: vi.fn(async ({ id }: { id: number }) => [{ id, state: 'complete' }]),
      cancel: vi.fn(),
      onChanged: event(),
      onDeterminingFilename: event()
    }
  }
  vi.stubGlobal('chrome', api)
}

beforeEach(() => {
  vi.resetModules()
  vi.useFakeTimers()
  createObjectURL = vi.fn(() => {
    throw new Error('Blob URLs are unavailable in the MV3 service worker')
  })
  vi.stubGlobal(
    'URL',
    Object.assign(class extends URL {}, { createObjectURL, revokeObjectURL: vi.fn() })
  )
  buildChrome()
})

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('background download filename behavior', () => {
  it('does not register onDeterminingFilename, so requested filenames are never overridden', async () => {
    await import('../../src/background')
    await vi.advanceTimersByTimeAsync(0)

    expect(must(api.downloads.onDeterminingFilename).addListener).not.toHaveBeenCalled()
  })

  it('downloads scheduled Markdown through a data: URL and never creates a blob URL', async () => {
    await import('../../src/background')
    const response = await new Promise(resolve =>
      messageListener({ type: 'SCHEDULED_EXPORT_RUN' }, { id: 'test' }, resolve)
    )
    expect(response).toEqual({ data: true })
    await vi.advanceTimersByTimeAsync(15_000)

    expect(api.downloads.download).toHaveBeenCalledTimes(1)
    const request = api.downloads.download.mock.calls[0][0]
    expect(request.url).toMatch(/^data:text\/markdown/)
    expect(Buffer.from(request.url.split(',')[1], 'base64').toString()).toContain('Answer')
    expect(request.filename).toMatch(/\.md$/)
    expect(createObjectURL).not.toHaveBeenCalled()
  })
})

describe('install and update', () => {
  it('stores the default settings on first install', async () => {
    await import('../../src/background')
    installedListener({ reason: 'install' })
    await vi.advanceTimersByTimeAsync(0)
    expect(stored.settings).toEqual(DEFAULT_SETTINGS)
  })

  it('removes data left by retired features on update and keeps everything else', async () => {
    Object.assign(stored, {
      'conversation-old': { id: 'old' },
      conversationSnapshotKeys: ['conversation-old'],
      'recoveryDraftSlotV1:abc': {},
      'exportedIds-chatgpt': ['a']
    })
    await import('../../src/background')
    installedListener({ reason: 'update' })
    await vi.advanceTimersByTimeAsync(0)
    expect(stored['conversation-old']).toBeUndefined()
    expect(stored.conversationSnapshotKeys).toBeUndefined()
    expect(stored['recoveryDraftSlotV1:abc']).toBeUndefined()
    expect(stored['exportedIds-chatgpt']).toEqual(['a'])
    expect(api.alarms.clear).toHaveBeenCalledWith('cleanup-exports')
  })

  it('pauses ChatGPT for users of the retired recent mode and keeps other schedules', async () => {
    const schedule = {
      enabled: true,
      platforms: {
        chatgpt: { enabled: true, recentChangedOnly: true, recentMaxPerRun: 3, maxPerRun: 20 },
        claude: { enabled: true }
      }
    }
    stored.settings = {
      ...DEFAULT_SETTINGS,
      scheduledExport: schedule
    } as unknown as typeof stored.settings
    await import('../../src/background')
    installedListener({ reason: 'update' })
    await vi.advanceTimersByTimeAsync(0)
    const saved = must(stored.settings?.scheduledExport) as unknown as typeof schedule
    expect(saved.enabled).toBe(true)
    expect(saved.platforms.chatgpt).toEqual({ enabled: false, maxPerRun: 20 })
    expect(saved.platforms.claude).toEqual({ enabled: true })
  })
})
