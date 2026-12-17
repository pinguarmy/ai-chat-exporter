/**
 * Export-time image download through an open provider tab (ChatGPT, Grok)
 * or the extension background (Gemini and ChatGPT web images, see platform/image-host-access.ts).
 *
 * The provider page's content script holds the user's session (cookies and
 * the parser's in-memory token), so the exporter (popup, preview tab or
 * background worker) asks a tab of that provider for each image with a
 * RESOLVE_ASSET message. Without a reachable tab the export proceeds with
 * "could not be downloaded" placeholders. Nothing leaves the device and
 * nothing here logs references, URLs or bytes.
 */
import type { AttachmentAssetRef, Conversation, ExportOptions } from '../core/types'
import {
  hasPendingAssets,
  isBackgroundAssetRef,
  markPendingAssetsFailed,
  resolveConversationAssets,
  shouldResolveExportAssets,
  type AssetFetcher,
  type AssetFetchOutcome
} from '../core/asset-resolution'
import { isExportCancelledError } from '../core/export-cancel'
import { sendBackgroundMessage } from './background-messages'

/** Providers whose images are downloaded by their own page (content script). */
type TabAssetProvider = Exclude<AttachmentAssetRef['provider'], 'gemini'>

const PROVIDER_TAB_URLS: Record<TabAssetProvider, string[]> = {
  chatgpt: ['https://chatgpt.com/*', 'https://chat.openai.com/*'],
  grok: ['https://grok.com/*', 'https://www.grok.com/*']
}

/** Upper bound for one tab round trip (the page applies its own request timeouts). */
const TAB_REQUEST_TIMEOUT_MS = 60_000

function isOutcome(value: unknown): value is AssetFetchOutcome {
  const status = (value as { status?: unknown } | null)?.status
  return status === 'resolved' || status === 'failed' || status === 'rate_limited'
}

async function candidateTabs(
  provider: TabAssetProvider,
  conversationId: string | undefined,
  preferTabId: number | undefined
): Promise<number[]> {
  let tabs: chrome.tabs.Tab[]
  try {
    tabs = await chrome.tabs.query({ url: PROVIDER_TAB_URLS[provider] })
  } catch {
    return []
  }
  const score = (tab: chrome.tabs.Tab) =>
    (tab.id === preferTabId ? 8 : 0) +
    (conversationId && tab.url?.includes(`/c/${conversationId}`) ? 4 : 0) +
    (tab.active ? 2 : 0) +
    (tab.discarded ? -16 : 0)
  return tabs
    .filter(tab => typeof tab.id === 'number')
    .sort((a, b) => score(b) - score(a))
    .map(tab => tab.id!)
}

async function askTab(tabId: number, ref: AttachmentAssetRef): Promise<AssetFetchOutcome | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const response = await Promise.race([
      chrome.tabs.sendMessage(tabId, { type: 'RESOLVE_ASSET', data: { ref } }),
      new Promise<undefined>(resolve => {
        timer = setTimeout(() => resolve(undefined), TAB_REQUEST_TIMEOUT_MS)
      })
    ])
    const data = (response as { data?: unknown } | undefined)?.data
    return isOutcome(data) ? data : null
  } catch {
    // No content script in this tab (or it was closed/discarded).
    return null
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * A fetcher that sends each request to the first provider tab that answers,
 * and keeps using that tab for the rest of the conversation.
 */
export function createProviderTabAssetFetcher(
  conversationId: string | undefined,
  preferTabId?: number
): AssetFetcher {
  const tabs = new Map<TabAssetProvider, Promise<number[]>>()
  return async ref => {
    if (isBackgroundAssetRef(ref)) return { status: 'failed', reason: 'unavailable' }
    let candidates = tabs.get(ref.provider)
    if (!candidates) {
      const refConversationId = 'conversationId' in ref ? ref.conversationId : undefined
      candidates = candidateTabs(ref.provider, refConversationId ?? conversationId, preferTabId)
      tabs.set(ref.provider, candidates)
    }
    const ids = await candidates
    while (ids.length) {
      const outcome = await askTab(ids[0], ref)
      if (outcome) return outcome
      ids.shift()
    }
    return { status: 'failed', reason: 'no_provider_tab' }
  }
}

/** Gemini and ChatGPT web images through the background worker (from popup and preview pages). */
export const resolveAssetThroughBackground: AssetFetcher = async ref => {
  if (!isBackgroundAssetRef(ref)) return { status: 'failed', reason: 'invalid_reference' }
  try {
    const response = await sendBackgroundMessage({
      type: 'RESOLVE_BACKGROUND_ASSET',
      data: { ref }
    })
    return isOutcome(response?.data) ? response.data : { status: 'failed', reason: 'unavailable' }
  } catch {
    return { status: 'failed', reason: 'unavailable' }
  }
}

/**
 * Route each image to where its bytes can be read: ChatGPT files and Grok
 * through their provider tab, Gemini and ChatGPT web images through the
 * extension background (`background` replaces that route inside the
 * background worker itself).
 */
export function createExportAssetFetcher(
  conversationId: string | undefined,
  preferTabId?: number,
  background: AssetFetcher = resolveAssetThroughBackground
): AssetFetcher {
  const tab = createProviderTabAssetFetcher(conversationId, preferTabId)
  return (ref, signal) => (isBackgroundAssetRef(ref) ? background(ref, signal) : tab(ref, signal))
}

/**
 * The conversation to render into a PDF or ZIP: provider images downloaded
 * where possible, the rest marked as not downloaded. Returns the input
 * unchanged for Markdown, share copies, or with images turned off. Only the
 * returned copy holds image bytes; callers keep using the original for
 * history and hand-offs.
 */
export async function prepareExportAssets(
  conversation: Conversation,
  options: ExportOptions,
  control: {
    signal?: AbortSignal
    preferTabId?: number
    resolveBackgroundAsset?: AssetFetcher
  } = {}
): Promise<Conversation> {
  if (!shouldResolveExportAssets(options) || !hasPendingAssets(conversation)) return conversation
  try {
    const { conversation: resolved } = await resolveConversationAssets(
      conversation,
      createExportAssetFetcher(
        conversation.id,
        control.preferTabId,
        control.resolveBackgroundAsset
      ),
      { signal: control.signal }
    )
    return resolved
  } catch (error) {
    if (isExportCancelledError(error)) throw error
    return markPendingAssetsFailed(conversation)
  }
}
