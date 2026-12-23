/**
 * Per-conversation detail fetch used by foreground bulk export: ask the
 * provider tab first, then (except for Claude) fall back to a background tab.
 */

import type { MutableRefObject } from 'react'
import { hasUsableConversation } from '../../core/bulk-conversation'
import { throwIfExportCancelled } from '../../core/export-cancel'
import { ProviderRateLimitError, readRateLimit } from '../../core/provider-rate-limit'
import type { Conversation, ConversationListItem } from '../../core/types'
import { isExportablePlatform } from '../../core/scheduled-export'
import { fetchConversationInPage } from './in-page-fetch'
import { sendBackgroundMessage } from '../../platform/background-messages'

interface FetcherOptions {
  tabId: number
  signal: AbortSignal
  activeBackgroundFetchIdsRef: MutableRefObject<Set<string>>
  backgroundFetchSequenceRef: MutableRefObject<number>
}

export function createConversationFetcher({
  tabId,
  signal,
  activeBackgroundFetchIdsRef,
  backgroundFetchSequenceRef
}: FetcherOptions) {
  return async (convItem: ConversationListItem): Promise<Conversation> => {
    throwIfExportCancelled(signal)
    const { platform } = convItem
    if (!isExportablePlatform(platform)) return fetchConversationInPage(tabId, convItem, signal)
    let directError: string | null
    let directRateLimit: ReturnType<typeof readRateLimit>
    try {
      const response = await chrome.tabs.sendMessage(tabId, {
        type: 'FETCH_CONVERSATION_DETAIL',
        data: { id: convItem.id, title: convItem.title }
      })
      if (hasUsableConversation(response?.data as Conversation | null | undefined, convItem.id)) {
        return response.data as Conversation
      }
      directError = typeof response?.error === 'string' ? response.error : null
      directRateLimit = readRateLimit(response)
    } catch (error) {
      directError = error instanceof Error ? error.message : null
      directRateLimit = readRateLimit(error)
    }

    // A throttled direct read must never open the background-tab fallback: that
    // adds provider load. Let the bulk loop back off and retry this item.
    if (directRateLimit.rateLimited) throw new ProviderRateLimitError(directRateLimit.retryAfterMs)

    // Claude's page uses the same authoritative API path and its live DOM
    // is virtualized, so opening another tab cannot safely recover detail.
    // Skipping that fallback also prevents repeated API calls during a
    // provider outage or authentication failure.
    if (convItem.platform === 'claude') {
      throw new Error(
        directError ||
          `Could not verify complete Claude content for ${convItem.title || 'this conversation'}`
      )
    }

    throwIfExportCancelled(signal)
    const requestId = `popup-detail-${Date.now()}-${++backgroundFetchSequenceRef.current}`
    activeBackgroundFetchIdsRef.current.add(requestId)
    try {
      const backgroundResponse = await sendBackgroundMessage({
        type: 'FETCH_CONVERSATION_DETAIL_IN_BACKGROUND_TAB',
        data: { item: { ...convItem, platform }, requestId }
      })
      throwIfExportCancelled(signal)
      const backgroundRateLimit = readRateLimit(backgroundResponse)
      if (backgroundRateLimit.rateLimited)
        throw new ProviderRateLimitError(backgroundRateLimit.retryAfterMs)
      if (
        hasUsableConversation(
          backgroundResponse?.data as Conversation | null | undefined,
          convItem.id
        )
      ) {
        // hasUsableConversation only returns true for a present conversation.
        return backgroundResponse?.data as Conversation
      }
    } finally {
      activeBackgroundFetchIdsRef.current.delete(requestId)
    }

    throw new Error(`Could not load real content for ${convItem.title || 'this conversation'}`)
  }
}
