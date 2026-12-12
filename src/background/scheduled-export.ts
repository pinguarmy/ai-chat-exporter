/**
 * Scheduled export orchestration: single-flight run state, the due-platform
 * queue, and the run/stop message handlers. Per-provider work lives in
 * scheduled-platform-run.ts.
 */
import type { ExportablePlatform, ScheduledExportStatus, SettingsStorage } from '../core/types'
import {
  SCHEDULED_ACTIVE_RUN_KEY,
  SCHEDULED_STOP_REQUEST_KEY,
  type PersistedScheduledStopRequest,
  createScheduledRunId,
  readPersistedScheduledRun,
  readPersistedStopRequest,
  beginPersistedScheduledRun,
  clearPersistedScheduledRun,
  watchPersistedScheduledStop,
  stoppedScheduledStatus,
  cancelPersistedScheduledRunResources
} from '../platform/scheduled-run-resources'
import { reconcilePendingDownloads } from '../platform/pending-downloads'
import {
  ALL_PLATFORMS,
  ScheduledRunBudget,
  mergeScheduledExportSettings,
  isExportCancelledError,
  runWithConcurrency,
  throwIfExportCancelled
} from '../core/scheduled-export'
import {
  canStartScheduledWork,
  getAutomaticRunDeadline,
  isDueForWindowedSchedule
} from '../core/scheduled-window'
import {
  RECENT_CHATGPT_SCHEDULE_KEY,
  type CatchUpRequest,
  type RecentChatGptScheduleState
} from '../core/recent-chatgpt'
import { HistoryCheckError } from './history-progress'
import { runRecentChatGptExport } from './recent-chatgpt-run'
import { runScheduledExportForPlatform } from './scheduled-platform-run'
import { activeScheduledCooldownUntil, scheduledRateLimitKey } from '../core/scheduled-rate-limit'
import {
  clearScheduledPlatformCooldown,
  recordScheduledPlatformCooldown
} from './scheduled-rate-limit'
import { getScheduledExportSettings } from './scheduled-settings'
import { createScheduledStatusReporter } from './scheduled-status'
import { createLogger } from '../core/logger'

const log = createLogger('Scheduled Export')

// A module-level single-flight guard closes the async gap between checking
// storage and setting the per-platform status. The storage status remains the
// restart-visible diagnostic; this guard prevents duplicate runs in one
// service-worker lifetime.
let scheduledRunPromise: Promise<void> | null = null
let scheduledRunController: AbortController | null = null

/** True while a scheduled run owns this service-worker lifetime's single-flight guard. */
export function isScheduledRunActive(): boolean {
  return Boolean(scheduledRunPromise)
}

/**
 * Handle manual scheduled export run request
 */
export async function handleScheduledExportRun(): Promise<{ data?: boolean; error?: string }> {
  try {
    // A user-triggered run must not be held back by the next scheduled due
    // time (or by the global schedule toggle).
    if (!startScheduledExport(true)) return { error: 'Scheduled export already running' }
    return { data: true }
  } catch (err) {
    return { error: (err as Error).message }
  }
}

/**
 * Stop the active scheduled queue. The active run and its resource IDs are
 * persisted because a Manifest V3 worker may be recreated between starting a
 * queue and a user pressing Stop.
 */
export async function handleScheduledExportStop(): Promise<{ data?: boolean; error?: string }> {
  const now = Date.now()
  try {
    const stored = await chrome.storage.local.get([
      'scheduledExportStatus',
      SCHEDULED_ACTIVE_RUN_KEY
    ])
    const status = stored.scheduledExportStatus as ScheduledExportStatus | undefined
    const persistedRun = readPersistedScheduledRun(stored[SCHEDULED_ACTIVE_RUN_KEY])
    const activeRunId = persistedRun?.id ?? status?.runId
    const hasInMemoryRun = Boolean(scheduledRunController && scheduledRunPromise)

    if (activeRunId) {
      const stopUpdate: Record<string, unknown> = {
        [SCHEDULED_STOP_REQUEST_KEY]: {
          runId: activeRunId,
          requestedAt: now
        } satisfies PersistedScheduledStopRequest
      }
      if (persistedRun) {
        stopUpdate[SCHEDULED_ACTIVE_RUN_KEY] = { ...persistedRun, stopRequestedAt: now }
      }
      await chrome.storage.local.set(stopUpdate)
      if (persistedRun) await cancelPersistedScheduledRunResources(persistedRun)
    }

    scheduledRunController?.abort()

    if (status?.isRunning) {
      await chrome.storage.local.set({
        scheduledExportStatus: hasInMemoryRun
          ? { ...status, lastRunCancelled: true, stopRequested: true }
          : stoppedScheduledStatus(status, now)
      })
    }

    // A controller can be temporarily absent after a worker restart. In that
    // case we still canceled the persisted browser resources and cleared the
    // stale running state above, so the user receives a successful stop.
    return { data: Boolean(activeRunId || hasInMemoryRun || status?.isRunning) }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Could not stop scheduled export' }
  }
}

/**
 * Main entry: check all platforms and run scheduled exports as needed
 */
async function checkAndRunScheduledExports(
  force = false,
  signal?: AbortSignal,
  runId?: string,
  catchUp?: CatchUpRequest
): Promise<void> {
  throwIfExportCancelled(signal)
  // A manual history run cannot fall back to a larger budget after a storage error.
  const config = catchUp
    ? mergeScheduledExportSettings(
        (
          await chrome.storage.local.get<SettingsStorage>('settings').catch(() => {
            throw new HistoryCheckError('settings')
          })
        ).settings?.scheduledExport
      )
    : await getScheduledExportSettings()
  if (!config.enabled && !force && !catchUp) return
  throwIfExportCancelled(signal)

  // Prevent concurrent runs
  const statusResult = await chrome.storage.local.get('scheduledExportStatus')
  const currentStatus = statusResult.scheduledExportStatus as ScheduledExportStatus | undefined
  // startScheduledExport's single-flight guard means this function only runs
  // with a freshly minted runId, so a persisted "running" status with any
  // other runId — including one this dead worker's previous lifetime wrote —
  // belongs to a run whose JS queue no longer exists. Close that stale status
  // before starting a new queue so it cannot make the UI look permanently
  // "running" or block automatic retries for up to two hours.
  if (currentStatus?.isRunning && currentStatus.runId !== runId) {
    await chrome.storage.local.set({
      scheduledExportStatus: stoppedScheduledStatus(currentStatus)
    })
  }

  const now = Date.now()
  const manual = force || !!catchUp
  if (!canStartScheduledWork(config, now, manual)) return
  const duePlatforms: ExportablePlatform[] = []
  if (catchUp) duePlatforms.push('chatgpt')
  else
    for (const platform of ALL_PLATFORMS) {
      const platformConfig = config.platforms[platform]
      if (!platformConfig?.enabled) continue

      // A provider that keeps throttling is skipped until its cooldown ends, so a
      // one-minute alarm cannot keep hammering it. Run now is an explicit request.
      if (!force) {
        const rateLimitKey = scheduledRateLimitKey(platform)
        const stored = await chrome.storage.local.get(rateLimitKey)
        if (activeScheduledCooldownUntil(stored[rateLimitKey], now) !== undefined) continue
      }

      if (platform === 'chatgpt') {
        const stored = await chrome.storage.local.get(RECENT_CHATGPT_SCHEDULE_KEY)
        const state = stored[RECENT_CHATGPT_SCHEDULE_KEY] as RecentChatGptScheduleState | undefined
        if (now < (state?.retryAfterUntil ?? 0)) continue
        if (platformConfig.recentChangedOnly) {
          if (
            !force &&
            isDueForWindowedSchedule(platformConfig, state?.lastAttemptAt ?? 0, now, config)
          ) {
            duePlatforms.push(platform)
          }
          continue
        }
      }

      const lastRunKey = `scheduledExport-lastRun-${platform}`
      const result = await chrome.storage.local.get(lastRunKey)
      const lastRun = (result[lastRunKey] as number) || 0

      if (force || isDueForWindowedSchedule(platformConfig, lastRun, now, config)) {
        duePlatforms.push(platform)
      }
    }

  if (duePlatforms.length === 0) return
  throwIfExportCancelled(signal)

  const reporter = createScheduledStatusReporter({
    runId,
    lastRunAt: now,
    isRunning: true,
    lastRunExported: 0,
    lastRunFailed: 0,
    lastRunFailureBreakdown: {},
    lastRunFallbackRecovered: 0,
    lastRunRateLimitedPlatforms: [],
    platformStatuses: currentStatus?.platformStatuses,
    recentChatGpt: currentStatus?.recentChatGpt,
    activePlatforms: [],
    lastRunCancelled: false,
    lastRunWindowClosed: false,
    stopRequested: false
  })
  await reporter.persist()

  const budget = new ScheduledRunBudget(config.maxTotalPerRun)
  try {
    await runWithConcurrency(duePlatforms, config.maxConcurrentPlatforms, async platform => {
      if (signal?.aborted) {
        reporter.status.lastRunCancelled = true
        return
      }

      // A queued provider can start long after the first one: it needs its own
      // window check, start time and deadline.
      const platformStartedAt = config.dailyWindow != null ? Date.now() : now
      if (!canStartScheduledWork(config, Date.now(), manual)) {
        reporter.status.lastRunWindowClosed = true
        return
      }
      const runDeadline = getAutomaticRunDeadline(config, Date.now(), manual)

      reporter.markProviderActive(platform)
      try {
        if (platform === 'chatgpt' && (catchUp || config.platforms.chatgpt.recentChangedOnly)) {
          await runRecentChatGptExport(
            platformStartedAt,
            config,
            budget,
            reporter,
            signal,
            runId,
            runDeadline,
            catchUp
          )
          return
        }
        const runResult = await runScheduledExportForPlatform(
          platform,
          config,
          budget,
          reporter,
          signal,
          runId,
          runDeadline
        )
        if (runResult.rateLimited && !runResult.cancelled && !signal?.aborted) {
          // The provider pushed back: cool it down and keep the checkpoint where
          // it is, so the same work resumes the moment the cooldown ends.
          if (runResult.pausedReason === 'windowClosed') reporter.status.lastRunWindowClosed = true
          await recordScheduledPlatformCooldown(platform, {
            retryAfterMs: runResult.retryAfterMs,
            resumeAt: runResult.resumeAt
          })
          // Repeat mode has no dedup index: resuming re-exports the batch from
          // its start. That only refreshes files when same-name files are
          // overwritten; otherwise it would add numbered copies of the part
          // already delivered, so keep #27's cadence (the batch counts as
          // attempted) once anything was processed.
          const repeatPlatform = config.platforms[platform]
          if (
            !repeatPlatform.skipAlreadyExported &&
            repeatPlatform.overwriteExistingFiles !== true &&
            runResult.processed > 0
          ) {
            try {
              await chrome.storage.local.set({
                [`scheduledExport-lastRun-${platform}`]: platformStartedAt
              })
            } catch {
              reporter.status.lastRunError = 'The scheduled checkpoint could not be saved.'
              void reporter.persist()
            }
          }
          return
        }
        if (runResult.pausedReason === 'windowClosed') {
          // Paused by the allowed window, not failed: no checkpoint of any kind
          // (the repeat-mode attempt cadence below must not consume this slot).
          reporter.status.lastRunWindowClosed = true
          return
        }
        // Reading without a throttle ends the streak of throttled runs.
        if (
          !runResult.cancelled &&
          !signal?.aborted &&
          (runResult.succeeded || runResult.attempted > 0)
        ) {
          await clearScheduledPlatformCooldown(platform)
        }
        // Repeat mode honors cadence after an actual attempt, even on failure,
        // so retries cannot download the same successful prefix every wake-up.
        // Archive-once retains its existing retry policy; diagnostics stay separate.
        const repeatAttempted =
          !config.platforms[platform].skipAlreadyExported && runResult.attempted > 0
        if ((runResult.succeeded || repeatAttempted) && !runResult.cancelled && !signal?.aborted) {
          try {
            await chrome.storage.local.set({
              [`scheduledExport-lastRun-${platform}`]: platformStartedAt
            })
          } catch {
            // A checkpoint failure must not leave the visible task stuck in
            // “running”. The dedup index still prevents duplicate files, and
            // the next scan can retry the checkpoint safely.
            reporter.status.lastRunError = 'The scheduled checkpoint could not be saved.'
            void reporter.persist()
          }
        }
      } finally {
        reporter.markProviderInactive(platform)
      }
    })
  } catch (error) {
    if (isExportCancelledError(error) || signal?.aborted) {
      reporter.status.lastRunCancelled = true
    } else {
      // This is a queue-level failure, not a provider response. Keep the
      // diagnostic generic so status never stores conversation data.
      reporter.status.lastRunError = 'The scheduled export queue stopped unexpectedly.'
    }
  } finally {
    reporter.status.lastRunFinishedAt = Date.now()
    reporter.status.isRunning = false
    reporter.status.lastRunCancelled ||= Boolean(signal?.aborted)
    reporter.status.stopRequested = false
    await reporter.persist()
    await reporter.flush()
  }
}

export function startScheduledExport(force: boolean, catchUp?: CatchUpRequest): boolean {
  if (scheduledRunPromise) return false
  const controller = new AbortController()
  const runId = createScheduledRunId()
  scheduledRunController = controller
  const removeStopWatcher = watchPersistedScheduledStop(runId, controller)
  scheduledRunPromise = (async () => {
    await beginPersistedScheduledRun(runId)
    const stored = await chrome.storage.local.get(SCHEDULED_STOP_REQUEST_KEY)
    if (readPersistedStopRequest(stored[SCHEDULED_STOP_REQUEST_KEY])?.runId === runId) {
      controller.abort()
    }
    await checkAndRunScheduledExports(force, controller.signal, runId, catchUp)
  })()
    .catch(async error => {
      // Keep the service worker promise handled while retaining a diagnostic
      // that does not include conversation text or credentials.
      log.error('Run could not start or finish; retained state will be retried')
      try {
        const stored = await chrome.storage.local.get<{
          scheduledExportStatus?: Record<string, unknown>
        }>('scheduledExportStatus')
        const previous = stored.scheduledExportStatus
        const failedAt = Date.now()
        const scheduledExportStatus =
          error instanceof HistoryCheckError
            ? {
                runId,
                lastRunAt: failedAt,
                lastRunFinishedAt: failedAt,
                lastRunExported: 0,
                lastRunFailed: 0,
                recentChatGpt: previous?.recentChatGpt,
                platformStatuses: previous?.platformStatuses,
                isRunning: false,
                lastRunError: error.message
              }
            : {
                lastRunExported: 0,
                lastRunFailed: 0,
                ...previous,
                isRunning: false,
                lastRunError:
                  'Scheduled export state could not be reconciled. Please retry after pending downloads finish.'
              }
        await chrome.storage.local.set({ scheduledExportStatus })
      } catch {
        log.warn('Could not save reconciliation status')
      }
    })
    .finally(async () => {
      removeStopWatcher()
      try {
        if (!(await reconcilePendingDownloads(true))) {
          log.warn('Downloads still running; retained for reconciliation')
        }
        await clearPersistedScheduledRun(runId)
      } catch {
        log.warn('Resource reconciliation failed; records retained')
      }
      if (scheduledRunController === controller) scheduledRunController = null
      scheduledRunPromise = null
    })
  return true
}
