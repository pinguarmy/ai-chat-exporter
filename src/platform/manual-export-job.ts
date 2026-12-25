import type {
  Conversation,
  BackgroundListItem,
  ExportablePlatform,
  ExtensionSettings,
  ExportOptions,
  ExportedConversationRecord
} from '../core/types'
import { mergeExtensionSettings } from '../core/types'
import { diagnoseExport } from '../core/export-archive'
import { downloadBackgroundPayload, resolveDownloadedFilename } from './download-completion'
import { isConversationExportable } from '../core/conversation-integrity'
import { categorizeBulkError } from '../core/bulk-retry'
import {
  BULK_CONSECUTIVE_FAILURE_LIMIT,
  rateLimitedResponse,
  readRateLimit
} from '../core/provider-rate-limit'
import {
  AdaptiveThrottle,
  BACKGROUND_THROTTLE_LIMITS,
  restoreThrottleState
} from '../core/adaptive-throttle'
import { delay } from '../core/scheduled-export'
import { isExportCancelledError, throwIfExportCancelled } from '../core/export-cancel'
import { prepareExportAssets } from './asset-resolution'
import { resolveBackgroundAssetHere } from './image-host-access'
import {
  MANUAL_JOB_KEY,
  MANUAL_RESUME_ALARM,
  buildManualExportPayload,
  type ManualExportJob
} from '../core/manual-export-job'

export { MANUAL_JOB_KEY }
export type { ManualExportJob }
/** What a provider read may call back into: tab bookkeeping and pacing. */
export interface ManualReadContext {
  /** The transient per-conversation fallback tab (cleared with `undefined`). */
  onTab: (id?: number) => Promise<void>
  /** Tabs the job opened itself, persisted so a worker restart can close them. */
  onOwnedTabs: (ids: number[]) => Promise<void>
  /** Must be awaited before EVERY provider request so the job paces itself. */
  beforeRequest: () => Promise<void>
}
interface JobDependencies {
  read: (
    item: BackgroundListItem,
    signal: AbortSignal,
    context: ManualReadContext
  ) => Promise<{ data?: Conversation; error?: string; meta?: unknown }>
  record: (record: ExportedConversationRecord) => Promise<void>
  /** Close any tab the job opened; called whenever a run ends. */
  release?: () => Promise<void>
}
/** A wait sleeps in chunks this long and touches storage so the MV3 worker stays alive. */
export const KEEPALIVE_CHUNK_MS = 20_000
const setResumeAlarm = async (at: number) => {
  try {
    await chrome.alarms?.create(MANUAL_RESUME_ALARM, { when: Math.max(at, Date.now() + 1000) })
  } catch {
    /* best-effort: the in-memory wait still resumes while the worker lives */
  }
}
const clearResumeAlarm = async () => {
  try {
    await chrome.alarms?.clear(MANUAL_RESUME_ALARM)
  } catch {
    /* nothing to clear */
  }
}
let controller: AbortController | null = null
let starting: Promise<unknown> = Promise.resolve()
let initialized: Promise<void> | undefined
let dependencies: JobDependencies
const save = async (job: ManualExportJob) => {
  job.updatedAt = Date.now()
  await chrome.storage.local.set({ [MANUAL_JOB_KEY]: job })
}
const read = async (): Promise<ManualExportJob | undefined> =>
  (await chrome.storage.local.get<Record<string, ManualExportJob | undefined>>(MANUAL_JOB_KEY))[
    MANUAL_JOB_KEY
  ]

/** Reconcile persisted browser resources when MV3 restarts; never pretend the old JS queue survived. */
export function initializeManualJobs(deps: JobDependencies): Promise<void> {
  dependencies = deps
  return ensureInitialized().then(() => resumeManualJobFromAlarm())
}

function ensureInitialized(): Promise<void> {
  if (!initialized) {
    initialized = read()
      .then(reconcileInterruptedJob)
      .catch(() => {
        initialized = undefined
        throw new Error('Could not restore background export state. Please retry.')
      })
  }
  return initialized
}

async function reconcileInterruptedJob(job: ManualExportJob | undefined): Promise<void> {
  if (!job || (!job.activeDownload && job.status !== 'running' && job.status !== 'waiting')) return
  const keepWaiting = job.status === 'waiting'
  for (const tabId of [job.activeTabId, ...(job.providerTabIds || [])]) {
    if (!tabId) continue
    try {
      await chrome.tabs.remove(tabId)
    } catch {
      /* best-effort cleanup; the tab may already be closed */
    }
  }
  job.activeTabId = undefined
  job.providerTabIds = undefined
  if (job.activeDownload) {
    const active = job.activeDownload
    let [download] = await chrome.downloads.search({ id: active.id })
    if (download?.state === 'in_progress') {
      try {
        await chrome.downloads.cancel(active.id)
      } catch {
        /* best-effort cleanup; the download may already have finished */
      }
      ;[download] = await chrome.downloads.search({ id: active.id })
    }
    if (download?.state === 'in_progress') {
      job.status = 'interrupted'
      await save(job)
      return
    }
    if (download?.state === 'complete') {
      // The persisted name was requested before completion; the browser may
      // have renamed a duplicate, so confirm the actual name from the item.
      const actualFilename = await resolveDownloadedFilename(active.id, active.filename)
      await dependencies.record({
        id: active.item.id,
        title: active.item.title,
        platform: active.item.platform,
        filename: actualFilename,
        exportedAt: Date.now(),
        ...(active.item.updatedAt ? { sourceUpdatedAt: active.item.updatedAt } : {})
      })
      if (!job.completedIds.includes(active.item.id)) job.completedIds.push(active.item.id)
    }
  }
  job.activeDownload = undefined
  if (keepWaiting && job.resumeAt) {
    // A worker restart must not turn a rate-limit wait into a manual chore:
    // keep waiting and make sure an alarm will continue it.
    job.status = 'waiting'
    await save(job)
    await setResumeAlarm(job.resumeAt)
    return
  }
  job.status = 'interrupted'
  await save(job)
}

/**
 * Continue a rate-limit wait (or the single automatic resume of a pause) once
 * its time has come. Called from the resume alarm and at worker start; a no-op
 * while a run is alive in this worker (its own loop wakes itself).
 */
export async function resumeManualJobFromAlarm(): Promise<void> {
  try {
    await ensureInitialized()
    if (controller || !dependencies) return
    const job = await read()
    if (!job) return
    const waiting = job.status === 'waiting'
    const paused =
      job.status === 'interrupted' &&
      job.interruptReason === 'rate_limited' &&
      job.autoResumes === 1
    if (!waiting && !paused) return
    if (job.resumeAt && job.resumeAt > Date.now()) {
      await setResumeAlarm(job.resumeAt)
      return
    }
    await startManualJob([], job.settings, true)
  } catch {
    /* the popup's Resume remaining stays available */
  }
}

export async function startManualJob(
  items: BackgroundListItem[],
  settings: ExtensionSettings,
  resume = false
): Promise<ManualExportJob> {
  const start = starting
    .catch(() => undefined)
    .then(async () => {
      await ensureInitialized()
      if (controller) throw new Error('A background export is already running')
      const previous = await read()
      await reconcileInterruptedJob(previous)
      if (previous?.activeDownload)
        throw new Error('Previous download is still running; retry after it finishes')
      if (!Array.isArray(items) || items.length > 500)
        throw new Error('Select at most 500 conversations per background run')
      const source = resume ? previous?.items : items
      if (!source?.length) throw new Error('No conversations selected')
      // A job that paused on its throttle limits gets a fresh wait budget when
      // it resumes; a job that only waited keeps its exact pacing state.
      const freshBudget = resume && previous?.status === 'interrupted'
      const job: ManualExportJob =
        resume && previous
          ? {
              ...previous,
              status: 'running',
              failed: [],
              resumeAt: undefined,
              waitingPlatform: undefined,
              interruptReason: undefined
            }
          : {
              id: crypto.randomUUID(),
              diagnosticCount: 0,
              status: 'running',
              items: [...new Map(source.map(i => [i.id, i])).values()],
              settings: mergeExtensionSettings(settings),
              completedIds: [],
              failed: [],
              updatedAt: Date.now()
            }
      controller = new AbortController()
      try {
        await save(job)
      } catch (err) {
        controller = null
        throw err
      }
      await clearResumeAlarm()
      void run(job, controller, freshBudget)
        .catch(async () => {
          job.status = 'interrupted'
          job.resumeAt = undefined
          job.interruptReason = undefined
          await save(job).catch(() => undefined)
        })
        .finally(async () => {
          try {
            await dependencies.release?.()
          } catch {
            /* the tab may already be closed; restart reconciliation retries */
          }
          if (job.activeTabId || job.providerTabIds) {
            job.activeTabId = undefined
            job.providerTabIds = undefined
            await save(job).catch(() => undefined)
          }
          const pausedForAutoResume =
            job.status === 'interrupted' && job.interruptReason === 'rate_limited' && job.resumeAt
          if (!pausedForAutoResume || job.autoResumes !== 1) await clearResumeAlarm()
          controller = null
        })
      return job
    })
  starting = start
  return start
}
export async function stopManualJob(): Promise<void> {
  await starting.catch(() => undefined)
  if (controller) {
    controller.abort()
    return
  }
  // No run is alive in this worker (it restarted during a rate-limit wait).
  await ensureInitialized().catch(() => undefined)
  const job = await read()
  if (job?.status === 'waiting') {
    job.status = 'cancelled'
    job.resumeAt = undefined
    job.waitingPlatform = undefined
    await save(job)
  }
  await clearResumeAlarm()
}

async function run(
  job: ManualExportJob,
  abort: AbortController,
  freshBudget: boolean
): Promise<void> {
  const settings = job.settings
  const options: ExportOptions = { ...settings, format: 'markdown' }
  const throttles = new Map<ExportablePlatform, AdaptiveThrottle>()
  const throttleFor = (platform: ExportablePlatform): AdaptiveThrottle => {
    let throttle = throttles.get(platform)
    if (!throttle) {
      const state = restoreThrottleState(job.throttle?.[platform], platform)
      if (freshBudget) {
        state.consecutiveThrottles = 0
        state.totalWaitMs = 0
      }
      throttle = new AdaptiveThrottle(state, { limits: BACKGROUND_THROTTLE_LIMITS })
      throttles.set(platform, throttle)
    }
    return throttle
  }
  const persist = async () => {
    job.throttle = {
      ...job.throttle,
      ...Object.fromEntries([...throttles].map(([platform, t]) => [platform, t.snapshot()]))
    }
    await save(job)
  }
  /** Hold the same item back until `resumeAt`, staying alive and alarm-backed. */
  const waitOut = async (platform: ExportablePlatform, resumeAt: number) => {
    job.status = 'waiting'
    job.resumeAt = resumeAt
    job.waitingPlatform = platform
    await persist()
    await setResumeAlarm(resumeAt)
    for (;;) {
      const left = resumeAt - Date.now()
      if (left <= 0) break
      await delay(Math.min(left, KEEPALIVE_CHUNK_MS), abort.signal)
      // Extension API calls reset the MV3 idle timer; a bare timer would not.
      await chrome.storage.local.get(MANUAL_JOB_KEY).catch(() => undefined)
    }
    job.status = 'running'
    job.resumeAt = undefined
    job.waitingPlatform = undefined
    await clearResumeAlarm()
    await persist()
  }
  /** Read one item, backing off and retrying it on throttles. `null` = paused. */
  const readWithBackoff = async (item: BackgroundListItem): Promise<Conversation | null> => {
    const throttle = throttleFor(item.platform)
    const context: ManualReadContext = {
      onTab: async id => {
        job.activeTabId = id
        await persist()
      },
      onOwnedTabs: async ids => {
        job.providerTabIds = ids.length ? ids : undefined
        await persist()
      },
      beforeRequest: () => throttle.waitForTurn(abort.signal)
    }
    for (;;) {
      throwIfExportCancelled(abort.signal)
      let result: { data?: Conversation; error?: string; meta?: unknown }
      try {
        result = await dependencies.read(item, abort.signal, context)
      } catch (error) {
        if (isExportCancelledError(error) || !readRateLimit(error).rateLimited) throw error
        result = rateLimitedResponse(error)
      }
      throwIfExportCancelled(abort.signal)
      const limit = readRateLimit(result)
      if (limit.rateLimited) {
        const decision = throttle.recordThrottle(limit.retryAfterMs)
        if (decision.action === 'pause') {
          // Untried items stay untried: nothing is marked failed for a throttle.
          job.status = 'interrupted'
          job.interruptReason = 'rate_limited'
          job.waitingPlatform = item.platform
          job.resumeAt = decision.resumeAt
          if (!job.autoResumes) {
            job.autoResumes = 1
            await setResumeAlarm(decision.resumeAt)
          }
          await persist()
          return null
        }
        await waitOut(item.platform, decision.resumeAt)
        continue
      }
      const conversation = result.data
      if (!conversation || conversation.id !== item.id || !isConversationExportable(conversation))
        throw new Error(result.error || 'Conversation verification failed')
      throttle.recordSuccess()
      return conversation
    }
  }
  let consecutiveFailures = 0
  for (const [index, item] of job.items.entries()) {
    if (job.completedIds.includes(item.id)) continue
    try {
      throwIfExportCancelled(abort.signal)
      const conversation = await readWithBackoff(item)
      if (!conversation) return
      job.diagnosticCount =
        (job.diagnosticCount || 0) +
        diagnoseExport(conversation)
          .filter(d => d.code === 'unresolved_references' || d.code === 'duplicate_message_ids')
          .reduce((n, d) => n + d.count, 0)
      const { filename, content, mimeType } = await buildManualExportPayload(
        conversation,
        options,
        settings,
        index,
        () => chrome.runtime.getManifest().version,
        rendered =>
          prepareExportAssets(rendered, options, {
            signal: abort.signal,
            preferTabId: job.activeTabId,
            // This job runs in the background worker itself.
            resolveBackgroundAsset: resolveBackgroundAssetHere
          })
      )
      const downloadId = await downloadBackgroundPayload(
        content,
        mimeType,
        { filename, saveAs: false },
        {
          signal: abort.signal,
          onStarted: async id => {
            job.activeDownload = { id, item, filename }
            await persist()
          }
        }
      )
      // History must match what the browser actually saved (duplicate renames
      // included), otherwise the duplicate-protection index drifts from disk.
      const actualFilename = await resolveDownloadedFilename(downloadId, filename)
      if (job.activeDownload)
        job.activeDownload = { ...job.activeDownload, filename: actualFilename }
      await dependencies.record({
        id: conversation.id,
        title: conversation.title,
        platform: item.platform,
        filename: actualFilename,
        exportedAt: Date.now(),
        ...(item.updatedAt ? { sourceUpdatedAt: item.updatedAt } : {})
      })
      job.completedIds.push(item.id)
      job.activeDownload = undefined
      consecutiveFailures = 0
      await persist()
    } catch (error) {
      if (isExportCancelledError(error)) {
        job.status = 'cancelled'
        job.resumeAt = undefined
        job.waitingPlatform = undefined
        await persist()
        return
      }
      // A completed download with failed history persistence must be reconciled, not downloaded twice.
      if (job.activeDownload) {
        job.status = 'interrupted'
        await persist()
        return
      }
      const category = categorizeBulkError(error)
      job.failed.push({ id: item.id, category })
      consecutiveFailures++
      if (consecutiveFailures >= BULK_CONSECUTIVE_FAILURE_LIMIT) {
        // Stop adding provider pressure. Resume re-reads only unfinished items.
        job.status = 'interrupted'
        await persist()
        return
      }
      await persist()
    }
  }
  job.status = 'done'
  await persist()
}
