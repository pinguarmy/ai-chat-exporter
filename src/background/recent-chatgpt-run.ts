import type { RunDeadline } from '../core/run-deadline'
import { activeScheduledCooldownUntil, scheduledRateLimitKey } from '../core/scheduled-rate-limit'
import { HistoryCheckError, loadProgress, planPage } from './history-progress'
import { isTranscriptVerified } from '../core/conversation-integrity'
import { hasUsableConversation } from '../core/bulk-conversation'
import { conversationToMarkdown } from '../core/export-markdown'
import { loadLocale } from '../core/i18n'
import { mergeExtensionSettings, type SettingsStorage } from '../core/types'
import {
  RECENT_CHATGPT_CONSECUTIVE_FAILURE_LIMIT,
  recentChatGptMaxPerRun,
  type CatchUpRequest,
  RECENT_CHATGPT_SCHEDULE_KEY,
  RECENT_CHATGPT_STAGING_FOLDER,
  type RecentChatGptPage,
  type RecentChatGptRestriction,
  type RecentChatGptScheduleState
} from '../core/recent-chatgpt'
import {
  PLATFORM_URLS,
  ScheduledRequestPacer,
  type ScheduledRunBudget,
  isExportCancelledError,
  isLikelyProviderLoginUrl,
  throwIfExportCancelled
} from '../core/scheduled-export'
import type {
  Conversation,
  ScheduledExportFailureReason,
  ScheduledExportSettings
} from '../core/types'
import { downloadBackgroundPayload } from '../platform/download-completion'
import {
  RecentChatGptStagingPathError,
  completePendingDownload,
  retainPendingDownload
} from '../platform/pending-downloads'
import {
  registerScheduledRunDownload,
  registerScheduledRunTab,
  releaseScheduledRunResource
} from '../platform/scheduled-run-resources'
import { waitForContentScript, waitForTabComplete } from './background-fetch'
import {
  buildScheduledExportOptions,
  classifyScheduledDownloadFailure,
  recordScheduledFailure,
  recordScheduledRateLimit
} from './scheduled-policy'
import type { ScheduledStatusReporter } from './scheduled-status'

const DEFAULT_RATE_LIMIT_BACKOFF_MS = 15 * 60_000

function activeRecentSettings(settings: SettingsStorage['settings']) {
  const schedule = settings?.scheduledExport
  if (
    schedule?.enabled !== true ||
    schedule.platforms?.chatgpt?.enabled === false ||
    schedule.platforms?.chatgpt?.recentChangedOnly !== true
  )
    return undefined
  return mergeExtensionSettings(settings)
}

async function readActiveRecentSettings(catchUp?: CatchUpRequest) {
  const { settings } = await chrome.storage.local.get<SettingsStorage>('settings').catch(() => {
    throw new HistoryCheckError('settings')
  })
  if (catchUp && !settings) throw new HistoryCheckError('settings')
  return catchUp ? mergeExtensionSettings(settings) : activeRecentSettings(settings)
}

interface RecentResponse<T> {
  data?: T
  error?: string
  meta?: { restriction?: RecentChatGptRestriction; windowClosed?: boolean }
}

/** One due slot, one list page and serial staging within the configured cap. */
export async function runRecentChatGptExport(
  runStartedAt: number,
  config: ScheduledExportSettings,
  budget: ScheduledRunBudget,
  reporter: ScheduledStatusReporter,
  signal?: AbortSignal,
  runId?: string,
  runDeadline?: RunDeadline,
  catchUp?: CatchUpRequest
): Promise<void> {
  const { status } = reporter
  // Not a failure: stop starting work. The slot is still the one this attempt
  // consumed when it began (recent mode is attempt-based by design).
  const windowOpen = (): boolean => {
    if (!runDeadline || Date.now() < runDeadline.notAfter) return true
    status.lastRunWindowClosed = true
    return false
  }
  const previousPage = status.recentChatGpt && { ...status.recentChatGpt }
  status.recentChatGpt = { checkedAt: runStartedAt, pending: 0, unknownVersions: 0, upToDate: 0 }
  let tabId: number | undefined
  const scheduleState: RecentChatGptScheduleState = { lastAttemptAt: runStartedAt }
  const persistSchedule = () =>
    chrome.storage.local.set({ [RECENT_CHATGPT_SCHEDULE_KEY]: scheduleState })
  const fail = (reason: ScheduledExportFailureReason) => {
    status.lastRunFailed += 1
    status.recentChatGpt!.failed = (status.recentChatGpt!.failed ?? 0) + 1
    recordScheduledFailure(status, reason)
    void reporter.persist()
  }
  const stopOnRestriction = async (restriction?: RecentChatGptRestriction) => {
    if (!restriction) return false
    const auth = restriction.reason === 'authentication_required'
    // A provider can throttle without a usable Retry-After. Do not let a
    // short custom cadence or the legacy run button retry on the next minute.
    const retryAfterUntil =
      restriction.retryAfterUntil ?? (auth ? undefined : Date.now() + DEFAULT_RATE_LIMIT_BACKOFF_MS)
    if (retryAfterUntil !== undefined) {
      scheduleState.retryAfterUntil = retryAfterUntil
      await persistSchedule()
      status.recentChatGpt!.retryAfterUntil = retryAfterUntil
    }
    reporter.markPlatformStatus('chatgpt', auth ? 'auth_required' : 'rate_limited')
    if (!auth) recordScheduledRateLimit(status, 'chatgpt')
    fail(restriction.reason)
    return true
  }

  try {
    // Only a scheduled check consumes its slot before opening the provider tab.
    throwIfExportCancelled(signal)
    // Stop on a settings read failure instead of falling back to options
    // that may disable redaction. Recheck opt-in before opening the tab.
    const stored = await chrome.storage.local
      .get<
        SettingsStorage & {
          [RECENT_CHATGPT_SCHEDULE_KEY]?: RecentChatGptScheduleState
        }
      >(['settings', RECENT_CHATGPT_SCHEDULE_KEY])
      .catch(() => {
        throw new HistoryCheckError('settings')
      })
    if (!catchUp && !activeRecentSettings(stored.settings)) return
    if (catchUp && !stored.settings) throw new HistoryCheckError('settings')
    const previous = stored[RECENT_CHATGPT_SCHEDULE_KEY]
    const key = scheduledRateLimitKey('chatgpt')
    const cooldown = catchUp
      ? activeScheduledCooldownUntil((await chrome.storage.local.get(key))[key], runStartedAt)
      : undefined
    const retryAfterUntil = Math.max(previous?.retryAfterUntil ?? 0, cooldown ?? 0)
    if (retryAfterUntil > runStartedAt) {
      status.recentChatGpt.retryAfterUntil = retryAfterUntil
      reporter.markPlatformStatus('chatgpt', 'rate_limited')
      return
    }
    if (previous?.deferred) scheduleState.deferred = previous.deferred
    const checkpoint = await loadProgress(catchUp)
    throwIfExportCancelled(signal)
    if (!windowOpen()) return
    if (catchUp) scheduleState.lastAttemptAt = previous?.lastAttemptAt ?? 0
    else await persistSchedule()
    throwIfExportCancelled(signal)
    if (!windowOpen()) return
    const tab = await chrome.tabs.create({ url: PLATFORM_URLS.chatgpt, active: false })
    tabId = tab.id
    if (tabId === undefined) throw new Error('Could not open the ChatGPT tab')
    await registerScheduledRunTab(runId, tabId)
    await waitForTabComplete(tabId, 30_000, signal)
    const loadedTab = await chrome.tabs.get(tabId).catch(() => undefined)
    if (isLikelyProviderLoginUrl('chatgpt', loadedTab?.url)) {
      await stopOnRestriction({ reason: 'authentication_required' })
      return
    }
    await waitForContentScript(tabId, 'chatgpt', 10_000, signal)
    throwIfExportCancelled(signal)

    if (!windowOpen()) return
    let page: RecentChatGptPage
    if (catchUp?.action === 'apply') {
      const plan = checkpoint.plan!
      page = { items: plan.items, hasMore: plan.hasMore }
    } else {
      const list: RecentResponse<RecentChatGptPage> | undefined = await chrome.tabs.sendMessage(
        tabId,
        {
          type: 'FETCH_RECENT_CHATGPT_PAGE',
          ...(catchUp
            ? { data: { offset: checkpoint.offset } }
            : runDeadline
              ? { data: { deadline: runDeadline } }
              : {})
        }
      )
      if (list?.meta?.windowClosed === true) {
        status.lastRunWindowClosed = true
        return
      }
      if (await stopOnRestriction(list?.meta?.restriction)) return
      throwIfExportCancelled(signal)
      if (list?.error || !Array.isArray(list?.data?.items)) {
        throw new Error('Could not read the ChatGPT metadata page')
      }
      page = list.data
    }
    const progress = await planPage(checkpoint, page, runStartedAt, catchUp)
    const { eligible } = progress
    status.recentChatGpt = progress.status
    reporter.markPlatformStatus('chatgpt', 'ready')

    if (catchUp?.action === 'preview') return
    const cap = recentChatGptMaxPerRun(config.platforms.chatgpt)
    const pacer = new ScheduledRequestPacer(config.requestDelayMs)
    // Keep only failed versions that are still eligible on this page. Give
    // untried versions priority, then revisit the oldest failed attempt first.
    const deferred = scheduleState.deferred ?? {}
    const current = Object.fromEntries(
      eligible
        .filter(item => deferred[item.id]?.version === item.updatedAt)
        .map(item => [item.id, deferred[item.id]])
    )
    if (!catchUp) {
      if (Object.keys(current).length) scheduleState.deferred = current
      else delete scheduleState.deferred
      if (Object.keys(current).length !== Object.keys(deferred).length) await persistSchedule()
    }
    const defer = async (id: string, version: number) => {
      if (catchUp) {
        const plan = checkpoint.plan!
        plan.items = [...plan.items.filter(item => item.id !== id), { id, updatedAt: version }]
        await progress.save()
        return
      }
      current[id] = { version, attemptedAt: runStartedAt }
      scheduleState.deferred = current
      await persistSchedule()
    }
    if (catchUp) {
      const order = checkpoint.plan!.items.map(item => item.id)
      eligible.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id))
    } else
      eligible.sort((a, b) => (current[a.id]?.attemptedAt ?? 0) - (current[b.id]?.attemptedAt ?? 0))

    let consecutiveItemFailures = 0
    const stopAfterItemFailure = async (
      reason: ScheduledExportFailureReason,
      id: string,
      version: number
    ) => {
      fail(reason)
      await defer(id, version)
      consecutiveItemFailures += 1
      if (consecutiveItemFailures < RECENT_CHATGPT_CONSECUTIVE_FAILURE_LIMIT) return false
      status.recentChatGpt!.stoppedAfterConsecutiveFailures = true
      reporter.markPlatformStatus('chatgpt', 'error')
      return true
    }

    const ready = eligible.filter(item => item.updatedAt <= runStartedAt)
    for (const item of ready.slice(0, cap)) {
      if (budget.remaining === 0) break
      await pacer.waitForTurn(signal)
      if (!(await readActiveRecentSettings(catchUp))) break
      throwIfExportCancelled(signal)
      if (!windowOpen()) break
      if (!budget.tryClaim()) break
      status.recentChatGpt.pending -= 1
      void reporter.persist()

      const detail: RecentResponse<Conversation | null> | undefined = await chrome.tabs.sendMessage(
        tabId,
        {
          type: 'FETCH_RECENT_CHATGPT_DETAIL',
          data: { id: item.id, ...(runDeadline ? { deadline: runDeadline } : {}) }
        }
      )
      if (detail?.meta?.windowClosed === true) {
        status.lastRunWindowClosed = true
        break
      }
      if (await stopOnRestriction(detail?.meta?.restriction)) break
      throwIfExportCancelled(signal)
      if (detail?.error || detail?.data === undefined) {
        reporter.markPlatformStatus('chatgpt', 'error')
        fail('detail_unavailable')
        break
      }
      if (detail.data === null) {
        if (await stopAfterItemFailure('detail_unavailable', item.id, item.updatedAt)) break
        continue
      }

      const conversation = detail.data
      // Scheduled checks have a fixed window. A manual batch can accept
      // newer activity that arrived during the delay between requests.
      const version = conversation.providerUpdatedAt
      if (
        conversation.platform !== 'chatgpt' ||
        conversation.source !== 'api' ||
        isTranscriptVerified(conversation) !== true ||
        !hasUsableConversation(conversation, item.id) ||
        version === undefined ||
        !Number.isFinite(version) ||
        version < item.updatedAt ||
        (!catchUp && version > runStartedAt)
      ) {
        if (await stopAfterItemFailure('detail_incomplete', item.id, item.updatedAt)) break
        continue
      }

      if (catchUp && version > Date.now()) {
        status.recentChatGpt.pending += 1
        // The bounded inventory may have dropped this ID. The plan still retains it.
        if (checkpoint.pending[item.id] !== undefined)
          checkpoint.pending[item.id] = Math.max(checkpoint.pending[item.id], version)
        await defer(item.id, version)
        continue
      }

      const exportSettings = await readActiveRecentSettings(catchUp)
      if (!exportSettings || !windowOpen()) break
      const exportOptions = {
        ...buildScheduledExportOptions('markdown', exportSettings),
        safeShare: exportSettings.safeShare === true,
        mergeProgressUpdates: false
      }
      const exportedAt = Date.now()
      let markdown: string
      try {
        const title = conversation.title.replace(/\s*[\r\n]+\s*/g, ' ').trim()
        await loadLocale(exportOptions.locale)
        markdown = conversationToMarkdown(
          { ...conversation, title },
          { ...exportOptions, exportedAt, providerUpdatedAt: version }
        )
      } catch {
        if (await stopAfterItemFailure('serialization_failed', item.id, item.updatedAt)) break
        continue
      }

      const stamp = new Date(version).toISOString().replace(/:/g, '-')
      const filenameId = exportOptions.safeShare ? crypto.randomUUID() : item.id
      const filename = `${RECENT_CHATGPT_STAGING_FOLDER}/${filenameId}-${stamp}.md`
      let startedId: number | undefined
      try {
        if (!windowOpen()) break
        const id = await downloadBackgroundPayload(
          markdown,
          'text/markdown',
          { filename, saveAs: false, conflictAction: 'uniquify' },
          {
            signal,
            onStarted: async id => {
              startedId = id
              await retainPendingDownload(id, {
                kind: 'recent-chatgpt',
                id: item.id,
                providerUpdatedAt: version,
                expectedFilename: filename
              })
              await registerScheduledRunDownload(runId, id)
            }
          }
        )
        try {
          await completePendingDownload(id)
        } catch (error) {
          fail('history_write_failed')
          if (error instanceof RecentChatGptStagingPathError) {
            await defer(item.id, item.updatedAt)
          }
          break
        }
      } catch (error) {
        if (isExportCancelledError(error)) throw error
        fail(classifyScheduledDownloadFailure(error))
        break
      } finally {
        if (startedId !== undefined && runId) {
          await releaseScheduledRunResource(runId, 'downloadIds', startedId)
        }
      }
      // The browser receipt is already durable. A checkpoint write failure cannot undo it.
      consecutiveItemFailures = 0
      status.lastRunExported += 1
      await progress.complete(item.id, version)
      void reporter.persist()
    }
    await progress.finish()
  } catch (error) {
    if (isExportCancelledError(error) || signal?.aborted) {
      status.lastRunCancelled = true
    } else {
      reporter.markPlatformStatus('chatgpt', 'error')
      status.lastRunError =
        error instanceof HistoryCheckError
          ? error.message
          : 'The recent ChatGPT check could not finish.'
      if (
        previousPage &&
        error instanceof HistoryCheckError &&
        (error.reason === 'preview' || error.reason === 'checkpoint')
      ) {
        delete previousPage.previewId
      }
    }
  } finally {
    const page = status.recentChatGpt
    if (page?.discovered !== undefined) {
      // Any interruption leaves the unfinished item deferred.
      page.pending =
        page.discovered - (page.skipped ?? 0) - (page.downloaded ?? 0) - (page.failed ?? 0)
    }
    // A blocked check has no new page. Keep the previous page and its resume
    // token separate from the current run's failure and retry status.
    if (status.recentChatGpt.discovered === undefined && previousPage?.discovered !== undefined) {
      status.recentChatGpt = {
        ...previousPage,
        retryAfterUntil: status.recentChatGpt.retryAfterUntil
      }
    }
    if (tabId !== undefined) {
      await chrome.tabs.remove(tabId).catch(() => undefined)
      if (runId) await releaseScheduledRunResource(runId, 'tabIds', tabId)
    }
  }
}
