/**
 * Foreground bulk export (and retry of failed items), including the hand-off
 * to the background worker for plain Markdown runs.
 */

import { useCallback, useState } from 'react'
import {
  dedupeSelectionIds,
  categorizeBulkError,
  reconcileFailedItems,
  type BulkFailedItem
} from '../../../core/bulk-selection'
import { AdaptiveThrottle, FOREGROUND_THROTTLE_LIMITS } from '../../../core/adaptive-throttle'
import {
  BULK_CONSECUTIVE_FAILURE_LIMIT,
  readRateLimit,
  type RateLimitSignal
} from '../../../core/provider-rate-limit'
import { exportConversationFile } from '../../../platform/export-download'
import { isExportablePlatform } from '../../../core/scheduled-export'
import { buildExportOptions } from '../../../core/export-options'
import { isExportCancelledError } from '../../../core/export-cancel'
import {
  analyzeConversationIntegrity,
  conversationIntegrityError,
  isConversationExportable
} from '../../../core/conversation-integrity'
import { mergeExtensionSettings } from '../../../core/types'
import type { ManualExportJob } from '../../../platform/manual-export-job'
import type {
  BackgroundListItem,
  BulkExportProgress,
  Conversation,
  ConversationListItem,
  ConversationPlatform,
  ExportFormat,
  ExtensionSettings
} from '../../../core/types'
import { createConversationFetcher } from '../bulk-fetch'
import {
  getPlatformLabel,
  requireManualJob,
  targetTabs,
  formatLocalTime,
  type Translate
} from '../popup-utils'
import type { ExportRun } from './useExportRun'
import type { PopupStatus } from './usePopupStatus'
import { sendBackgroundMessage } from '../../../platform/background-messages'

interface Options {
  T: Translate
  format: ExportFormat
  settings: ExtensionSettings | null
  selectedIds: string[]
  conversationList: ConversationListItem[]
  exportedConversationIds: string[]
  setExportedConversationIds: (update: (previous: string[]) => string[]) => void
  setManualJob: (job: ManualExportJob | null) => void
  run: ExportRun
  status: PopupStatus
}

export function useBulkExport({
  T,
  format,
  settings,
  selectedIds,
  conversationList,
  exportedConversationIds,
  setExportedConversationIds,
  setManualJob,
  run,
  status
}: Options) {
  const {
    setLoading,
    setStoppingExport,
    activeExportControllerRef,
    activeBackgroundFetchIdsRef,
    backgroundFetchSequenceRef
  } = run
  const { setError, setSuccess, setExportNotice, setExportResult } = status
  const [bulkProgress, setBulkProgress] = useState<BulkExportProgress>({
    total: 0,
    completed: 0,
    failed: 0,
    current: '',
    status: 'idle'
  })
  const [bulkFailedItems, setBulkFailedItems] = useState<BulkFailedItem[]>([])

  /** Handle bulk export or retry of failed items. */
  const handleBulkExport = useCallback(
    async (retryTargets?: BulkFailedItem[]) => {
      const isRetry = Array.isArray(retryTargets) && retryTargets.length > 0
      const targetIds = isRetry
        ? dedupeSelectionIds(retryTargets.map(f => f.id))
        : dedupeSelectionIds(selectedIds)

      if (targetIds.length === 0) {
        setError(T('No conversations selected'))
        return
      }

      const targetConversations = targetIds
        .map(id => conversationList.find(conversation => conversation.id === id))
        .filter((conversation): conversation is ConversationListItem => !!conversation)

      if (targetConversations.length === 0) {
        setError(T('No conversations selected'))
        return
      }

      const skipAlreadyExported = settings?.skipAlreadyExported ?? true
      const eligibleConversations =
        skipAlreadyExported && !isRetry
          ? targetConversations.filter(item => !exportedConversationIds.includes(item.id))
          : targetConversations

      if (eligibleConversations.length === 0) {
        setError(
          T(
            'All selected conversations are already archived. Turn off duplicate protection to export them again.'
          )
        )
        return
      }

      // A new run supersedes every previous outcome — error, success, neutral
      // notice, current-chat receipt, stale progress/results. This reset must
      // happen before the background-job branch as well, which returns early.
      setError(null)
      setSuccess(null)
      setExportNotice(null)
      setExportResult(null)
      setBulkProgress({
        total: 0,
        completed: 0,
        failed: 0,
        current: '',
        status: 'idle'
      })
      // A retry keeps its failed list visible until the fresh results are
      // reconciled against it at the end of the run.
      if (!isRetry) {
        setBulkFailedItems([])
      }

      const backgroundItems = eligibleConversations.filter((item): item is BackgroundListItem =>
        isExportablePlatform(item.platform)
      )
      // Chats read in the user's tab cannot be verified: they are saved as
      // labelled copies and never enter the export history.
      const readInPage = backgroundItems.length < eligibleConversations.length
      if (format === 'markdown' && !settings?.askForSaveLocation && !readInPage) {
        setLoading(true)
        try {
          const result = await sendBackgroundMessage({
            type: 'START_MANUAL_EXPORT',
            data: { items: backgroundItems, settings: mergeExtensionSettings(settings || {}) }
          })
          if (result?.error) throw new Error(result.error)
          setManualJob(requireManualJob(result))
        } catch (err) {
          setError(err instanceof Error ? err.message : T('Export failed'))
        } finally {
          setLoading(false)
        }
        return
      }
      const controller = new AbortController()
      activeExportControllerRef.current = controller
      setLoading(true)
      setStoppingExport(false)

      setBulkProgress({
        total: eligibleConversations.length,
        completed: 0,
        failed: 0,
        current: '',
        status: 'fetching'
      })

      try {
        const [tab] = await targetTabs()
        if (!tab?.id) throw new Error('No active tab')

        const exportOptions = buildExportOptions(format, settings ?? undefined)
        if (format === 'pdf') exportOptions.pdfRenderMode = 'bulk'
        if (readInPage) {
          exportOptions.archiveBundle = false
          exportOptions.includeRawPayload = false
        }

        const fetchConversation = createConversationFetcher({
          tabId: tab.id,
          signal: controller.signal,
          activeBackgroundFetchIdsRef,
          backgroundFetchSequenceRef
        })

        // One throttle per provider in this run. Every provider read, including
        // the prefetch of the next conversation, waits for its turn first.
        const throttles = new Map<ConversationPlatform, AdaptiveThrottle>()
        const throttleFor = (platform: ConversationPlatform) => {
          let throttle = throttles.get(platform)
          if (!throttle) {
            throttle = new AdaptiveThrottle(platform, { limits: FOREGROUND_THROTTLE_LIMITS })
            throttles.set(platform, throttle)
          }
          return throttle
        }

        type FetchResult = { conversation?: Conversation; error?: unknown }
        const startConversationFetch = async (
          convItem: ConversationListItem
        ): Promise<FetchResult> => {
          const throttle = throttleFor(convItem.platform)
          try {
            await throttle.waitForTurn(controller.signal, resumeAt =>
              setBulkProgress(prev => ({
                ...prev,
                status: 'waiting',
                resumeAt,
                waitingPlatform: convItem.platform
              }))
            )
            setBulkProgress(prev =>
              prev.status === 'waiting'
                ? { ...prev, status: 'exporting', resumeAt: undefined, waitingPlatform: undefined }
                : prev
            )
            const conversation = await fetchConversation(convItem)
            throttle.recordSuccess()
            return { conversation }
          } catch (error) {
            return { error }
          }
        }

        let currentConversationFetch = startConversationFetch(eligibleConversations[0])
        const newlyCompletedIds: string[] = []
        const newlyFailedItems: BulkFailedItem[] = []
        let completed = 0
        let failed = 0
        let cancelled = false
        let stoppedCategory: BulkFailedItem['category'] | null = null
        let pausedUntil: number | null = null
        let pausedPlatform: ConversationPlatform | null = null
        let consecutiveFailures = 0
        items: for (let i = 0; i < eligibleConversations.length; i++) {
          if (controller.signal.aborted) {
            cancelled = true
            break
          }

          const convItem = eligibleConversations[i]
          setBulkProgress(prev => ({
            ...prev,
            current: convItem.title,
            status: prev.status === 'waiting' ? 'waiting' : 'exporting'
          }))

          let nextConversationFetch: Promise<FetchResult> | null = null
          try {
            let result = await currentConversationFetch
            // A throttled read waits (Retry-After honoured) and retries this same
            // conversation; it is not a failure. No prefetch starts meanwhile.
            for (;;) {
              if (controller.signal.aborted) {
                cancelled = true
                break items
              }
              const limit: RateLimitSignal = result.error
                ? readRateLimit(result.error)
                : { rateLimited: false }
              if (!limit.rateLimited) break
              const decision = throttleFor(convItem.platform).recordThrottle(limit.retryAfterMs)
              if (decision.action === 'pause') {
                // Keep finished files; this item and the untried ones stay
                // retryable through the normal retry flow.
                pausedUntil = decision.resumeAt
                pausedPlatform = convItem.platform
                stoppedCategory = 'rate_limited'
                failed++
                setBulkProgress(prev => ({ ...prev, failed: prev.failed + 1 }))
                for (const rest of eligibleConversations.slice(i))
                  newlyFailedItems.push({ id: rest.id, category: 'rate_limited' })
                break items
              }
              setBulkProgress(prev => ({
                ...prev,
                status: 'waiting',
                resumeAt: decision.resumeAt,
                waitingPlatform: convItem.platform
              }))
              result = await startConversationFetch(convItem)
            }
            if (result.error) throw result.error
            if (!result.conversation)
              throw new Error(
                `Could not load real content for ${convItem.title || 'this conversation'}`
              )

            // Prefetch only after a successful read, so no read starts while the
            // provider is pushing back or the run is about to stop on failures.
            nextConversationFetch =
              i + 1 < eligibleConversations.length
                ? startConversationFetch(eligibleConversations[i + 1])
                : null

            const conv = result.conversation
            const integrity = analyzeConversationIntegrity(conv)
            if (!readInPage && !isConversationExportable(conv))
              throw new Error(conversationIntegrityError(integrity))

            await exportConversationFile(conv, exportOptions, settings ?? undefined, {
              signal: controller.signal,
              index: i + 1,
              sourceUpdatedAt: convItem.updatedAt
            })

            setBulkProgress(prev => ({ ...prev, completed: prev.completed + 1 }))
            completed++
            consecutiveFailures = 0
            newlyCompletedIds.push(conv.id)
            if (!readInPage)
              setExportedConversationIds(previous =>
                previous.includes(conv.id) ? previous : [...previous, conv.id]
              )
            currentConversationFetch = nextConversationFetch ?? currentConversationFetch
          } catch (err) {
            if (controller.signal.aborted || isExportCancelledError(err)) {
              cancelled = true
              break
            }
            const category = categorizeBulkError(err)
            newlyFailedItems.push({ id: convItem.id, category })
            setBulkProgress(prev => ({ ...prev, failed: prev.failed + 1 }))
            failed++
            consecutiveFailures++
            if (consecutiveFailures >= BULK_CONSECUTIVE_FAILURE_LIMIT) {
              // Stop adding provider pressure. Keep the untried items retryable
              // through the normal retry flow instead of hammering the provider.
              stoppedCategory = category
              for (const rest of eligibleConversations.slice(i + 1))
                newlyFailedItems.push({ id: rest.id, category })
              break
            }
            currentConversationFetch =
              nextConversationFetch ??
              (i + 1 < eligibleConversations.length
                ? startConversationFetch(eligibleConversations[i + 1])
                : currentConversationFetch)
          }
        }

        if (isRetry) {
          setBulkFailedItems(prev =>
            reconcileFailedItems(prev, newlyCompletedIds, newlyFailedItems)
          )
        } else {
          setBulkFailedItems(newlyFailedItems)
        }

        if (cancelled) {
          setBulkProgress(prev => ({
            ...prev,
            status: 'cancelled',
            current: '',
            resumeAt: undefined,
            waitingPlatform: undefined
          }))
          setExportNotice(T('Export stopped. Completed files were kept.'))
        } else if (stoppedCategory) {
          setBulkProgress(prev => ({
            ...prev,
            status: 'error',
            current: '',
            resumeAt: undefined,
            waitingPlatform: undefined
          }))
          setError(
            stoppedCategory === 'rate_limited'
              ? T(
                  '{0} is still limiting requests. Export paused; use Retry failed after {1}.',
                  getPlatformLabel(pausedPlatform) ?? T('The provider'),
                  formatLocalTime(pausedUntil ?? Date.now())
                )
              : T(
                  'Several conversations failed in a row. Export paused; check the provider page, then use Retry failed.'
                )
          )
        } else if (completed === 0 && failed > 0) {
          setBulkProgress(prev => ({ ...prev, status: 'error' }))
          setError(T('Bulk export failed'))
        } else {
          setBulkProgress(prev => ({ ...prev, status: 'done' }))
          setSuccess(
            failed > 0
              ? T('Bulk export completed with some failures.')
              : T('Bulk export completed!')
          )
        }
      } catch (err) {
        if (controller.signal.aborted || isExportCancelledError(err)) {
          setBulkProgress(prev => ({ ...prev, status: 'cancelled', current: '' }))
          setExportNotice(T('Export stopped. Completed files were kept.'))
        } else {
          setBulkProgress(prev => ({ ...prev, status: 'error' }))
          setError(err instanceof Error ? err.message : T('Bulk export failed'))
        }
      } finally {
        if (activeExportControllerRef.current === controller)
          activeExportControllerRef.current = null
        activeBackgroundFetchIdsRef.current.clear()
        setStoppingExport(false)
        setLoading(false)
      }
    },
    [
      selectedIds,
      conversationList,
      format,
      settings,
      exportedConversationIds,
      T,
      // Stable state setters and refs, listed for completeness.
      setLoading,
      setStoppingExport,
      activeExportControllerRef,
      activeBackgroundFetchIdsRef,
      backgroundFetchSequenceRef,
      setError,
      setSuccess,
      setExportNotice,
      setExportResult,
      setExportedConversationIds,
      setManualJob
    ]
  )

  const handleRetryFailed = () => {
    if (bulkFailedItems.length === 0) return
    void handleBulkExport(bulkFailedItems)
  }

  return { bulkProgress, bulkFailedItems, handleBulkExport, handleRetryFailed }
}

export type BulkExport = ReturnType<typeof useBulkExport>
