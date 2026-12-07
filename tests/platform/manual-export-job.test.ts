import { beforeEach, it, expect, vi, type Mock } from 'vitest'
import { must, type ChromeApiMock, type DownloadFn, type StorageData } from '../helpers/chrome-mock'
let storage: StorageData
interface ManualJobApi extends ChromeApiMock {
  storage: {
    local: {
      get: (key: string) => Promise<StorageData>
      set: (values: StorageData) => Promise<void>
    }
  }
  downloads: NonNullable<ChromeApiMock['downloads']> & { search: Mock; cancel: Mock }
  tabs: { remove: Mock }
}
interface ManualJobRecord {
  status: string
  completedIds: string[]
  activeDownload?: { id: number }
}
const jobOf = (key: string) => storage[key] as ManualJobRecord
let api: ManualJobApi
beforeEach(() => {
  vi.resetModules()
  storage = {}
  api = {
    storage: {
      local: {
        get: async (key: string) => ({ [key]: storage[key] }),
        set: async (v: StorageData) => {
          Object.assign(storage, structuredClone(v))
        }
      }
    },
    runtime: { getManifest: () => ({ version: 'test' }) },
    tabs: { remove: vi.fn() },
    downloads: {
      download: vi.fn<DownloadFn>(async () => 7),
      search: vi.fn(async () => [{ state: 'complete' }]),
      cancel: vi.fn()
    }
  }
  vi.stubGlobal('chrome', api)
})
const item = {
  id: 'c',
  title: 'Synthetic',
  platform: 'chatgpt' as const,
  url: 'https://chatgpt.com/c/c'
}
it('retries a failed startup storage read when the user starts a job', async () => {
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  api.storage.local.get = vi
    .fn()
    .mockRejectedValueOnce(new Error('storage unavailable'))
    .mockImplementation(async (key: string) => ({ [key]: structuredClone(storage[key]) }))
  const record = vi.fn(async () => {})
  await expect(
    initializeManualJobs({
      record,
      read: async () => ({
        data: {
          ...item,
          source: 'api',
          sourceCompleteness: 'verified',
          messages: [{ id: 'a', role: 'assistant', content: 'answer' }]
        }
      })
    })
  ).rejects.toThrow('Could not restore background export state')
  await startManualJob([item], DEFAULT_SETTINGS)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(record).toHaveBeenCalledTimes(1)
})

it('retries failed restart reconciliation without losing the completed download', async () => {
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  storage[MANUAL_JOB_KEY] = {
    id: 'old',
    status: 'running',
    items: [item],
    settings: DEFAULT_SETTINGS,
    completedIds: [],
    failed: [],
    updatedAt: 0,
    activeDownload: { id: 7, item, filename: 'x.md' }
  }
  api.storage.local.get = async (key: string) => ({ [key]: structuredClone(storage[key]) })
  const record = vi
    .fn()
    .mockRejectedValueOnce(new Error('history unavailable'))
    .mockResolvedValue(undefined)
  await expect(initializeManualJobs({ record, read: vi.fn() })).rejects.toThrow(
    'Could not restore background export state'
  )
  expect(must(jobOf(MANUAL_JOB_KEY).activeDownload, 'activeDownload').id).toBe(7)
  await startManualJob([], DEFAULT_SETTINGS, true)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(jobOf(MANUAL_JOB_KEY).completedIds).toEqual(['c'])
  expect(api.downloads.download).not.toHaveBeenCalled()
})
it('finishes without a popup, snapshots settings, and records only completed downloads', async () => {
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const record = vi.fn(async () => {})
  await initializeManualJobs({
    record,
    read: async () => ({
      data: {
        ...item,
        source: 'api',
        sourceCompleteness: 'verified',
        messages: [{ id: 'a', role: 'assistant', content: 'answer' }]
      }
    })
  })
  await startManualJob([item], DEFAULT_SETTINGS)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(record).toHaveBeenCalledTimes(1)
  expect(jobOf(MANUAL_JOB_KEY).completedIds).toEqual(['c'])
  expect(api.downloads.download).toHaveBeenCalledTimes(1)
})
it('redacts share-copy filenames in background jobs without changing authoritative history IDs', async () => {
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const secret = 'sk-SYNTHETICREVIEWCREDENTIAL123456'
  const record = vi.fn(async () => {})
  await initializeManualJobs({
    record,
    read: async () => ({
      data: {
        ...item,
        title: `Title ${secret}`,
        source: 'api',
        sourceCompleteness: 'verified',
        messages: [{ id: 'a', role: 'assistant', content: 'answer' }]
      }
    })
  })
  await startManualJob([item], {
    ...DEFAULT_SETTINGS,
    safeShare: true,
    filenamePattern: '{title}-{id}'
  })
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(api.downloads.download.mock.calls[0][0].filename).not.toContain(secret)
  expect(record).toHaveBeenCalledWith(expect.objectContaining({ id: item.id }))
  expect(jobOf(MANUAL_JOB_KEY).completedIds).toEqual([item.id])
})
it('reconciles an already completed download on restart without downloading it again', async () => {
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  storage[MANUAL_JOB_KEY] = {
    id: 'old',
    status: 'running',
    items: [item],
    settings: DEFAULT_SETTINGS,
    completedIds: [],
    failed: [],
    updatedAt: 0,
    activeTabId: 9,
    activeDownload: { id: 7, item, filename: 'x.md' }
  }
  const record = vi.fn(async () => {})
  await initializeManualJobs({ record, read: vi.fn() })
  expect(jobOf(MANUAL_JOB_KEY).status).toBe('interrupted')
  expect(jobOf(MANUAL_JOB_KEY).completedIds).toEqual(['c'])
  expect(api.tabs.remove).toHaveBeenCalledWith(9)
  await startManualJob([], DEFAULT_SETTINGS, true)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(api.downloads.download).not.toHaveBeenCalled()
  expect(record).toHaveBeenCalledTimes(1)
})
it('records the browser-confirmed duplicate filename when reconciling a completed download', async () => {
  const { initializeManualJobs, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  storage[MANUAL_JOB_KEY] = {
    id: 'old',
    status: 'running',
    items: [item],
    settings: DEFAULT_SETTINGS,
    completedIds: [],
    failed: [],
    updatedAt: 0,
    activeDownload: { id: 7, item, filename: 'exports/x.md' }
  }
  api.downloads.search.mockResolvedValue([
    { id: 7, state: 'complete', filename: '/Users/synthetic/Downloads/exports/x (1).md' }
  ])
  const record = vi.fn(async () => {})
  await initializeManualJobs({ record, read: vi.fn() })
  expect(record).toHaveBeenCalledWith(
    expect.objectContaining({ filename: 'exports/x (1).md', id: 'c' })
  )
  expect(api.downloads.download).not.toHaveBeenCalled()
  expect(jobOf(MANUAL_JOB_KEY).completedIds).toEqual(['c'])
})

it('preserves a download that cannot be cancelled and blocks duplicate work until it completes', async () => {
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  storage[MANUAL_JOB_KEY] = {
    id: 'old',
    status: 'running',
    items: [item],
    settings: DEFAULT_SETTINGS,
    completedIds: [],
    failed: [],
    updatedAt: 0,
    activeDownload: { id: 7, item, filename: 'x.md' }
  }
  api.downloads.search.mockResolvedValue([{ state: 'in_progress' }])
  api.downloads.cancel.mockRejectedValue(new Error('Browser refused cancellation'))
  const record = vi.fn(async () => {})
  const read = vi.fn()
  await initializeManualJobs({ record, read })
  expect(must(jobOf(MANUAL_JOB_KEY).activeDownload, 'activeDownload').id).toBe(7)
  await expect(startManualJob([], DEFAULT_SETTINGS, true)).rejects.toThrow(
    'Previous download is still running'
  )
  await expect(startManualJob([item], DEFAULT_SETTINGS)).rejects.toThrow(
    'Previous download is still running'
  )
  expect(read).not.toHaveBeenCalled()
  expect(api.downloads.download).not.toHaveBeenCalled()
  api.downloads.search.mockResolvedValue([{ state: 'complete' }])
  await startManualJob([], DEFAULT_SETTINGS, true)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(jobOf(MANUAL_JOB_KEY).completedIds).toEqual(['c'])
  expect(record).toHaveBeenCalledTimes(1)
  expect(api.downloads.download).not.toHaveBeenCalled()
})
it('stops at the first provider throttle instead of failing every remaining conversation', async () => {
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const { PROVIDER_RATE_LIMITED_ERROR } = await import('../../src/core/provider-rate-limit')
  const items = ['a', 'b', 'c', 'd'].map(id => ({ ...item, id }))
  const read = vi.fn(async () => ({ error: PROVIDER_RATE_LIMITED_ERROR }))
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  await startManualJob(items, DEFAULT_SETTINGS)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('interrupted'))
  expect(read).toHaveBeenCalledTimes(1)
  expect(jobOf(MANUAL_JOB_KEY)).toMatchObject({
    completedIds: [],
    failed: [{ id: 'a', category: 'rate_limited' }]
  })
})
it('stops after five consecutive non-content failures and keeps earlier exports', async () => {
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(id => ({ ...item, id }))
  const read = vi.fn(async (target: { id: string }) =>
    target.id === 'a'
      ? {
          data: {
            ...item,
            id: 'a',
            source: 'api' as const,
            sourceCompleteness: 'verified' as const,
            messages: [{ id: 'm', role: 'assistant' as const, content: 'answer' }]
          }
        }
      : { error: 'Claude did not return a verifiably complete conversation.' }
  )
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  await startManualJob(items, DEFAULT_SETTINGS)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('interrupted'))
  expect(read).toHaveBeenCalledTimes(6)
  expect(jobOf(MANUAL_JOB_KEY).completedIds).toEqual(['a'])
})
