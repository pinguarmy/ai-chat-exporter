import { afterEach, beforeEach, it, expect, vi, type Mock } from 'vitest'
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
  alarms: { create: Mock; clear: Mock }
}
interface ManualJobRecord {
  status: string
  resumeAt?: number
  interruptReason?: string
  autoResumes?: number
  throttle?: Record<string, { intervalMs: number; throttleCount: number }>
  failed: Array<{ id: string; category: string }>
  completedIds: string[]
  activeDownload?: { id: number }
}
const jobOf = (key: string) => storage[key] as ManualJobRecord
let api: ManualJobApi
afterEach(() => {
  vi.useRealTimers()
})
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
    alarms: { create: vi.fn(async () => {}), clear: vi.fn(async () => true) },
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
const conversationFor = (id: string) => ({
  ...item,
  id,
  source: 'api' as const,
  sourceCompleteness: 'verified' as const,
  messages: [{ id: 'm', role: 'assistant' as const, content: 'answer' }]
})
const throttled = (retryAfterMs?: number) => ({
  error: 'AI_CHAT_EXPORTER_RATE_LIMITED',
  meta: retryAfterMs === undefined ? { rateLimited: true } : { rateLimited: true, retryAfterMs }
})
it('waits and retries the same conversation on a throttle instead of failing it', async () => {
  vi.useFakeTimers()
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const items = ['a', 'b', 'c'].map(id => ({ ...item, id }))
  const calls: string[] = []
  let throttleNext = true
  const read = vi.fn(async (target: { id: string }) => {
    calls.push(target.id)
    if (target.id === 'b' && throttleNext) {
      throttleNext = false
      return throttled()
    }
    return { data: conversationFor(target.id) }
  })
  const gets = vi.spyOn(api.storage.local, 'get')
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  const started = Date.now()
  await startManualJob(items, DEFAULT_SETTINGS)
  await vi.advanceTimersByTimeAsync(1000)
  expect(jobOf(MANUAL_JOB_KEY)).toMatchObject({
    status: 'waiting',
    completedIds: ['a'],
    failed: []
  })
  const waiting = jobOf(MANUAL_JOB_KEY)
  expect(waiting.resumeAt).toBeGreaterThanOrEqual(started + 30_000)
  expect(waiting.throttle?.chatgpt.throttleCount).toBe(1)
  expect(api.alarms.create).toHaveBeenCalledWith('manual-export-resume', { when: waiting.resumeAt })
  // The wait sleeps in short chunks and touches storage each time.
  const getsBeforeWait = gets.mock.calls.length
  await vi.advanceTimersByTimeAsync(41_000)
  expect(gets.mock.calls.length - getsBeforeWait).toBeGreaterThanOrEqual(2)
  await vi.advanceTimersByTimeAsync(60_000)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(calls).toEqual(['a', 'b', 'b', 'c'])
  expect(jobOf(MANUAL_JOB_KEY)).toMatchObject({ completedIds: ['a', 'b', 'c'], failed: [] })
  expect(api.alarms.clear).toHaveBeenCalledWith('manual-export-resume')
})
it('honours Retry-After when it exceeds the escalating back-off', async () => {
  vi.useFakeTimers()
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  let first = true
  const read = vi.fn(async () => {
    if (first) {
      first = false
      return throttled(300_000)
    }
    return { data: conversationFor('c') }
  })
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  const started = Date.now()
  await startManualJob([item], DEFAULT_SETTINGS)
  await vi.advanceTimersByTimeAsync(1000)
  expect(jobOf(MANUAL_JOB_KEY).status).toBe('waiting')
  expect(must(jobOf(MANUAL_JOB_KEY).resumeAt, 'resumeAt') - started).toBeGreaterThanOrEqual(300_000)
  await vi.advanceTimersByTimeAsync(299_000)
  expect(read).toHaveBeenCalledTimes(1)
  await vi.advanceTimersByTimeAsync(80_000)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(read).toHaveBeenCalledTimes(2)
})
it('paces every read through the throttle before it starts', async () => {
  vi.useFakeTimers()
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const starts: number[] = []
  const read = vi.fn(
    async (
      target: { id: string },
      _signal: AbortSignal,
      ctx: { beforeRequest: () => Promise<void> }
    ) => {
      await ctx.beforeRequest()
      starts.push(Date.now())
      return { data: conversationFor(target.id) }
    }
  )
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  await startManualJob(
    ['a', 'b', 'c'].map(id => ({ ...item, id })),
    DEFAULT_SETTINGS
  )
  await vi.advanceTimersByTimeAsync(10_000)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(starts).toHaveLength(3)
  expect(starts[1] - starts[0]).toBeGreaterThanOrEqual(1200)
  expect(starts[2] - starts[1]).toBeGreaterThanOrEqual(1200)
})
it('pauses as interrupted with resumeAt and leaves untried items untried when a wait is too long', async () => {
  vi.useFakeTimers()
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const items = ['a', 'b', 'c', 'd'].map(id => ({ ...item, id }))
  const read = vi.fn(async () => throttled(2 * 60 * 60_000))
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  const started = Date.now()
  await startManualJob(items, DEFAULT_SETTINGS)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('interrupted'))
  expect(read).toHaveBeenCalledTimes(1)
  const job = jobOf(MANUAL_JOB_KEY)
  expect(job).toMatchObject({ completedIds: [], failed: [], interruptReason: 'rate_limited' })
  expect(must(job.resumeAt, 'resumeAt') - started).toBeGreaterThanOrEqual(2 * 60 * 60_000)
  // The single automatic resume is scheduled once and kept after the run ends.
  expect(job.autoResumes).toBe(1)
  expect(api.alarms.create).toHaveBeenCalledTimes(1)
  expect(api.alarms.clear).toHaveBeenLastCalledWith('manual-export-resume')
  expect(api.alarms.create.mock.invocationCallOrder[0]).toBeGreaterThan(
    api.alarms.clear.mock.invocationCallOrder[0]
  )
})
it('pauses after too many consecutive throttles without failing the remaining items', async () => {
  vi.useFakeTimers()
  const { initializeManualJobs, startManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const read = vi.fn(async (_target: { id: string }) => throttled(1000))
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  await startManualJob(
    ['a', 'b'].map(id => ({ ...item, id })),
    DEFAULT_SETTINGS
  )
  await vi.advanceTimersByTimeAsync(4 * 60 * 60_000)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('interrupted'))
  expect(jobOf(MANUAL_JOB_KEY)).toMatchObject({ failed: [], interruptReason: 'rate_limited' })
  expect(read.mock.calls.every(([target]) => target.id === 'a')).toBe(true)
})
it('keeps a waiting job waiting after a worker restart and the alarm resumes it with restored throttle state', async () => {
  vi.useFakeTimers()
  const { initializeManualJobs, resumeManualJobFromAlarm, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const resumeAt = Date.now() + 120_000
  storage[MANUAL_JOB_KEY] = {
    id: 'old',
    status: 'waiting',
    resumeAt,
    waitingPlatform: 'chatgpt',
    items: [item],
    settings: DEFAULT_SETTINGS,
    completedIds: [],
    failed: [],
    updatedAt: 0,
    providerTabIds: [9],
    throttle: {
      chatgpt: {
        baseIntervalMs: 1200,
        intervalMs: 4800,
        nextAllowedAt: resumeAt,
        consecutiveThrottles: 1,
        successesSinceChange: 0,
        totalWaitMs: 30_000,
        throttleCount: 1
      }
    }
  }
  const read = vi.fn(
    async (
      target: { id: string },
      _signal: AbortSignal,
      ctx: { beforeRequest: () => Promise<void> }
    ) => {
      await ctx.beforeRequest()
      return { data: conversationFor(target.id) }
    }
  )
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  expect(jobOf(MANUAL_JOB_KEY).status).toBe('waiting')
  expect(api.tabs.remove).toHaveBeenCalledWith(9)
  expect(api.alarms.create).toHaveBeenCalledWith('manual-export-resume', { when: resumeAt })
  expect(read).not.toHaveBeenCalled()
  // An early alarm only re-arms itself.
  await resumeManualJobFromAlarm()
  expect(read).not.toHaveBeenCalled()
  await vi.advanceTimersByTimeAsync(121_000)
  await resumeManualJobFromAlarm()
  await vi.advanceTimersByTimeAsync(10_000)
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(read).toHaveBeenCalledTimes(1)
  expect(jobOf(MANUAL_JOB_KEY).throttle?.chatgpt.intervalMs).toBe(4800)
  expect(jobOf(MANUAL_JOB_KEY).throttle?.chatgpt.throttleCount).toBe(1)
})
it('resumes a waiting job at worker start when its resumeAt already passed', async () => {
  const { initializeManualJobs, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  storage[MANUAL_JOB_KEY] = {
    id: 'old',
    status: 'waiting',
    resumeAt: Date.now() - 1000,
    items: [item],
    settings: DEFAULT_SETTINGS,
    completedIds: [],
    failed: [],
    updatedAt: 0
  }
  const read = vi.fn(async () => ({ data: conversationFor('c') }))
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('done'))
  expect(read).toHaveBeenCalledTimes(1)
})
it('stop cancels a waiting job and clears the alarm', async () => {
  vi.useFakeTimers()
  const { initializeManualJobs, startManualJob, stopManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  const read = vi.fn(async () => throttled())
  await initializeManualJobs({ record: vi.fn(async () => {}), read })
  await startManualJob([item], DEFAULT_SETTINGS)
  await vi.advanceTimersByTimeAsync(1000)
  expect(jobOf(MANUAL_JOB_KEY).status).toBe('waiting')
  await stopManualJob()
  await vi.waitFor(() => expect(jobOf(MANUAL_JOB_KEY).status).toBe('cancelled'))
  expect(jobOf(MANUAL_JOB_KEY).resumeAt).toBeUndefined()
  expect(api.alarms.clear).toHaveBeenCalledWith('manual-export-resume')
})
it('stop cancels a waiting job that survived a worker restart', async () => {
  const { initializeManualJobs, stopManualJob, MANUAL_JOB_KEY } =
    await import('../../src/platform/manual-export-job')
  const { DEFAULT_SETTINGS } = await import('../../src/core/types')
  storage[MANUAL_JOB_KEY] = {
    id: 'old',
    status: 'waiting',
    resumeAt: Date.now() + 600_000,
    items: [item],
    settings: DEFAULT_SETTINGS,
    completedIds: [],
    failed: [],
    updatedAt: 0
  }
  await initializeManualJobs({ record: vi.fn(async () => {}), read: vi.fn() })
  expect(jobOf(MANUAL_JOB_KEY).status).toBe('waiting')
  await stopManualJob()
  expect(jobOf(MANUAL_JOB_KEY).status).toBe('cancelled')
  expect(api.alarms.clear).toHaveBeenCalledWith('manual-export-resume')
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
