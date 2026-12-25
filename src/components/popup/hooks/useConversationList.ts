/**
 * Account conversation list for Bulk Export: the list itself, its provenance
 * (complete vs partial), the current selection, and the bounded archive index
 * used to skip already-exported conversations.
 */

import { useRef, useState } from 'react'
import { readConversationHistory, withReadTimeout } from '../../../providers/provider-read'
import { dedupeSelectionIds } from '../../../core/bulk-selection'
import { isExportablePlatform } from '../../../core/scheduled-export'
import type { MessageKey } from '../../../core/i18n'
import type { ConversationListItem } from '../../../core/types'
import {
  detectPlatformFromUrl,
  getConversationListLoadMeta,
  targetTabs,
  type ConversationListLoadMeta
} from '../popup-utils'
import { ensureParserLoaded } from '../../../platform/on-demand-parser'
import { sendBackgroundMessage } from '../../../platform/background-messages'

export function useConversationList() {
  const [conversationList, setConversationList] = useState<ConversationListItem[]>([])
  const [conversationListMeta, setConversationListMeta] = useState<ConversationListLoadMeta | null>(
    null
  )
  const [conversationListNotice, setConversationListNotice] = useState<MessageKey | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [bulkLoading, setBulkLoading] = useState(false)
  const [exportedConversationIds, setExportedConversationIds] = useState<string[]>([])
  const listSequenceRef = useRef(0)

  /** Drop everything tied to the previous tab's list (detection saw a new tab). */
  const resetForNewTab = () => {
    ++listSequenceRef.current
    setConversationList([])
    setSelectedIds([])
    setConversationListMeta(null)
    setConversationListNotice(null)
    setBulkLoading(false)
  }

  /** Fetch conversation list via API and preserve whether the list is complete. */
  const fetchConversationList = async () => {
    const sequence = ++listSequenceRef.current
    const isLatest = () => sequence === listSequenceRef.current
    setBulkLoading(true)
    setConversationListMeta(null)
    setConversationListNotice(null)
    try {
      const [tab] = await targetTabs()
      if (!tab?.id) return
      const tabId = tab.id
      const platform = detectPlatformFromUrl(tab.url ?? '')
      if (platform) await ensureParserLoaded(tabId, platform)

      const applyList = async (
        list: ConversationListItem[],
        meta: ConversationListLoadMeta | null
      ) => {
        if (!isLatest()) return
        setConversationList(list)
        setConversationListMeta(meta)
        setSelectedIds(previous =>
          dedupeSelectionIds(previous.filter(id => list.some(item => item.id === id)))
        )
        await loadExportedConversationIds(list, isLatest)
      }

      const response = await readConversationHistory(type =>
        chrome.tabs.sendMessage(tabId, { type })
      )
      if (!isLatest()) return
      if (response.meta?.authRequired) {
        setConversationListNotice('Sign in to the provider, then refresh the conversation list.')
      } else if (response.error === 'Provider read timed out') {
        setConversationListNotice(
          'History loading timed out. Showing only visible sidebar conversations; refresh to retry.'
        )
      }
      if (platform === 'google-ai-mode' && !(response.data as unknown[] | undefined)?.length)
        setConversationListNotice('Open the AI Mode history panel, then refresh the list.')
      await applyList(
        response.data as ConversationListItem[],
        getConversationListLoadMeta(response.meta)
      )
    } catch {
      if (!isLatest()) return
      setConversationList([])
      setSelectedIds([])
      setConversationListMeta(null)
      setConversationListNotice(
        'History could not be loaded. Reload the provider page and refresh the list.'
      )
    } finally {
      if (isLatest()) setBulkLoading(false)
    }
  }

  /** Read the bounded archive index used to skip duplicate bulk selections. */
  const loadExportedConversationIds = async (
    list: ConversationListItem[],
    isLatest = () => true
  ) => {
    const sourcePlatform = list[0]?.platform
    if (!sourcePlatform || !isExportablePlatform(sourcePlatform)) {
      setExportedConversationIds([])
      return
    }
    try {
      const response = await withReadTimeout(
        sendBackgroundMessage({
          type: 'GET_EXPORTED_CONVERSATION_IDS',
          data: {
            platform: sourcePlatform,
            conversations: list.map(({ id, updatedAt }) => ({ id, updatedAt }))
          }
        }),
        5_000
      )
      if (!isLatest()) return
      setExportedConversationIds(Array.isArray(response?.data) ? response.data : [])
    } catch {
      setExportedConversationIds([])
    }
  }

  return {
    conversationList,
    conversationListMeta,
    conversationListNotice,
    selectedIds,
    setSelectedIds,
    bulkLoading,
    exportedConversationIds,
    setExportedConversationIds,
    fetchConversationList,
    resetForNewTab
  }
}

export type ConversationListState = ReturnType<typeof useConversationList>
