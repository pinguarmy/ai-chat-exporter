// @vitest-environment jsdom
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { DEFAULT_SETTINGS } from '../../src/core/types'
import { getDefaultScheduledExportSettings } from '../../src/core/scheduled-export'
import {
  RECENT_CHATGPT_SCHEDULE_KEY,
  RECENT_CHATGPT_STAGING_FOLDER,
  recentChatGptVersionKey
} from '../../src/core/recent-chatgpt'
import {
  createStorageArea,
  type DownloadRequest,
  type ExtensionStorageState,
  type RuntimeMessageListener
} from '../helpers/chrome-mock'

const startedAt = Date.parse('2026-03-08T12:00:00Z')
// The recent window opens at local midnight of the day before the run, so take
// "yesterday" from startedAt's local date: in UTC+13/+14 that is 8 March, not 7.
const startedLocal = new Date(startedAt)
const yesterday = new Date(
  startedLocal.getFullYear(),
  startedLocal.getMonth(),
  startedLocal.getDate() - 1
).getTime()
const hour = 3_600_000
const id = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`
const mockListItem = (index: number, activity?: number) => ({
  id: id(index),
  title: 'Synthetic chat',
  create_time: '2025-01-01T00:00:00Z',
  update_time: activity === undefined ? undefined : new Date(activity).toISOString()
})
type MockListItem = ReturnType<typeof mockListItem>
type BrowserDownload = {
  id: number
  state: 'in_progress' | 'complete' | 'interrupted'
  filename: string
  exists?: boolean
}
type DownloadChange = (delta: chrome.downloads.DownloadDelta) => void

let storage: ExtensionStorageState
let schedule: ReturnType<typeof getDefaultScheduledExportSettings>
let items: MockListItem[]
let expectedTotal: number
let browserDownloads: BrowserDownload[]
let downloadCalls: DownloadRequest[]
let browserEvents: Set<DownloadChange>
let alarm: (alarm: { name: string }) => void
let providerListener: RuntimeMessageListener
let messageListener: RuntimeMessageListener
let openedTabs: string[]
let listReads: string[]
let detailReads: string[]
let detailStarts: number[]
let authReads: number
let listError: Response | undefined
let detailError: { id: string; response: Response } | undefined
let activityOverrides: Record<string, number>
let missingMessageTime: boolean
let missingIdentity: boolean
let brokenParentChain: boolean
let unverifiedIds: Set<string>
let completeImmediately: boolean
let providerReplies: unknown[]
let settingsReadFails: boolean

function detailResponse(chatId: string) {
  const item = items.find(item => item.id === chatId)
  if (!item?.update_time) throw new Error('Unexpected synthetic detail request')
  const detailTime = activityOverrides[chatId] ?? Date.parse(item.update_time)
  const citationMarker = '\uE200cite\uE202turn0search0\uE201'
  return Response.json({
    conversation_id: missingIdentity ? undefined : chatId,
    title: 'Synthetic title\ncontinued',
    create_time: 1_735_689_600,
    update_time: detailTime / 1000,
    current_node: 'answer',
    mapping: {
      root: { parent: null, children: ['question'] },
      question: {
        parent: brokenParentChain || unverifiedIds.has(chatId) ? 'missing' : 'root',
        children: ['answer'],
        message: {
          id: 'question',
          author: { role: 'user' },
          content: { parts: ['Synthetic question'] },
          create_time: detailTime / 1000 - 5
        }
      },
      answer: {
        parent: 'question',
        children: [],
        message: {
          id: 'answer',
          author: { role: 'assistant' },
          content: {
            parts: [
              'Synthetic answer ' +
                citationMarker +
                '\n\n```python\nprint(1)\n```\n\n' +
                'Synthetic credential: sk-0123456789abcdefghijkl\n\n' +
                '![Synthetic image](https://example.invalid/embedded-image)'
            ]
          },
          metadata: {
            content_references: [
              {
                matched_text: citationMarker,
                title: 'Synthetic cited source',
                type: 'web',
                url: 'https://docs.google.com/synthetic-private-source'
              }
            ]
          },
          create_time: missingMessageTime ? undefined : detailTime / 1000
        }
      }
    }
  })
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(startedAt)
  schedule = getDefaultScheduledExportSettings()
  schedule.enabled = true
  Object.assign(schedule.platforms.chatgpt, {
    recentChangedOnly: true,
    frequency: 'hourly',
    overwriteExistingFiles: true,
    maxPerRun: 50,
    maxConcurrentConversations: 3
  })
  schedule.requestDelayMs = 1000
  storage = {
    settings: {
      ...DEFAULT_SETTINGS,
      scheduledExport: schedule,
      locale: 'en',
      includeMetadata: false,
      showMessageTimestamps: false,
      includeCodeBlocks: false,
      includeImages: false,
      includeUploadedFiles: false,
      referenceExportMode: 'off',
      downloadFolder: 'custom',
      customFolderName: 'Legacy'
    },
    conversationSnapshotSweepDoneV2: true,
    'exportedIds-chatgpt': [id(1)]
  }
  browserDownloads = []
  downloadCalls = []
  openedTabs = []
  listReads = []
  detailReads = []
  detailStarts = []
  providerReplies = []
  settingsReadFails = false
  authReads = 0
  items = []
  expectedTotal = 0
  listError = undefined
  detailError = undefined
  activityOverrides = {}
  completeImmediately = true
  missingMessageTime = false
  missingIdentity = false
  brokenParentChain = false
  unverifiedIds = new Set()
  vi.stubGlobal(
    'fetch',
    vi.fn(async (rawUrl: string | URL) => {
      const url = new URL(rawUrl)
      if (url.pathname === '/catalogs/zh-CN.catalog') {
        return new Response(
          await readFile(resolve(__dirname, '../../src/core/i18n/generated/zh-CN.catalog'), 'utf8')
        )
      }
      if (url.pathname === '/api/auth/session') {
        authReads += 1
        return Response.json({ accessToken: 'synthetic-token' })
      }
      if (url.pathname === '/backend-api/conversations') {
        listReads.push(url.search)
        return listError || Response.json({ items, total: expectedTotal })
      }
      if (url.pathname.startsWith('/backend-api/conversation/')) {
        const chatId = url.pathname.split('/').at(-1)!
        detailReads.push(chatId)
        detailStarts.push(Date.now())
        return chatId === detailError?.id ? detailError.response : detailResponse(chatId)
      }
      throw new Error('Unexpected synthetic provider request')
    })
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

function downloadChanged(id: number, state: BrowserDownload['state']) {
  const download = browserDownloads[id - 1]
  download.state = state
  for (const callback of browserEvents) callback({ id, state: { current: state } })
}

async function startWorker() {
  const now = Date.now()
  vi.clearAllTimers()
  vi.setSystemTime(now)
  vi.resetModules()
  browserEvents = new Set()
  const event = { addListener: vi.fn(), removeListener: vi.fn() }
  const local = createStorageArea(storage, { clone: true })
  const runtime = {
    id: 'recent-test',
    onInstalled: event,
    onMessage: {
      addListener(next: RuntimeMessageListener) {
        messageListener = next
      }
    }
  }
  const api = {
    runtime,
    storage: {
      onChanged: event,
      local: {
        ...local,
        get: (keys?: string | string[] | null) => {
          if (settingsReadFails && (keys === 'settings' || keys?.includes('settings'))) {
            return Promise.reject(new Error('Synthetic settings storage read failure'))
          }
          return local.get(keys)
        }
      }
    },
    alarms: {
      onAlarm: {
        addListener(next: typeof alarm) {
          alarm = next
        }
      },
      get: (_: string, callback: (value?: unknown) => void) => callback(undefined),
      create: vi.fn(),
      clear: vi.fn()
    },
    tabs: {
      create: async ({ url }: { url: string }) => {
        openedTabs.push(url)
        return { id: 1 }
      },
      get: async () => ({ id: 1, status: 'complete', url: 'https://chatgpt.com/' }),
      remove: vi.fn(async () => undefined),
      onUpdated: event,
      sendMessage: (_: number, message: unknown) =>
        new Promise(resolve =>
          providerListener(message, { id: runtime.id }, reply => {
            providerReplies.push(reply)
            resolve(reply)
          })
        )
    },
    downloads: {
      download: async (options: DownloadRequest) => {
        downloadCalls.push(options)
        const id = browserDownloads.length + 1
        browserDownloads.push({
          id,
          state: completeImmediately ? 'complete' : 'in_progress',
          filename: `/tmp/synthetic-downloads/${options.filename}`
        })
        return id
      },
      search: async ({ id }: { id: number }) => browserDownloads.filter(file => file.id === id),
      cancel: async (id: number) => {
        if (browserDownloads[id - 1]?.state === 'in_progress') downloadChanged(id, 'interrupted')
      },
      onChanged: {
        addListener: (next: DownloadChange) => browserEvents.add(next),
        removeListener: (next: DownloadChange) => browserEvents.delete(next)
      }
    }
  }
  vi.stubGlobal('chrome', api)
  await import('../../src/contents/chatgpt-parser')
  providerListener = messageListener
  await import('../../src/background')
}

async function wake(elapsed = 0) {
  alarm({ name: 'scheduled-export-check' })
  await vi.advanceTimersByTimeAsync(elapsed)
}

it('reads one activity page, filters before the cap and waits for each complete file', async () => {
  items = [
    mockListItem(0, startedAt + 1),
    mockListItem(1, startedAt - 10),
    mockListItem(2, startedAt - 20),
    mockListItem(3, startedAt - 30),
    mockListItem(4, yesterday),
    mockListItem(5, yesterday),
    mockListItem(6, yesterday - 1),
    mockListItem(7)
  ]
  expectedTotal = 160
  storage[recentChatGptVersionKey(id(1))] = startedAt - 10
  completeImmediately = false
  await startWorker()

  await wake(1_000)
  expect(openedTabs).toEqual(['https://chatgpt.com/'])
  expect(listReads).toEqual(['?offset=0&limit=100&order=updated'])
  expect(detailReads).toEqual([id(2)])
  expect(storage[recentChatGptVersionKey(id(2))]).toBeUndefined()

  downloadChanged(1, 'complete')
  await vi.advanceTimersByTimeAsync(1_000)
  expect(detailReads).toEqual([id(2), id(3)])
  expect(storage[recentChatGptVersionKey(id(2))]).toBe(startedAt - 20)
  downloadChanged(2, 'complete')
  await vi.advanceTimersByTimeAsync(1_000)
  expect(detailReads).toEqual([id(2), id(3), id(4)])
  downloadChanged(3, 'complete')
  await vi.advanceTimersByTimeAsync(0)

  expect(storage.scheduledExportStatus).toMatchObject({
    lastRunExported: 3,
    lastRunFailed: 0,
    isRunning: false,
    recentChatGpt: { partialCoverage: true, pending: 1, unknownVersions: 4, upToDate: 1 }
  })
  expect(storage['exportedIds-chatgpt']).toEqual([id(1)])
  expect(downloadCalls[0]).toMatchObject({
    filename: `${RECENT_CHATGPT_STAGING_FOLDER}/${id(2)}-2026-03-08T11-59-59.980Z.md`,
    conflictAction: 'uniquify',
    saveAs: false
  })
  const markdown = Buffer.from(downloadCalls[0].url.split(',')[1], 'base64').toString()
  expect(markdown).toContain('Synthetic question')
  expect(markdown).toContain('Synthetic answer')
  expect(markdown).not.toMatch(
    /元数据|provider_updated_at|11:59:59|Synthetic cited source|synthetic-private-source|print\(1\)|embedded-image/
  )
  expect(JSON.stringify(providerReplies[1])).not.toMatch(/Synthetic chat|create_time|chatgpt\.com/)
  expect(JSON.stringify(providerReplies[2])).not.toMatch(/rawProviderPayload|"events"/)
  expect(JSON.stringify(storage)).not.toMatch(
    /Synthetic (chat|title|question|answer|credential)|synthetic-token/
  )
})

it('stages localized share copies without the provider ID, link or common credentials', async () => {
  items = [mockListItem(1, startedAt - 100)]
  Object.assign(storage.settings!, {
    safeShare: true,
    locale: 'zh-CN',
    includeMetadata: true,
    referenceExportMode: 'all-links'
  })
  await startWorker()
  await wake()
  await vi.waitFor(() => expect(storage.scheduledExportStatus?.lastRunExported).toBe(1))

  const [{ url, filename }] = downloadCalls
  const markdown = Buffer.from(url.split(',')[1], 'base64').toString()
  expect(markdown).toContain('# Synthetic title continued\n\n## 元数据')
  expect(markdown).toContain('已通过服务商结构验证')
  expect(markdown).toContain('- **provider_updated_at:** 2026-03-08T11:59:59.900Z')
  expect(markdown).toContain('分享前请检查姓名')
  expect(markdown).toContain('Synthetic credential: [REDACTED]')
  expect(markdown).not.toMatch(/sk-0123456789abcdefghijkl|synthetic-private-source|chatgpt\.com/)
  expect(filename).not.toContain(id(1))
  expect(storage[recentChatGptVersionKey(id(1))]).toBe(startedAt - 100)
})

it('stops after opt-out while a download completes and never starts the next detail', async () => {
  items = [mockListItem(1, startedAt - 100), mockListItem(2, startedAt - 200)]
  completeImmediately = false
  await startWorker()
  await wake()
  expect(detailReads).toEqual([id(1)])
  const { persistSettingsPatch } = await import('../../src/platform/settings-store')
  await persistSettingsPatch({
    scheduledExport: { platforms: { chatgpt: { recentChangedOnly: false } } }
  })
  downloadChanged(1, 'complete')
  await vi.advanceTimersByTimeAsync(2_000)
  expect(detailReads).toEqual([id(1)])
  expect(storage[recentChatGptVersionKey(id(1))]).toBe(startedAt - 100)
  expect(storage.scheduledExportStatus?.recentChatGpt?.pending).toBe(1)
})

it('stops the run when it cannot read privacy settings before another detail', async () => {
  items = [mockListItem(1, startedAt - 100), mockListItem(2, startedAt - 200)]
  await startWorker()
  await wake()
  expect(downloadCalls).toHaveLength(1)
  settingsReadFails = true
  await vi.advanceTimersByTimeAsync(2_000)
  expect(detailReads).toEqual([id(1)])
  expect(storage.scheduledExportStatus?.platformStatuses?.chatgpt?.state).toBe('error')
})

it('honors a recent limit above three and the shared budget and request delay', async () => {
  items = Array.from({ length: 10 }, (_, index) => mockListItem(index + 1, startedAt - index - 1))
  schedule.platforms.chatgpt.recentMaxPerRun = 8
  schedule.platforms.chatgpt.maxPerRun = 2
  schedule.maxTotalPerRun = 5
  schedule.requestDelayMs = 4000
  await startWorker()

  await wake(4 * 4000 - 1)
  expect(detailReads).toEqual([id(1), id(2), id(3), id(4)])
  await vi.advanceTimersByTimeAsync(4001)
  expect(detailReads).toEqual([id(1), id(2), id(3), id(4), id(5)])
  expect(detailStarts.map(time => time - startedAt)).toEqual([0, 4000, 8000, 12000, 16000])
  expect(listReads).toEqual(['?offset=0&limit=100&order=updated'])
  expect(storage.scheduledExportStatus?.lastRunExported).toBe(5)
})

it('clamps a large persisted limit to 100 and never reads beyond the first page', async () => {
  items = Array.from({ length: 105 }, (_, index) => mockListItem(index + 1, startedAt - index - 1))
  expectedTotal = items.length
  schedule.platforms.chatgpt.recentMaxPerRun = 900
  schedule.maxTotalPerRun = 200
  await startWorker()

  await wake(100_000)
  expect(detailReads).toEqual(items.slice(0, 100).map(item => item.id))
  expect(listReads).toEqual(['?offset=0&limit=100&order=updated'])
  expect(downloadCalls).toHaveLength(100)
  expect(storage.scheduledExportStatus?.lastRunExported).toBe(100)
  expect(storage.scheduledExportStatus?.recentChatGpt?.partialCoverage).toBe(true)
})

it('stops a large run at a provider limit and retains the minimum request spacing and wait', async () => {
  items = Array.from({ length: 75 }, (_, index) => mockListItem(index + 1, startedAt - index - 1))
  expectedTotal = items.length
  schedule.platforms.chatgpt.recentMaxPerRun = 100
  schedule.requestDelayMs = 0
  detailError = {
    id: id(4),
    response: new Response(null, { status: 429, headers: { 'Retry-After': '7200' } })
  }
  await startWorker()

  await wake(10_000)
  expect(detailReads).toEqual([id(1), id(2), id(3), id(4)])
  expect(detailStarts.map(time => time - startedAt)).toEqual([0, 1000, 2000, 3000])
  expect(downloadCalls).toHaveLength(3)
  expect(storage.scheduledExportStatus?.recentChatGpt).toMatchObject({ pending: 71 })
  expect(storage[RECENT_CHATGPT_SCHEDULE_KEY]).toMatchObject({
    retryAfterUntil: startedAt + 3000 + 2 * hour
  })
  await startWorker()
  vi.setSystemTime(startedAt + hour)
  await wake()
  expect(listReads).toHaveLength(1)
  expect(detailReads).toHaveLength(4)
})

it('stops 100 incomplete candidates after three and defers those attempts to a later slot', async () => {
  items = Array.from({ length: 100 }, (_, index) => mockListItem(index + 1, startedAt - index - 1))
  schedule.platforms.chatgpt.recentMaxPerRun = 100
  schedule.maxTotalPerRun = 200
  unverifiedIds = new Set(items.map(item => item.id))
  await startWorker()

  await wake(10_000)
  expect(detailReads).toEqual([id(1), id(2), id(3)])
  expect(downloadCalls).toHaveLength(0)
  expect(storage.scheduledExportStatus).toMatchObject({
    isRunning: false,
    lastRunFailureBreakdown: { detail_incomplete: 3 },
    recentChatGpt: { pending: 97, stoppedAfterConsecutiveFailures: true }
  })
  await startWorker()
  await wake()
  expect(listReads).toHaveLength(1)
  expect(detailReads).toHaveLength(3)

  vi.setSystemTime(startedAt + hour)
  await wake(10_000)
  expect(detailReads.slice(3)).toEqual([id(4), id(5), id(6)])
})

it('counts different item failures together and resets the count after a recorded file', async () => {
  items = Array.from({ length: 7 }, (_, index) => mockListItem(index + 1, startedAt - index - 1))
  schedule.platforms.chatgpt.recentMaxPerRun = 100
  detailError = { id: id(1), response: new Response(null, { status: 404 }) }
  unverifiedIds = new Set([id(2), id(4), id(6)])
  completeImmediately = false
  await startWorker()
  const markdown = await import('../../src/core/export-markdown')
  const render = markdown.conversationToMarkdown
  const serialize = vi
    .spyOn(markdown, 'conversationToMarkdown')
    .mockImplementation((conversation, options) => {
      if (conversation.id === id(5))
        throw new Error('Synthetic serialization failure for this chat')
      return render(conversation, options)
    })

  try {
    await wake(10_000)
    expect(detailReads).toEqual([id(1), id(2), id(3)])
    expect(storage[recentChatGptVersionKey(id(3))]).toBeUndefined()
    downloadChanged(1, 'complete')
    await vi.advanceTimersByTimeAsync(10_000)
    expect(detailReads).toEqual([id(1), id(2), id(3), id(4), id(5), id(6)])
    expect(downloadCalls).toHaveLength(1)
    expect(storage[recentChatGptVersionKey(id(3))]).toBe(startedAt - 3)
    expect(storage.scheduledExportStatus).toMatchObject({
      lastRunExported: 1,
      lastRunFailureBreakdown: {
        detail_unavailable: 1,
        detail_incomplete: 3,
        serialization_failed: 1
      },
      recentChatGpt: { pending: 1, stoppedAfterConsecutiveFailures: true }
    })
  } finally {
    serialize.mockRestore()
  }
})

it.each([1, 2])(
  'keeps an older effective recent limit of %i through a due alarm',
  async legacyLimit => {
    items = Array.from({ length: 4 }, (_, index) => mockListItem(index + 1, startedAt - index - 1))
    delete schedule.platforms.chatgpt.recentMaxPerRun
    schedule.platforms.chatgpt.maxPerRun = legacyLimit
    await startWorker()

    await wake(4_000)
    expect(detailReads).toEqual(items.slice(0, legacyLimit).map(item => item.id))
    expect(downloadCalls).toHaveLength(legacyLimit)
    expect(
      storage.scheduledExportStatus?.recentChatGpt?.stoppedAfterConsecutiveFailures
    ).toBeUndefined()
  }
)

it('uses the completed version across due slots and stages the same ID again when changed', async () => {
  items = [mockListItem(1, yesterday + hour)]
  await startWorker()
  await wake()
  expect(downloadCalls).toHaveLength(1)
  await wake()
  expect(listReads).toHaveLength(1)

  await startWorker()
  await wake()
  expect(listReads).toHaveLength(1)

  vi.setSystemTime(startedAt + hour)
  await wake()
  expect(listReads).toHaveLength(2)
  expect(detailReads).toEqual([id(1)])
  expect(storage.scheduledExportStatus?.recentChatGpt?.upToDate).toBe(1)

  const changedAt = startedAt + hour + 10
  items = [mockListItem(1, changedAt)]
  vi.setSystemTime(startedAt + 2 * hour)
  await wake()
  expect(detailReads).toEqual([id(1), id(1)])
  expect(storage[recentChatGptVersionKey(id(1))]).toBe(changedAt)
  expect(downloadCalls[1].filename).not.toBe(downloadCalls[0].filename)
})

it('consumes an empty slot and never reads ChatGPT from the manual scheduled button', async () => {
  await startWorker()
  await new Promise(resolve =>
    messageListener({ type: 'SCHEDULED_EXPORT_RUN' }, { id: 'recent-test' }, resolve)
  )
  await vi.advanceTimersByTimeAsync(0)
  expect(listReads).toHaveLength(0)

  await wake()
  expect(listReads).toHaveLength(1)
  expect(detailReads).toHaveLength(0)
  expect(storage[RECENT_CHATGPT_SCHEDULE_KEY]).toEqual({ lastAttemptAt: startedAt })
  expect(storage.scheduledExportStatus?.recentChatGpt).toMatchObject({
    partialCoverage: false,
    pending: 0
  })
  await startWorker()
  await wake()
  expect(openedTabs).toHaveLength(1)

  schedule.enabled = false
  vi.setSystemTime(startedAt + hour)
  await wake()
  expect(listReads).toHaveLength(1)
})

it.each(['list', 'detail'] as const)(
  'stops at a restriction in the %s and observes Retry-After across restarts',
  async location => {
    items = [
      mockListItem(1, startedAt - 100),
      mockListItem(2, startedAt - 200),
      mockListItem(3, startedAt - 300)
    ]
    const restricted = new Response(null, { status: 429, headers: { 'Retry-After': '7200' } })
    if (location === 'list') listError = restricted
    else detailError = { id: id(2), response: restricted }
    await startWorker()
    await wake(1_000)

    expect(listReads).toHaveLength(1)
    expect(detailReads).toEqual(location === 'detail' ? [id(1), id(2)] : [])
    expect(downloadCalls).toHaveLength(location === 'detail' ? 1 : 0)
    const retryAfterUntil = startedAt + 2 * hour + (location === 'detail' ? 1_000 : 0)
    expect(storage[RECENT_CHATGPT_SCHEDULE_KEY]).toEqual({
      lastAttemptAt: startedAt,
      retryAfterUntil
    })
    expect(storage.scheduledExportStatus).toMatchObject({
      lastRunFailureBreakdown: { rate_limited: 1 },
      platformStatuses: { chatgpt: { state: 'rate_limited' } },
      recentChatGpt: { retryAfterUntil }
    })
    await wake()
    await startWorker()
    await wake()
    vi.setSystemTime(retryAfterUntil - 1)
    await wake()
    expect(openedTabs).toEqual(['https://chatgpt.com/'])
    expect(authReads).toBe(1)

    listError = undefined
    detailError = undefined
    vi.setSystemTime(retryAfterUntil)
    await wake(3_000)
    expect(listReads).toHaveLength(2)
    expect(openedTabs).toEqual(['https://chatgpt.com/', 'https://chatgpt.com/'])
  }
)

it.each([404, 410])(
  'continues after an explicit detail %s within the request cap',
  async status => {
    items = Array.from({ length: 5 }, (_, index) => mockListItem(index + 1, startedAt - index - 1))
    detailError = { id: id(1), response: new Response(null, { status }) }
    unverifiedIds.add(id(2))
    await startWorker()
    await wake(3_000)

    expect(detailReads).toEqual([id(1), id(2), id(3)])
    expect(downloadCalls).toHaveLength(1)
    expect(storage.scheduledExportStatus).toMatchObject({
      lastRunFailureBreakdown: { detail_unavailable: 1, detail_incomplete: 1 },
      recentChatGpt: { pending: 2 }
    })
  }
)

it.each([
  ['server error', () => new Response(null, { status: 500 })],
  ['invalid JSON', () => new Response('{', { status: 200 })],
  ['invalid payload', () => Response.json({ id: id(1) })]
] as const)('stops at a detail %s without another request', async (_type, response) => {
  items = [mockListItem(1, startedAt - 100), mockListItem(2, startedAt - 200)]
  detailError = { id: id(1), response: response() }
  await startWorker()
  await wake(2_000)

  expect(detailReads).toEqual([id(1)])
  expect(openedTabs).toEqual(['https://chatgpt.com/'])
  expect(downloadCalls).toHaveLength(0)
  expect(storage.scheduledExportStatus?.lastRunFailureBreakdown).toEqual({ detail_unavailable: 1 })
})

it('defers known rejected versions behind untried versions at the next due slot after restart', async () => {
  items = Array.from({ length: 6 }, (_, index) => mockListItem(index + 1, startedAt - index - 1))
  unverifiedIds = new Set([id(1), id(2), id(3)])
  await startWorker()
  await wake(3_000)

  expect(detailReads).toEqual([id(1), id(2), id(3)])
  expect(downloadCalls).toHaveLength(0)
  await startWorker()
  await wake()
  expect(detailReads).toHaveLength(3)

  vi.setSystemTime(startedAt + hour)
  await wake(3_000)
  expect(detailReads.slice(3)).toEqual([id(4), id(5), id(6)])
  expect(downloadCalls).toHaveLength(3)

  vi.setSystemTime(startedAt + 3 * 24 * hour)
  await wake()
  expect(detailReads).toHaveLength(6)
  expect(storage[RECENT_CHATGPT_SCHEDULE_KEY]).toEqual({
    lastAttemptAt: startedAt + 3 * 24 * hour
  })
})

it('honors Retry-After even for an explicitly unavailable item after turning recent mode off', async () => {
  items = [mockListItem(1, startedAt - 100), mockListItem(2, startedAt - 200)]
  detailError = {
    id: id(1),
    response: new Response(null, { status: 404, headers: { 'Retry-After': '7200' } })
  }
  await startWorker()
  await wake(2_000)
  expect(detailReads).toEqual([id(1)])
  expect(storage.scheduledExportStatus?.lastRunFailureBreakdown).toEqual({ rate_limited: 1 })

  Object.assign(schedule.platforms.chatgpt, { recentChangedOnly: false, enabled: false })
  await startWorker()
  vi.setSystemTime(startedAt + hour)
  await wake()
  expect(openedTabs).toHaveLength(1)

  // An explicit legacy re-enable or manual scheduled run also respects this wait.
  schedule.platforms.chatgpt.enabled = true
  await wake()
  await new Promise(resolve =>
    messageListener({ type: 'SCHEDULED_EXPORT_RUN' }, { id: 'recent-test' }, resolve)
  )
  await vi.advanceTimersByTimeAsync(0)
  expect(openedTabs).toHaveLength(1)
  expect(storage[RECENT_CHATGPT_SCHEDULE_KEY]).toMatchObject({
    retryAfterUntil: startedAt + 2 * hour
  })

  schedule.platforms.chatgpt.recentChangedOnly = true
  vi.setSystemTime(startedAt + 2 * hour)
  detailError = undefined
  await wake(2_000)
  expect(detailReads).toEqual([id(1), id(1), id(2)])
})

it('backs off without Retry-After, even after restarting in a short custom schedule', async () => {
  items = [mockListItem(1, startedAt - 100), mockListItem(2, startedAt - 200)]
  Object.assign(schedule.platforms.chatgpt, { frequency: 'custom', intervalMinutes: 1 })
  detailError = { id: id(1), response: new Response(null, { status: 429 }) }
  await startWorker()
  await wake()
  expect(detailReads).toEqual([id(1)])
  expect(storage[RECENT_CHATGPT_SCHEDULE_KEY]).toMatchObject({
    retryAfterUntil: startedAt + 900_000
  })

  await startWorker()
  vi.setSystemTime(startedAt + 60_000)
  await wake()
  expect(openedTabs).toHaveLength(1)

  detailError = undefined
  vi.setSystemTime(startedAt + 900_000)
  await wake(2_000)
  expect(detailReads).toEqual([id(1), id(1), id(2)])
})

it('keeps archive-once as the default and saves to standard history', async () => {
  delete schedule.platforms.chatgpt.recentChangedOnly
  items = [mockListItem(1, startedAt - 100), mockListItem(2, startedAt - 200)]
  expectedTotal = items.length
  await startWorker()
  await wake(2_000)
  expect(detailReads).toEqual([id(2)])
  expect(downloadCalls[0].filename).not.toContain(RECENT_CHATGPT_STAGING_FOLDER)
  expect(storage['exportedIds-chatgpt']).toEqual([id(1), id(2)])
  expect(storage[recentChatGptVersionKey(id(2))]).toBeUndefined()
})

it('stops on authentication restriction without refreshing the token or opening a fallback page', async () => {
  items = [mockListItem(1, startedAt - 100), mockListItem(2, startedAt - 200)]
  detailError = { id: id(1), response: new Response(null, { status: 401 }) }
  await startWorker()
  await wake(2_000)
  expect(detailReads).toEqual([id(1)])
  expect(authReads).toBe(1)
  expect(openedTabs).toEqual(['https://chatgpt.com/'])
  expect(storage.scheduledExportStatus?.lastRunFailureBreakdown).toEqual({
    authentication_required: 1
  })
})

it.each(['unverified', 'stale detail', 'updated after wake'] as const)(
  'keeps %s detail out of staging',
  async problem => {
    items = [mockListItem(1, startedAt - 100)]
    if (problem === 'unverified') brokenParentChain = true
    if (problem === 'stale detail') activityOverrides[id(1)] = startedAt - 101
    if (problem === 'updated after wake') activityOverrides[id(1)] = startedAt + 1
    await startWorker()
    await wake()
    expect(detailReads).toEqual([id(1)])
    expect(downloadCalls).toHaveLength(0)
    expect(storage.scheduledExportStatus?.lastRunFailureBreakdown).toEqual({ detail_incomplete: 1 })
  }
)

it('keeps a structurally verified transcript when a message has no timestamp', async () => {
  items = [mockListItem(1, startedAt - 100)]
  missingMessageTime = true
  storage.settings!.locale = 'en'
  storage.settings!.includeMetadata = true
  await startWorker()
  await wake()
  const markdown = Buffer.from(downloadCalls[0].url.split(',')[1], 'base64').toString()
  expect(markdown).toContain('- **message_timestamp_coverage:** 1/2')
  expect(markdown).toContain('Synthetic answer')
  expect(storage[recentChatGptVersionKey(id(1))]).toBe(startedAt - 100)
})

it('requires a provider conversation ID in the detail response', async () => {
  items = [mockListItem(1, startedAt - 100)]
  missingIdentity = true
  await startWorker()
  await wake()
  expect(detailReads).toEqual([id(1)])
  expect(downloadCalls).toHaveLength(0)
  expect(storage.scheduledExportStatus?.lastRunFailureBreakdown).toEqual({ detail_unavailable: 1 })
})

it('preserves the saved version after interruption and reconciles a completed file on restart', async () => {
  items = [mockListItem(1, startedAt - 100)]
  storage[recentChatGptVersionKey(id(1))] = startedAt - 1000
  completeImmediately = false
  await startWorker()
  await wake()
  downloadChanged(1, 'interrupted')
  await vi.advanceTimersByTimeAsync(0)
  expect(storage[recentChatGptVersionKey(id(1))]).toBe(startedAt - 1000)
  expect(storage.scheduledExportStatus?.lastRunFailureBreakdown).toEqual({
    download_interrupted: 1
  })
  vi.setSystemTime(startedAt + hour)
  await wake()
  expect(downloadCalls).toHaveLength(2)
  expect(storage[recentChatGptVersionKey(id(1))]).toBe(startedAt - 1000)

  await startWorker()
  browserDownloads[1].filename = browserDownloads[1].filename.replace(/\.md$/, ' (1).md')
  downloadChanged(2, 'complete')
  await vi.advanceTimersByTimeAsync(0)
  expect(storage[recentChatGptVersionKey(id(1))]).toBe(startedAt - 100)
  await wake()
  expect(detailReads).toHaveLength(2)
  expect(storage['scheduledExport-pendingDownloads']).toEqual({})
})

it('defers a deterministically unserializable version without trying another beyond the cap', async () => {
  items = Array.from({ length: 4 }, (_, index) => mockListItem(index + 1, startedAt - index - 1))
  await startWorker()
  const markdown = await import('../../src/core/export-markdown')
  const render = markdown.conversationToMarkdown
  const serialize = vi
    .spyOn(markdown, 'conversationToMarkdown')
    .mockImplementation((conversation, options) => {
      if (conversation.id === id(1))
        throw new Error('Synthetic serialization failure for this chat')
      return render(conversation, options)
    })

  await wake(3_000)
  expect(detailReads).toEqual([id(1), id(2), id(3)])
  expect(downloadCalls).toHaveLength(2)
  expect(storage.scheduledExportStatus?.lastRunFailureBreakdown).toEqual({
    serialization_failed: 1
  })

  vi.setSystemTime(startedAt + hour)
  await wake(2_000)
  expect(detailReads.slice(3)).toEqual([id(4), id(1)])
  expect(storage[recentChatGptVersionKey(id(1))]).toBeUndefined()
  expect(storage[recentChatGptVersionKey(id(4))]).toBe(startedAt - 4)
  serialize.mockRestore()
})

it.each([
  '/tmp/synthetic-downloads/Legacy/chat.md',
  `/tmp/synthetic-downloads/${RECENT_CHATGPT_STAGING_FOLDER}/other.md`
])('halts on an unexpected download path (%s) and defers that version', async actualPath => {
  items = [mockListItem(1, startedAt - 100), mockListItem(2, startedAt - 200)]
  completeImmediately = false
  await startWorker()
  await wake()
  browserDownloads[0].filename = actualPath
  downloadChanged(1, 'complete')
  await vi.advanceTimersByTimeAsync(2_000)
  expect(detailReads).toEqual([id(1)])
  expect(storage[recentChatGptVersionKey(id(1))]).toBeUndefined()
  expect(storage.scheduledExportStatus?.lastRunFailureBreakdown).toEqual({
    history_write_failed: 1
  })

  await startWorker()
  vi.setSystemTime(startedAt + hour)
  await wake()
  expect(detailReads).toEqual([id(1), id(2)])
  downloadChanged(2, 'complete')
  await vi.advanceTimersByTimeAsync(1_000)
  expect(detailReads).toEqual([id(1), id(2), id(1)])
  expect(storage[recentChatGptVersionKey(id(2))]).toBe(startedAt - 200)
  expect(storage[recentChatGptVersionKey(id(1))]).toBeUndefined()
})
