/**
 * Pure scheduled-export policy: export options, conversation resolution with
 * page fallback, failure diagnostics and conversation-list retry. Nothing here
 * owns run state, which keeps the policy unit-testable.
 */
import type {
  Conversation,
  ConversationListItem,
  ExportablePlatform,
  ExportOptions,
  ExtensionSettings,
  ScheduledExportFailureReason,
  ScheduledExportStatus
} from '../core/types'
import { mergeExtensionSettings } from '../core/types'
import { hasUsableConversation } from '../core/bulk-conversation'
import {
  delay,
  isAuthenticationRequiredError,
  isExportCancelledError,
  throwIfExportCancelled
} from '../core/scheduled-export'
import { rateLimitedResponse, readRateLimit } from '../core/provider-rate-limit'
import { prepareShareCopy } from '../core/share-copy'
import type { RunDeadline } from '../core/run-deadline'

/**
 * Build the same Markdown export policy used by interactive exports.
 */
export function buildScheduledExportOptions(
  format: ExportOptions['format'],
  settings?: Partial<ExtensionSettings>
): ExportOptions {
  const resolved = mergeExtensionSettings(settings)
  return {
    format,
    safeShare: resolved.safeShare,
    includeMetadata: resolved.includeMetadata,
    includeCodeBlocks: resolved.includeCodeBlocks,
    includeImages: resolved.includeImages,
    exportArtifacts: resolved.exportArtifacts,
    includeUploadedFiles: resolved.includeUploadedFiles,
    referenceExportMode: resolved.referenceExportMode,
    filenamePattern: resolved.filenamePattern,
    assistantDisplayName: resolved.assistantDisplayName,
    showMessageTimestamps: resolved.showMessageTimestamps,
    locale: resolved.locale
  }
}

/**
 * Filename source for scheduled Markdown. A share copy redacts the title as
 * interactive exports do and replaces the provider ID with a stable pseudonym, so
 * {id} and {full_id} stay unique per conversation and same-name overwrite keeps
 * replacing the right file without writing the provider ID.
 */
export function scheduledFilenameConversation(
  conversation: Conversation,
  safeShare: boolean
): Conversation {
  if (!safeShare) return conversation
  const key = `${conversation.platform}:${conversation.id}`
  return { ...prepareShareCopy(conversation), id: `${stableHash(key, 1)}${stableHash(key, 2)}` }
}

/** Non-cryptographic 53-bit string hash (cyrb53): a filename pseudonym, not a secret. */
function stableHash(text: string, seed: number): string {
  let h1 = 0xdeadbeef ^ seed
  let h2 = 0x41c6ce57 ^ seed
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    h1 = Math.imul(h1 ^ code, 2654435761)
    h2 = Math.imul(h2 ^ code, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507)
  h1 ^= Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507)
  h2 ^= Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0')
}

export type ScheduledConversationFetchResult = {
  data?: Conversation | null
  error?: string
  /**
   * `windowClosed`: the allowed-hours deadline passed before a provider request started.
   * `rateLimited`/`retryAfterMs`: a throttled read (see core/provider-rate-limit).
   */
  meta?: {
    windowClosed?: boolean
    rateLimited?: boolean
    retryAfterMs?: number
    [key: string]: unknown
  }
}

/** Why a run stopped without being a provider failure. */
export type ScheduledPauseReason = 'windowClosed'

export interface ScheduledConversationResolution {
  conversation: Conversation | null
  /** The initial API-detail problem, retained only as a safe aggregate category. */
  directFailureReason?:
    'rate_limited' | 'detail_unavailable' | 'detail_incomplete' | 'auth_required'
  fallbackRecovered: boolean
  /** Final failure category when neither direct detail nor page fallback is usable. */
  failureReason?: ScheduledExportFailureReason
  /** The provider's Retry-After for a rate-limited direct read, when it gave one. */
  retryAfterMs?: number
  /**
   * The allowed window closed before the detail could be read. Not a failure:
   * no failure is recorded and the conversation stays eligible next time.
   */
  pausedReason?: ScheduledPauseReason
}

/**
 * Scheduled runs begin with the fast provider API path, but must not discard a
 * conversation merely because that response is incomplete. Interactive bulk
 * export already has a page-level fallback; this keeps scheduled export on the
 * same completeness contract without retaining chat text in diagnostics.
 */
export async function resolveScheduledConversation(
  item: ConversationListItem,
  fetchDetail: () => Promise<ScheduledConversationFetchResult>,
  fetchFallback: (item: ConversationListItem) => Promise<ScheduledConversationFetchResult>,
  signal?: AbortSignal
): Promise<ScheduledConversationResolution> {
  let directResult: ScheduledConversationFetchResult
  try {
    throwIfExportCancelled(signal)
    directResult = await fetchDetail()
    throwIfExportCancelled(signal)
  } catch (error) {
    if (isExportCancelledError(error)) throw error
    directResult = readRateLimit(error).rateLimited
      ? rateLimitedResponse(error)
      : { error: 'detail request failed' }
  }

  const paused = (): ScheduledConversationResolution => ({
    conversation: null,
    fallbackRecovered: false,
    pausedReason: 'windowClosed'
  })
  if (directResult.meta?.windowClosed === true) return paused()

  const directConversation = directResult.data ?? null
  if (hasUsableConversation(directConversation, item.id)) {
    return { conversation: directConversation, fallbackRecovered: false }
  }

  // A throttled provider is already under pressure: opening a whole provider
  // page as a fallback would add exactly the load it is pushing back on. The
  // caller waits (or cools the provider down) and retries the same item.
  const rateLimit = readRateLimit(directResult)
  if (rateLimit.rateLimited) {
    return {
      conversation: null,
      directFailureReason: 'rate_limited',
      fallbackRecovered: false,
      failureReason: 'rate_limited',
      ...(rateLimit.retryAfterMs !== undefined ? { retryAfterMs: rateLimit.retryAfterMs } : {})
    }
  }

  const directFailureReason = directConversation
    ? 'detail_incomplete'
    : isAuthenticationRequiredError(directResult.error)
      ? 'auth_required'
      : 'detail_unavailable'

  if (directFailureReason === 'auth_required') {
    return {
      conversation: null,
      directFailureReason,
      fallbackRecovered: false,
      failureReason: 'authentication_required'
    }
  }

  let fallbackResult: ScheduledConversationFetchResult
  try {
    throwIfExportCancelled(signal)
    fallbackResult = await fetchFallback(item)
    throwIfExportCancelled(signal)
  } catch (error) {
    if (isExportCancelledError(error)) throw error
    fallbackResult = { error: 'page fallback failed' }
  }
  if (fallbackResult.meta?.windowClosed === true) return paused()

  const fallbackConversation = fallbackResult.data ?? null
  if (hasUsableConversation(fallbackConversation, item.id)) {
    return {
      conversation: fallbackConversation,
      directFailureReason,
      fallbackRecovered: true
    }
  }

  return {
    conversation: null,
    directFailureReason,
    fallbackRecovered: false,
    failureReason: fallbackConversation ? 'fallback_incomplete' : 'fallback_unavailable'
  }
}

/** Keep last-run diagnostics useful without persisting titles, IDs, or chat text. */
export function recordScheduledFailure(
  status: ScheduledExportStatus,
  reason: ScheduledExportFailureReason
): void {
  status.lastRunFailureBreakdown = {
    ...status.lastRunFailureBreakdown,
    [reason]: (status.lastRunFailureBreakdown?.[reason] ?? 0) + 1
  }
}

/**
 * Keep a provider-level rate-limit signal separate from failed-file counts.
 * A page fallback may still recover the current conversation, but the user
 * should know why this platform intentionally stopped starting new API reads.
 */
export function recordScheduledRateLimit(
  status: ScheduledExportStatus,
  platform: ExportablePlatform
): void {
  const platforms = status.lastRunRateLimitedPlatforms ?? (status.lastRunRateLimitedPlatforms = [])
  if (!platforms.includes(platform)) platforms.push(platform)
}

/**
 * Keep browser download failures distinguishable from errors that happen while
 * preparing the export. Browser error messages are intentionally not persisted:
 * they can include URL or filename details that are not useful in the UI.
 */
export function classifyScheduledDownloadFailure(error: unknown): ScheduledExportFailureReason {
  const message = error instanceof Error ? error.message : ''
  if (message === 'Download completion timed out') return 'download_timed_out'
  if (/^Download interrupted/.test(message)) return 'download_interrupted'
  return 'download_request_failed'
}

/**
 * Ask the content script for the conversation list, retrying a few times.
 *
 * waitForContentScript() only proves the script answers DETECT_PLATFORM; a
 * provider page can still be hydrating its history when the first list request
 * arrives, and providers whose list comes from the sidebar DOM then return an
 * empty result. A single attempt used to be masked by a fixed post-load delay;
 * retrying is both faster in the common case and more reliable in the slow one.
 *
 * Only empty/absent results are retried. A rate limit, an auth prompt, or an
 * explicit provider error is a real answer and returns immediately.
 */
/** Reply to FETCH_ALL_CONVERSATIONS as relayed by the content-script runtime. */
export interface ScheduledListResponse {
  data?: ConversationListItem[]
  error?: string
  meta?: {
    authRequired?: boolean
    windowClosed?: boolean
    rateLimited?: boolean
    retryAfterMs?: number
    [key: string]: unknown
  }
}

export async function fetchScheduledConversationList(
  tabId: number,
  signal?: AbortSignal,
  attempts = 3,
  retryDelayMs = 1000,
  sendMessage: (tabId: number, message: unknown) => Promise<ScheduledListResponse | undefined> = (
    id,
    message
  ) => chrome.tabs.sendMessage(id, message),
  /**
   * Automatic runs: checked before every attempt (including retries) and sent to
   * the content script, which checks it before every provider request. A closed
   * window answers `meta.windowClosed` instead of an empty/partial list.
   */
  runDeadline?: RunDeadline
): Promise<ScheduledListResponse | undefined> {
  let lastResponse: ScheduledListResponse | undefined
  for (let attempt = 0; attempt < attempts; attempt++) {
    throwIfExportCancelled(signal)
    if (runDeadline && Date.now() >= runDeadline.notAfter) {
      return { meta: { windowClosed: true, complete: false } }
    }
    try {
      lastResponse = await sendMessage(tabId, {
        type: 'FETCH_ALL_CONVERSATIONS',
        ...(runDeadline ? { data: { deadline: runDeadline } } : {})
      })
    } catch (error) {
      if (isExportCancelledError(error)) throw error
      lastResponse = undefined
    }

    const settled =
      lastResponse?.error ||
      lastResponse?.meta?.authRequired ||
      lastResponse?.meta?.windowClosed ||
      lastResponse?.meta?.rateLimited ||
      (Array.isArray(lastResponse?.data) && lastResponse.data.length > 0)
    if (settled) return lastResponse

    if (attempt < attempts - 1) await delay(retryDelayMs, signal)
  }
  return lastResponse
}
