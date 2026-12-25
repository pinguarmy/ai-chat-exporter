/**
 * Export history: completed-export registration, the opaque ID list used by
 * the bulk UI, and clearing history (with scheduled-run diagnostics).
 */
import type { Conversation, ExportablePlatform } from '../core/types'
import { isConversationComplete } from '../core/conversation-integrity'
import { clearPlatformHistory, getArchivedIds, markAsExported } from '../platform/export-history'
import type { ExportedConversationIdsRequest } from '../platform/background-messages'
import { ALL_PLATFORMS, isExportablePlatform } from '../core/scheduled-export'
import { SCHEDULED_STATUS_KEY, lastRunKey } from './scheduled-export'
import { createLogger, errorName } from '../core/logger'

const log = createLogger('Export History')

/**
 * Handle export request from popup
 */
export async function handleExportRequest(data: {
  conversation: Conversation
  format: string
  filename?: string
  sourceUpdatedAt?: number
}): Promise<{ data?: string; error?: string }> {
  try {
    if (
      !data?.conversation ||
      data.conversation.selection ||
      !isConversationComplete(data.conversation)
    ) {
      return { error: 'No conversation data provided' }
    }

    const { id: conversationId, platform } = data.conversation
    if (!isExportablePlatform(platform)) return { error: 'Unsupported platform' }

    // Track this completed export so scheduled scans can deduplicate it.
    await markAsExported({
      id: conversationId,
      platform,
      title: data.conversation.title,
      exportedAt: Date.now(),
      ...(Number.isFinite(data.sourceUpdatedAt) ? { sourceUpdatedAt: data.sourceUpdatedAt } : {}),
      filename: data.filename || ''
    })

    return { data: conversationId }
  } catch (error) {
    log.error(`Export request failed (${errorName(error)})`)
    return { error: 'Failed to process export request' }
  }
}

/**
 * Handle clearing export history
 */
export async function handleClearExportHistory(): Promise<{ data?: boolean; error?: string }> {
  try {
    await clearExportedHistory()
    return { data: true }
  } catch (err) {
    return { error: (err as Error).message }
  }
}

/** Expose only opaque IDs so the bulk UI can avoid re-downloading its archive. */
export async function handleGetExportedConversationIds(
  request: ExportedConversationIdsRequest
): Promise<{ data?: string[]; error?: string }> {
  if (!request || !ALL_PLATFORMS.includes(request.platform))
    return { error: 'Unsupported platform' }
  try {
    return { data: [...(await getArchivedIds(request.platform, request.conversations))] }
  } catch {
    return { error: 'Could not read export history' }
  }
}

/** Clear all exported history for a platform (or all platforms) */
export async function clearExportedHistory(platform?: ExportablePlatform): Promise<void> {
  const platforms = platform ? [platform] : ALL_PLATFORMS
  await clearPlatformHistory(platforms)

  // The options-page action is global. Clear its visible last-run diagnostics
  // as well, otherwise a successful clear still looks like the previous failed
  // run and the next automatic check remains artificially delayed.
  if (!platform) {
    await chrome.storage.local.remove([SCHEDULED_STATUS_KEY, ...ALL_PLATFORMS.map(lastRunKey)])
  }
}
