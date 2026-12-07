import type { BackgroundRequestOf, BackgroundResponse } from '../platform/background-messages'
import {
  initializeManualJobs,
  startManualJob,
  stopManualJob,
  type ManualReadContext
} from '../platform/manual-export-job'
import { markAsExported } from '../platform/export-history'
import {
  handleFetchConversationDetailInBackgroundTab,
  isProviderConversationUrl,
  waitForContentScript,
  waitForTabComplete
} from './background-fetch'
import { createLogger } from '../core/logger'
import { hasUsableConversation } from '../core/bulk-conversation'
import { isExportCancelledError, throwIfExportCancelled } from '../core/export-cancel'
import { readRateLimit, rateLimitedResponse } from '../core/provider-rate-limit'
import { isLikelyProviderLoginUrl, PLATFORM_URLS } from '../core/scheduled-export'
import type { Conversation, ConversationListItem, ExportablePlatform } from '../core/types'

const log = createLogger('Manual Export')

const PLATFORM_HOSTS: Record<ExportablePlatform, readonly string[]> = {
  chatgpt: ['chatgpt.com', 'chat.openai.com'],
  claude: ['claude.ai'],
  gemini: ['gemini.google.com'],
  deepseek: ['chat.deepseek.com', 'deepseek.com'],
  grok: ['grok.com', 'www.grok.com']
}

function isPlatformUrl(platform: ExportablePlatform, raw?: string): boolean {
  if (!raw) return false
  try {
    const url = new URL(raw)
    return url.protocol === 'https:' && PLATFORM_HOSTS[platform].includes(url.hostname)
  } catch {
    return false
  }
}

type ReadResult = { data?: Conversation; error?: string; meta?: unknown }

/**
 * Reads conversations for the background job through ONE provider tab per
 * platform: a tab the user already has open (never closed by us) or a single
 * inactive tab the job opens and closes itself. Each item is one
 * FETCH_CONVERSATION_DETAIL call; only when that answer is neither throttled
 * nor usable does a non-Claude item fall back to its own per-conversation tab.
 */
export function createManualProviderReader() {
  const tabs = new Map<ExportablePlatform, { tabId: number; owned: boolean }>()

  const ownedIds = () => [...tabs.values()].filter(t => t.owned).map(t => t.tabId)
  const closeQuietly = async (tabId: number) => {
    try {
      await chrome.tabs.remove(tabId)
    } catch {
      /* the tab may already be closed */
    }
  }
  const forget = async (platform: ExportablePlatform) => {
    const entry = tabs.get(platform)
    tabs.delete(platform)
    if (entry?.owned) await closeQuietly(entry.tabId)
  }

  async function acquireTab(
    platform: ExportablePlatform,
    signal: AbortSignal,
    context: ManualReadContext
  ): Promise<number> {
    const cached = tabs.get(platform)
    if (cached) {
      const alive = await chrome.tabs.get(cached.tabId).then(
        () => true,
        () => false
      )
      if (alive) return cached.tabId
      tabs.delete(platform)
      if (cached.owned) await context.onOwnedTabs(ownedIds())
    }
    // Reuse a provider tab the user already has open if its script answers.
    let candidates: chrome.tabs.Tab[] = []
    try {
      candidates = (await chrome.tabs.query({})).filter(tab => isPlatformUrl(platform, tab.url))
    } catch {
      /* fall through to opening our own tab */
    }
    for (const tab of candidates) {
      if (!tab.id) continue
      try {
        const response = await chrome.tabs.sendMessage(tab.id, { type: 'DETECT_PLATFORM' })
        if (response?.data?.platform === platform) {
          tabs.set(platform, { tabId: tab.id, owned: false })
          return tab.id
        }
      } catch {
        /* a discarded or unrelated tab */
      }
    }
    throwIfExportCancelled(signal)
    const created = await chrome.tabs.create({ url: PLATFORM_URLS[platform], active: false })
    const tabId = created.id
    if (!tabId) throw new Error('Failed to open the provider page')
    tabs.set(platform, { tabId, owned: true })
    try {
      await context.onOwnedTabs(ownedIds())
      await waitForTabComplete(tabId, 30000, signal)
      await waitForContentScript(tabId, platform, 10000, signal)
      const loaded = await chrome.tabs.get(tabId).catch(() => undefined)
      if (isLikelyProviderLoginUrl(platform, loaded?.url))
        throw new Error('Sign in to the provider to continue the export')
    } catch (error) {
      await forget(platform)
      await context.onOwnedTabs(ownedIds()).catch(() => undefined)
      throw error
    }
    return tabId
  }

  async function read(
    item: ConversationListItem,
    signal: AbortSignal,
    context: ManualReadContext
  ): Promise<ReadResult> {
    throwIfExportCancelled(signal)
    let direct: ReadResult | undefined
    let directError: string | undefined
    for (let attempt = 0; attempt < 2 && !direct; attempt++) {
      let tabId: number
      try {
        tabId = await acquireTab(item.platform, signal, context)
      } catch (error) {
        if (isExportCancelledError(error)) throw error
        return { error: error instanceof Error ? error.message : 'Provider page unavailable' }
      }
      await context.beforeRequest()
      try {
        direct = await chrome.tabs.sendMessage(tabId, {
          type: 'FETCH_CONVERSATION_DETAIL',
          data: { id: item.id, title: item.title }
        })
      } catch (error) {
        directError = error instanceof Error ? error.message : undefined
        // The tab may have been closed or navigated: drop it and try one fresh tab.
        await forget(item.platform)
        await context.onOwnedTabs(ownedIds())
      }
    }
    throwIfExportCancelled(signal)
    if (direct) {
      if (readRateLimit(direct).rateLimited) return rateLimitedResponse(direct)
      if (hasUsableConversation(direct.data as Conversation | null | undefined, item.id))
        return { data: direct.data as Conversation }
      directError = typeof direct.error === 'string' ? direct.error : directError
    } else if (readRateLimit(directError).rateLimited) {
      return rateLimitedResponse(directError)
    }
    // Claude's page uses the same authoritative API and its DOM is virtualized,
    // so another tab cannot recover detail; it would only add requests.
    if (item.platform === 'claude')
      return {
        error:
          directError ||
          `Could not verify complete Claude content for ${item.title || 'this conversation'}`
      }
    if (!isProviderConversationUrl(item.url)) return { error: 'Conversation URL is unavailable' }
    await context.beforeRequest()
    return handleFetchConversationDetailInBackgroundTab(item, signal, undefined, context.onTab)
  }

  async function release(): Promise<void> {
    const owned = ownedIds()
    tabs.clear()
    for (const tabId of owned) await closeQuietly(tabId)
  }

  return { read, release }
}

/** Restore (and reconcile) a persisted manual export job after a worker restart. */
export function initializeManualBackgroundJobs(): void {
  const reader = createManualProviderReader()
  void initializeManualJobs({
    read: reader.read,
    release: reader.release,
    record: markAsExported
  }).catch(() => log.warn('Could not restore background state; the next start will retry'))
}

export async function handleStartManualExport({
  data
}: BackgroundRequestOf<'START_MANUAL_EXPORT'>): Promise<BackgroundResponse> {
  if (
    !data?.resume &&
    (!Array.isArray(data?.items) || data.items.some(item => !isProviderConversationUrl(item.url)))
  )
    return { error: 'Invalid conversation list' }
  return { data: await startManualJob(data.items || [], data.settings!, data.resume) }
}

export async function handleStopManualExport(): Promise<BackgroundResponse> {
  await stopManualJob()
  return { data: true }
}
