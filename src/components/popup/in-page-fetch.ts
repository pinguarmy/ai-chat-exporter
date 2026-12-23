/**
 * Bulk reads for a provider whose chats can only be read inside the user's own
 * tab (Google AI Mode): there is no transcript request and no host permission
 * for a background tab, so the page's parser loads each chat and reads it.
 */
import { ensureParserLoaded } from '../../platform/on-demand-parser'
import { asUnverifiedCopy } from '../../core/export-scope'
import { throwIfExportCancelled } from '../../core/export-cancel'
import { ProviderRateLimitError, readRateLimit } from '../../core/provider-rate-limit'
import type { Conversation, ConversationListItem } from '../../core/types'
import { detectPlatformFromUrl } from './popup-utils'

/** Opening a chat may reload the page, which ends the injected parser. */
const MAX_ATTEMPTS = 4
const POLL_MS = 300
const LOAD_TIMEOUT_MS = 20_000
/** Longer than the popup waits by itself, so the run pauses for the user. */
const CHALLENGE_PAUSE_MS = 30 * 60_000

/** Settle with `work`, or reject as soon as the user stops the export. */
async function abortable<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  throwIfExportCancelled(signal)
  let onAbort = () => {}
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => {
      try {
        throwIfExportCancelled(signal)
      } catch (error) {
        reject(error)
      }
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
  try {
    return await Promise.race([work, aborted])
  } finally {
    signal.removeEventListener('abort', onAbort)
  }
}

const delay = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

function isGoogleChallenge(url: string | undefined): boolean {
  try {
    return new URL(url ?? '').pathname.startsWith('/sorry/')
  } catch {
    return false
  }
}

async function loadedTab(tabId: number, signal: AbortSignal): Promise<chrome.tabs.Tab> {
  const deadline = Date.now() + LOAD_TIMEOUT_MS
  for (;;) {
    const tab = await abortable(chrome.tabs.get(tabId), signal)
    if (tab.status !== 'loading') return tab
    if (Date.now() >= deadline) throw new Error('Provider read timed out')
    await abortable(delay(POLL_MS), signal)
  }
}

export async function fetchConversationInPage(
  tabId: number,
  item: ConversationListItem,
  signal: AbortSignal
): Promise<Conversation> {
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    const tab = await loadedTab(tabId, signal)
    // Google asks for a human check: stop opening chats until the user did it.
    if (isGoogleChallenge(tab.url)) throw new ProviderRateLimitError(CHALLENGE_PAUSE_MS)
    if (detectPlatformFromUrl(tab.url ?? '') !== item.platform)
      throw new Error('The tab no longer shows this provider.')
    let response: { data?: Conversation | null; error?: string } | undefined
    try {
      await abortable(ensureParserLoaded(tabId, item.platform), signal)
      response = await abortable(
        chrome.tabs.sendMessage(tabId, {
          type: 'FETCH_CONVERSATION_DETAIL',
          data: { id: item.id, title: item.title }
        }),
        signal
      )
    } catch {
      throwIfExportCancelled(signal)
      // The page was replaced while it opened the chat; read the new page.
      await abortable(delay(POLL_MS), signal)
      continue
    }
    const limit = readRateLimit(response)
    if (limit.rateLimited) throw new ProviderRateLimitError(limit.retryAfterMs)
    if (response?.error) throw new Error(response.error)
    const conversation = response?.data
    if (conversation?.id !== item.id || !conversation.messages.some(m => m.content.trim()))
      throw new Error('Could not load real content for this conversation')
    return asUnverifiedCopy(conversation)
  }
  throw new Error('Could not load real content for this conversation')
}
