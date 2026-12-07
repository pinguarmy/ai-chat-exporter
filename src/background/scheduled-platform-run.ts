/**
 * Runs the scheduled export for a single provider: opens an inactive tab,
 * lists conversations, resolves details, and downloads Markdown files.
 */
import type {
  Conversation,
  ConversationListItem,
  ExportablePlatform,
  ScheduledExportFailureReason,
  ScheduledExportSettings
} from '../core/types'
import { conversationToMarkdown } from '../core/export-markdown'
import { loadLocale } from '../core/i18n'
import { generateFilename } from '../core/filename'
import { buildDownloadFilename } from '../core/download-path'
import { downloadBackgroundPayload } from '../platform/download-completion'
import { getExportedIds } from '../platform/export-history'
import { retainPendingDownload, completePendingDownload } from '../platform/pending-downloads'
import {
  PLATFORM_URLS,
  ScheduledConcurrencyGate,
  ScheduledRunBudget,
  isAuthenticationRequiredError,
  isExportCancelledError,
  isLikelyProviderLoginUrl,
  isScheduledConversationListComplete,
  runWithConcurrency,
  shouldAdvanceScheduledLastRun,
  throwIfExportCancelled
} from '../core/scheduled-export'
import { readRateLimit } from '../core/provider-rate-limit'
import { AdaptiveThrottle, BASE_REQUEST_INTERVAL_MS } from '../core/adaptive-throttle'
import { SCHEDULED_THROTTLE_LIMITS } from '../core/scheduled-rate-limit'
import type { RunDeadline } from '../core/run-deadline'
import {
  registerScheduledRunDownload,
  registerScheduledRunTab,
  releaseScheduledRunResource
} from '../platform/scheduled-run-resources'
import {
  handleFetchConversationDetailInBackgroundTab,
  waitForContentScript,
  waitForTabComplete
} from './background-fetch'
import {
  buildScheduledExportOptions,
  classifyScheduledDownloadFailure,
  fetchScheduledConversationList,
  recordScheduledFailure,
  recordScheduledRateLimit,
  resolveScheduledConversation,
  scheduledFilenameConversation,
  type ScheduledConversationFetchResult,
  type ScheduledPauseReason
} from './scheduled-policy'
import { getResolvedExtensionSettings } from './scheduled-settings'
import type { ScheduledStatusReporter } from './scheduled-status'
import { createLogger } from '../core/logger'

const log = createLogger('Scheduled Export')

/**
 * Run scheduled export for a single platform
 */
export interface ScheduledExportRunResult {
  attempted: number
  processed: number
  succeeded: boolean
  cancelled?: boolean
  /**
   * A provider told us to slow down and the run stopped reading from it; queued
   * items remain eligible and the caller persists a cooldown from the fields below.
   * Not a failure: nothing is recorded against the untried items.
   */
  rateLimited?: boolean
  /** The provider's Retry-After for the throttle that stopped the run, when known. */
  retryAfterMs?: number
  /** Earliest time the in-run throttle thought reading could resume. */
  resumeAt?: number
  /**
   * The allowed days/hours window closed mid-run. This is NOT a provider
   * failure: it never advances the checkpoint (not even repeat mode's
   * attempt-based cadence), because the unfinished work must stay eligible.
   */
  pausedReason?: ScheduledPauseReason
}

export async function runScheduledExportForPlatform(
  platform: ExportablePlatform,
  config: ScheduledExportSettings,
  budget: ScheduledRunBudget,
  reporter: ScheduledStatusReporter,
  signal?: AbortSignal,
  runId?: string,
  /**
   * Automatic runs only (absent for Run now): no new tab or provider request
   * may start at or after `notAfter`. Sent to the content scripts too, which
   * check it before every HTTP request, including pagination and retries.
   */
  runDeadline?: RunDeadline
): Promise<ScheduledExportRunResult> {
  let tabId: number | null = null
  let exported = 0
  let failed = 0
  let attempted = 0
  const status = reporter.status
  let authenticationFailureRecorded = false
  const outputTasks: Promise<void>[] = []
  let windowPaused = false
  // Checked immediately before each new tab, provider message and download.
  const windowOpen = (): boolean => {
    if (!runDeadline || Date.now() < runDeadline.notAfter) return true
    windowPaused = true
    status.lastRunWindowClosed = true
    return false
  }
  const pausedResult = (): ScheduledExportRunResult => ({
    attempted,
    processed: exported + failed,
    succeeded: false,
    pausedReason: 'windowClosed'
  })

  const recordFailure = (reason: ScheduledExportFailureReason) => {
    failed += 1
    status.lastRunFailed += 1
    recordScheduledFailure(status, reason)
    void reporter.persist()
  }

  try {
    throwIfExportCancelled(signal)
    // Keep scheduled output subject to the user's global export preferences.
    // If storage is unavailable, this resolves to the documented defaults.
    const settings = await getResolvedExtensionSettings()

    if (!windowOpen()) return pausedResult()
    // 1. Open a tab to the platform
    const tab = await chrome.tabs.create({
      url: PLATFORM_URLS[platform],
      active: false // background tab
    })
    tabId = tab.id ?? null

    if (!tabId) throw new Error('Failed to create tab')
    await registerScheduledRunTab(runId, tabId)
    throwIfExportCancelled(signal)

    // 2. Wait for the tab to finish loading
    await waitForTabComplete(tabId, 30000, signal) // 30s timeout

    // 3. Wait for content script to be ready
    await waitForContentScript(tabId, platform, 10000, signal)

    // A provider may redirect an inactive tab to its sign-in page while the
    // extension is waiting for the content script. Record that state without
    // retaining the URL or any page text.
    const loadedTab = await chrome.tabs.get(tabId).catch(() => undefined)
    if (isLikelyProviderLoginUrl(platform, loadedTab?.url)) {
      reporter.markPlatformStatus(platform, 'auth_required')
      recordFailure('authentication_required')
      authenticationFailureRecorded = true
      return { attempted, processed: 1, succeeded: false }
    }

    // 4. Fetch conversation list
    throwIfExportCancelled(signal)
    if (!windowOpen()) return pausedResult()
    const listResponse = await fetchScheduledConversationList(
      tabId,
      signal,
      undefined,
      undefined,
      undefined,
      runDeadline
    )
    throwIfExportCancelled(signal)
    // A paused list is incomplete by definition: never export from it (the
    // content script's sidebar fallback is not evidence of anything) and never
    // let it advance the checkpoint.
    if (listResponse?.meta?.windowClosed === true) {
      windowPaused = true
      status.lastRunWindowClosed = true
      void reporter.persist()
      return pausedResult()
    }

    // A throttled list (including one cut short by a throttle) is not evidence
    // of the archive: cool the provider down instead of exporting from it.
    const listRateLimit = readRateLimit(listResponse)
    if (listRateLimit.rateLimited) {
      reporter.markPlatformStatus(platform, 'rate_limited')
      recordScheduledRateLimit(status, platform)
      void reporter.persist()
      return {
        attempted,
        processed: 0,
        succeeded: false,
        rateLimited: true,
        ...(listRateLimit.retryAfterMs !== undefined
          ? { retryAfterMs: listRateLimit.retryAfterMs }
          : {})
      }
    }

    if (listResponse?.meta?.authRequired || isAuthenticationRequiredError(listResponse?.error)) {
      reporter.markPlatformStatus(platform, 'auth_required')
      recordFailure('authentication_required')
      authenticationFailureRecorded = true
      return { attempted, processed: 1, succeeded: false }
    }

    if (!listResponse?.data) {
      throw new Error(`Failed to fetch conversations from ${platform}`)
    }

    reporter.markPlatformStatus(platform, 'ready')

    const allConversations: ConversationListItem[] = listResponse.data
    const listComplete = isScheduledConversationListComplete(listResponse.meta)

    // 5. Optionally skip archived conversations.
    const platformConfig = config.platforms[platform]
    if (!platformConfig.skipAlreadyExported && !listComplete) {
      reporter.markPlatformStatus(platform, 'error')
      status.lastRunError =
        'The conversation list was incomplete; only available conversations were attempted.'
      void reporter.persist()
    }
    const exportedIds = platformConfig.skipAlreadyExported
      ? await getExportedIds(platform)
      : new Set<string>()
    const eligibleConversations = allConversations.filter(c => !exportedIds.has(c.id))

    // Only rank a complete API list whose activity times are all known. A
    // creation date cannot tell us whether a chat has been active recently.
    if (
      !platformConfig.skipAlreadyExported &&
      listResponse.meta?.source === 'api' &&
      listResponse.meta.complete === true &&
      eligibleConversations.every(c => Number.isFinite(c.updatedAt))
    ) {
      eligibleConversations.sort((a, b) => b.updatedAt! - a.updatedAt!)
    }

    // 6. Limit to max per run
    const toExport = eligibleConversations.slice(0, platformConfig.maxPerRun)

    // 7. Resolve conversation details with a user-selected per-provider
    // overlap cap. Starts remain paced, so raising concurrency improves
    // throughput for slow calls without firing an immediate request burst.
    // Markdown/download work is local and therefore runs through a separate
    // limiter; it never blocks the next eligible provider read.
    // The user's delay is a floor; throttles slow the provider down further.
    const throttle = new AdaptiveThrottle(
      Math.max(
        Math.floor(Number(config.requestDelayMs) || 0),
        BASE_REQUEST_INTERVAL_MS[platform] ?? 0
      ),
      { limits: SCHEDULED_THROTTLE_LIMITS }
    )
    const outputGate = new ScheduledConcurrencyGate(platformConfig.maxConcurrentConversations)
    let rateLimited = false
    let rateLimitRetryAfterMs: number | undefined
    let rateLimitResumeAt: number | undefined
    // Stop all new reads for this provider and leave the rest eligible.
    const stopForCooldown = (resumeAt: number, retryAfterMs?: number) => {
      if (!rateLimited) {
        rateLimited = true
        rateLimitResumeAt = resumeAt
        rateLimitRetryAfterMs = retryAfterMs
        reporter.markPlatformStatus(platform, 'rate_limited')
        recordScheduledRateLimit(status, platform)
        void reporter.persist()
      }
    }

    const exportResolvedConversation = async (
      convItem: ConversationListItem,
      conversation: Conversation
    ): Promise<void> => {
      // Local work, but still new work: queued output waits for the next window.
      if (!windowOpen()) return
      let prepared: { markdown: string; filename: string }
      try {
        // Scheduled PDF export is deliberately unsupported: the MV3 worker
        // cannot render a document safely in the background.
        const exportFormat = platformConfig.format || config.defaultFormat
        if (exportFormat !== 'markdown') {
          throw new Error('Scheduled PDF export is not available in the background worker')
        }
        const exportOptions = buildScheduledExportOptions(exportFormat, settings)
        // The worker ships English only; fetch the configured language's
        // catalogue (English stays in effect if it cannot be loaded).
        await loadLocale(exportOptions.locale)
        const markdown = conversationToMarkdown(conversation, exportOptions)
        const baseFilename = generateFilename(
          settings.filenamePattern,
          scheduledFilenameConversation(conversation, exportOptions.safeShare === true)
        )
        const filename = buildDownloadFilename(
          baseFilename,
          platform,
          '.md',
          settings.downloadFolder,
          settings.customFolderName
        )
        prepared = { markdown, filename }
      } catch {
        log.error('Could not prepare Markdown output')
        recordFailure('serialization_failed')
        return
      }

      let downloadId: number | null = null
      if (!windowOpen()) return
      try {
        try {
          await downloadBackgroundPayload(
            prepared.markdown,
            'text/markdown',
            {
              filename: prepared.filename,
              saveAs: false,
              // Scheduled-only opt-in. Leave the browser's original conflict
              // behavior untouched for legacy settings and manual exports.
              ...(platformConfig.overwriteExistingFiles === true
                ? { conflictAction: 'overwrite' as const }
                : {})
            },
            {
              signal,
              onStarted: async id => {
                downloadId = id
                await retainPendingDownload(id, {
                  id: convItem.id,
                  platform,
                  title: convItem.title,
                  exportedAt: Date.now(),
                  filename: prepared.filename
                })
                await registerScheduledRunDownload(runId, id)
              }
            }
          )
        } finally {
          if (downloadId !== null && runId) {
            await releaseScheduledRunResource(runId, 'downloadIds', downloadId)
          }
        }
      } catch (error) {
        if (isExportCancelledError(error)) throw error
        // Firefox can include the rejected payload URL in its raw error.
        const reason = classifyScheduledDownloadFailure(error)
        log.error(`Browser download did not complete (${reason})`)
        recordFailure(reason)
        return
      }

      try {
        // Track an item only after a completed download. This keeps a failed
        // item eligible for the next run.
        await completePendingDownload(downloadId!)
      } catch (error) {
        if (isExportCancelledError(error)) throw error
        log.error('Could not save export history')
        recordFailure('history_write_failed')
        return
      }

      exported += 1
      status.lastRunExported += 1
      void reporter.persist()
    }

    await runWithConcurrency(
      toExport,
      platformConfig.maxConcurrentConversations,
      async convItem => {
        if (rateLimited || !windowOpen()) return
        let claimed = false
        let resolution: Awaited<ReturnType<typeof resolveScheduledConversation>>
        for (;;) {
          await throttle.waitForTurn(signal)
          // An earlier concurrent request may have reported a limit while this
          // worker waited for its paced turn. Do not add more provider traffic.
          // The throttle can also wait past the closing minute.
          if (rateLimited || !windowOpen()) return
          throwIfExportCancelled(signal)
          // A shared claim counts a request only when it is about to start,
          // preserving the total-run ceiling across parallel providers. A retry
          // after a short throttle is the same request: claim it once.
          if (!claimed) {
            if (!budget.tryClaim()) return
            claimed = true
            attempted += 1
          }

          resolution = await resolveScheduledConversation(
            convItem,
            async () => {
              // The paced wait and any earlier await may have crossed the close.
              if (!windowOpen()) return { meta: { windowClosed: true } }
              const response = await chrome.tabs.sendMessage(tabId!, {
                type: 'FETCH_CONVERSATION_DETAIL',
                data: {
                  id: convItem.id,
                  title: convItem.title,
                  ...(runDeadline ? { deadline: runDeadline } : {})
                }
              })
              return response as ScheduledConversationFetchResult
            },
            item =>
              handleFetchConversationDetailInBackgroundTab(
                item,
                signal,
                runId,
                undefined,
                runDeadline
              ),
            signal
          )

          if (resolution.directFailureReason !== 'rate_limited' || resolution.conversation) {
            if (resolution.pausedReason !== 'windowClosed') throttle.recordSuccess()
            break
          }

          // Throttled. Another worker may already have stopped the provider.
          if (rateLimited) return
          const decision = throttle.recordThrottle(resolution.retryAfterMs)
          const crossesWindow =
            decision.action === 'wait' &&
            runDeadline !== undefined &&
            decision.resumeAt >= runDeadline.notAfter
          if (decision.action === 'pause' || crossesWindow) {
            // Not a failure: the item was never read, so it stays eligible.
            stopForCooldown(decision.resumeAt, resolution.retryAfterMs)
            return
          }
          // 'wait': the throttle holds the next start back; retry this item.
        }

        if (resolution.pausedReason === 'windowClosed') {
          windowPaused = true
          status.lastRunWindowClosed = true
          void reporter.persist()
          return
        }

        if (!resolution.conversation) {
          recordFailure(resolution.failureReason ?? 'detail_unavailable')
          return
        }

        if (resolution.fallbackRecovered) {
          status.lastRunFallbackRecovered = (status.lastRunFallbackRecovered ?? 0) + 1
          void reporter.persist()
        }

        const outputTask = outputGate.run(() =>
          exportResolvedConversation(convItem, resolution.conversation!)
        )
        outputTasks.push(outputTask)
        // A stop can abort a queued browser download before the aggregate
        // await below. Observe it immediately to prevent an unhandled worker
        // rejection while still allowing the outer queue to return the reason.
        void outputTask.catch(() => undefined)
      }
    )

    await Promise.allSettled(outputTasks)

    // A window that closed (even after the last request) leaves the run
    // paused: skipped queue entries were never attempted or counted.
    if (windowPaused) {
      return {
        ...pausedResult(),
        // A throttle that stopped this provider still needs its cooldown.
        ...(rateLimited
          ? { rateLimited, retryAfterMs: rateLimitRetryAfterMs, resumeAt: rateLimitResumeAt }
          : {})
      }
    }

    return {
      attempted,
      processed: exported + failed,
      // Success diagnostics are independent of repeat mode's attempt cadence.
      succeeded:
        !rateLimited &&
        (platformConfig.skipAlreadyExported || toExport.length === 0 || exported > 0) &&
        shouldAdvanceScheduledLastRun({
          attempted: exported + failed,
          exported,
          failed,
          // Repeat mode completes the budget-limited batch, not an archive backlog.
          skipped: platformConfig.skipAlreadyExported
            ? Math.max(0, eligibleConversations.length - (exported + failed))
            : 0,
          listComplete
        }),
      rateLimited,
      ...(rateLimited ? { retryAfterMs: rateLimitRetryAfterMs, resumeAt: rateLimitResumeAt } : {})
    }
  } catch (err) {
    await Promise.allSettled(outputTasks)
    if (isExportCancelledError(err)) {
      status.lastRunCancelled = true
      void reporter.persist()
      return { attempted, processed: exported + failed, succeeded: false, cancelled: true }
    }
    // Raw provider errors may contain private URLs, titles, or response text.
    log.error(`Platform ${platform} failed`)
    const authRequired = isAuthenticationRequiredError(err)
    reporter.markPlatformStatus(platform, authRequired ? 'auth_required' : 'error')
    if (authRequired && !authenticationFailureRecorded) {
      recordFailure('authentication_required')
    }
    // Do not persist raw provider errors: they can include a URL or a
    // conversation title. The aggregate failures remain visible in the UI.
    status.lastRunError = 'A scheduled provider could not be prepared.'
    void reporter.persist()
    return { attempted, processed: exported + failed, succeeded: false }
  } finally {
    // 9. Close the tab
    if (tabId && config.closeTabAfterExport) {
      try {
        await chrome.tabs.remove(tabId)
      } catch {
        // Tab might already be closed
      }
    }
    if (tabId && runId) {
      try {
        await releaseScheduledRunResource(runId, 'tabIds', tabId)
      } catch {
        // Resource bookkeeping must never leave the platform cleanup hanging.
      }
    }
  }
}
