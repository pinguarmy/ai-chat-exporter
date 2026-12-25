/**
 * Scheduled export: on each alarm, every enabled platform whose interval has
 * elapsed is exported in turn. A platform run opens the provider in an
 * inactive tab, lists conversations, reads each one (falling back to its own
 * page when the API detail is incomplete) and downloads Markdown.
 *
 * Status never stores conversation titles, IDs, text or raw provider errors.
 */
import type {
  Conversation,
  BackgroundListItem,
  ConversationListItem,
  ExportablePlatform,
  ExtensionSettings,
  ScheduledExportPlatformState,
  ScheduledExportSettings,
  ScheduledExportStatus,
  SettingsStorage
} from '../core/types'
import { DEFAULT_SETTINGS, mergeExtensionSettings } from '../core/types'
import {
  ALL_PLATFORMS,
  PLATFORM_URLS,
  delay,
  isAuthenticationRequiredError,
  isExportCancelledError,
  isLikelyProviderLoginUrl,
  mergeScheduledExportSettings,
  throwIfExportCancelled
} from '../core/scheduled-export'
import { hasUsableConversation } from '../core/bulk-conversation'
import { buildExportOptions } from '../core/export-options'
import { conversationToMarkdown } from '../core/export-markdown'
import { generateFilename } from '../core/filename'
import { buildDownloadFilename } from '../core/download-path'
import { prepareShareCopy } from '../core/share-copy'
import { loadLocale } from '../core/i18n'
import { readRateLimit } from '../core/provider-rate-limit'
import { BASE_REQUEST_INTERVAL_MS } from '../core/adaptive-throttle'
import { downloadBackgroundPayload } from '../platform/download-completion'
import { getArchivedIds, markAsExported } from '../platform/export-history'
import {
  handleFetchConversationDetailInBackgroundTab,
  waitForContentScript,
  waitForTabComplete
} from './background-fetch'
import { createLogger } from '../core/logger'

const log = createLogger('Scheduled Export')

export const SCHEDULED_STATUS_KEY = 'scheduledExportStatus'
export const lastRunKey = (platform: ExportablePlatform) => `scheduledExport-lastRun-${platform}`

/** A throttle shorter than this is waited out in the run; a longer one pauses the platform. */
const MAX_IN_RUN_WAIT_MS = 2 * 60_000
/** Shortest pause after a provider throttles a scheduled run. */
const MIN_COOLDOWN_MS = 15 * 60_000

let activeRun: AbortController | null = null

/** True while a scheduled run is active in this service-worker lifetime. */
export function isScheduledRunActive(): boolean {
  return activeRun !== null
}

export async function getScheduledExportSettings(): Promise<ScheduledExportSettings> {
  try {
    const { settings } = await chrome.storage.local.get<SettingsStorage>('settings')
    return mergeScheduledExportSettings(settings?.scheduledExport)
  } catch {
    return mergeScheduledExportSettings()
  }
}

async function getExtensionSettings(): Promise<ExtensionSettings> {
  try {
    const { settings } = await chrome.storage.local.get<SettingsStorage>('settings')
    return mergeExtensionSettings(settings)
  } catch {
    return DEFAULT_SETTINGS
  }
}

async function readStatus(): Promise<ScheduledExportStatus | undefined> {
  const stored = await chrome.storage.local.get(SCHEDULED_STATUS_KEY)
  return stored[SCHEDULED_STATUS_KEY] as ScheduledExportStatus | undefined
}

/** Start a run unless one is active. `force` (Run now) ignores due times and cooldowns. */
export function startScheduledExport(force: boolean): boolean {
  if (activeRun) return false
  const controller = new AbortController()
  activeRun = controller
  void runScheduledExports(force, controller.signal)
    .catch(() => log.error('Scheduled run stopped unexpectedly'))
    .finally(() => {
      if (activeRun === controller) activeRun = null
    })
  return true
}

export async function handleScheduledExportRun(): Promise<{ data?: boolean; error?: string }> {
  return startScheduledExport(true) ? { data: true } : { error: 'Scheduled export already running' }
}

export async function handleScheduledExportStop(): Promise<{ data?: boolean; error?: string }> {
  if (activeRun) {
    activeRun.abort()
    return { data: true }
  }
  // A restarted worker has no run in memory; close a status it left "running".
  try {
    const status = await readStatus()
    if (!status?.isRunning) return { data: false }
    await chrome.storage.local.set({
      [SCHEDULED_STATUS_KEY]: {
        ...status,
        isRunning: false,
        currentPlatform: undefined,
        lastRunCancelled: true,
        lastRunFinishedAt: Date.now()
      }
    })
    return { data: true }
  } catch (error) {
    return { error: error instanceof Error ? error.message : 'Could not stop scheduled export' }
  }
}

async function runScheduledExports(force: boolean, signal: AbortSignal): Promise<void> {
  const config = await getScheduledExportSettings()
  if (!config.enabled && !force) return

  const now = Date.now()
  const previous = await readStatus()
  const lastRuns = await chrome.storage.local.get(ALL_PLATFORMS.map(lastRunKey))
  const due = ALL_PLATFORMS.filter(platform => {
    if (!config.platforms[platform].enabled) return false
    if (force) return true
    const retryAt = previous?.platformStatuses?.[platform]?.retryAt ?? 0
    const lastRun = Number(lastRuns[lastRunKey(platform)]) || 0
    return now >= retryAt && now - lastRun >= config.intervalMinutes * 60_000
  })
  if (due.length === 0) return

  const status: ScheduledExportStatus = {
    isRunning: true,
    lastRunAt: now,
    lastRunExported: 0,
    lastRunFailed: 0,
    platformStatuses: previous?.platformStatuses
  }
  let writes = Promise.resolve()
  const save = () => {
    const snapshot = structuredClone(status)
    writes = writes
      .then(() => chrome.storage.local.set({ [SCHEDULED_STATUS_KEY]: snapshot }))
      .catch(() => undefined)
    return writes
  }

  await save()
  try {
    for (const platform of due) {
      if (signal.aborted) break
      status.currentPlatform = platform
      void save()
      const advance = await runPlatform(platform, config, status, save, signal)
      if (advance) await chrome.storage.local.set({ [lastRunKey(platform)]: now })
    }
  } catch (error) {
    if (!isExportCancelledError(error))
      status.lastRunError = 'The scheduled export queue stopped unexpectedly.'
  } finally {
    status.isRunning = false
    status.currentPlatform = undefined
    status.lastRunFinishedAt = Date.now()
    status.lastRunCancelled = signal.aborted
    await save()
  }
}

type DetailResult = { data?: Conversation | null; error?: string; meta?: Record<string, unknown> }

/**
 * Export one platform. Returns whether its last-run checkpoint may advance:
 * not after a stop, and (when skipping exported chats) not while a backlog
 * remains that a throttle or the per-run limit left behind, so the next check
 * continues it instead of waiting a full interval.
 */
async function runPlatform(
  platform: ExportablePlatform,
  config: ScheduledExportSettings,
  status: ScheduledExportStatus,
  save: () => Promise<void>,
  signal: AbortSignal
): Promise<boolean> {
  const platformConfig = config.platforms[platform]
  const setState = (state: ScheduledExportPlatformState, retryAt?: number) => {
    status.platformStatuses = {
      ...status.platformStatuses,
      [platform]: { state, checkedAt: Date.now(), ...(retryAt ? { retryAt } : {}) }
    }
    void save()
  }
  const fail = () => {
    status.lastRunFailed += 1
    void save()
  }
  const pauseForThrottle = (retryAfterMs?: number) =>
    setState('rate_limited', Date.now() + Math.max(retryAfterMs ?? 0, MIN_COOLDOWN_MS))

  let tabId: number | undefined
  try {
    const settings = await getExtensionSettings()
    const tab = await chrome.tabs.create({ url: PLATFORM_URLS[platform], active: false })
    tabId = tab.id
    if (!tabId) throw new Error('Failed to create tab')
    await waitForTabComplete(tabId, 30_000, signal)
    await waitForContentScript(tabId, platform, 10_000, signal)

    const loaded = await Promise.resolve(chrome.tabs.get(tabId)).catch(() => undefined)
    if (isLikelyProviderLoginUrl(platform, loaded?.url)) {
      setState('auth_required')
      fail()
      return true
    }

    const list = await fetchConversationList(tabId, signal)
    const listLimit = readRateLimit(list)
    if (listLimit.rateLimited) {
      pauseForThrottle(listLimit.retryAfterMs)
      return false
    }
    if (list?.meta?.authRequired || isAuthenticationRequiredError(list?.error)) {
      setState('auth_required')
      fail()
      return true
    }
    if (!Array.isArray(list?.data)) throw new Error('Conversation list unavailable')
    setState('ready')
    if (list.meta?.complete === false || list.meta?.source === 'sidebar') {
      status.lastRunError =
        'The conversation list was incomplete; only available conversations were attempted.'
    }

    const archivedIds = platformConfig.skipAlreadyExported
      ? await getArchivedIds(platform, list.data)
      : new Set<string>()
    const eligible = list.data.filter(item => !archivedIds.has(item.id))
    // Repeat mode refreshes the most recently active chats first.
    if (!platformConfig.skipAlreadyExported && eligible.every(c => Number.isFinite(c.updatedAt)))
      eligible.sort((a, b) => b.updatedAt! - a.updatedAt!)
    const queue = eligible.slice(0, platformConfig.maxPerRun)

    const exportOptions = buildExportOptions('markdown', settings)
    await loadLocale(exportOptions.locale)
    const intervalMs = Math.max(config.requestDelayMs, BASE_REQUEST_INTERVAL_MS[platform])
    let processed = 0
    let failed = 0
    let throttled = false

    for (const [index, item] of queue.entries()) {
      throwIfExportCancelled(signal)
      if (index > 0) await delay(intervalMs, signal)

      let result = await readConversation(tabId, item, signal)
      let limit = readRateLimit(result)
      if (limit.rateLimited && (limit.retryAfterMs ?? 0) <= MAX_IN_RUN_WAIT_MS) {
        await delay(Math.max(limit.retryAfterMs ?? 0, 30_000), signal)
        result = await readConversation(tabId, item, signal)
        limit = readRateLimit(result)
      }
      if (limit.rateLimited) {
        // Not a failure: the chat was never read, so it stays eligible.
        pauseForThrottle(limit.retryAfterMs)
        throttled = true
        break
      }

      processed += 1
      const conversation = result.data
      if (!conversation || !hasUsableConversation(conversation, item.id)) {
        if (isAuthenticationRequiredError(result.error)) setState('auth_required')
        failed += 1
        fail()
        continue
      }
      try {
        await downloadConversation(conversation, item, platformConfig, settings, signal)
        status.lastRunExported += 1
        void save()
      } catch (error) {
        if (isExportCancelledError(error)) throw error
        log.error('Scheduled download did not complete')
        failed += 1
        fail()
      }
    }

    const backlog = eligible.length > processed
    return !(platformConfig.skipAlreadyExported && backlog && (throttled || failed === 0))
  } catch (error) {
    if (isExportCancelledError(error)) return false
    // Raw provider errors may contain private URLs, titles or response text.
    log.error(`Platform ${platform} failed`)
    setState(isAuthenticationRequiredError(error) ? 'auth_required' : 'error')
    status.lastRunError = 'A scheduled provider could not be prepared.'
    void save()
    return true
  } finally {
    if (tabId) {
      try {
        await chrome.tabs.remove(tabId)
      } catch {
        // The tab may already be closed.
      }
    }
  }
}

/**
 * Ask the content script for the conversation list. A provider page can still
 * be hydrating when the first request arrives, so an empty answer is retried.
 */
async function fetchConversationList(
  tabId: number,
  signal: AbortSignal
): Promise<
  { data?: BackgroundListItem[]; error?: string; meta?: Record<string, unknown> } | undefined
> {
  let response
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await delay(1000, signal)
    response = await chrome.tabs
      .sendMessage(tabId, { type: 'FETCH_ALL_CONVERSATIONS' })
      .catch(() => undefined)
    throwIfExportCancelled(signal)
    if (
      response?.error ||
      response?.meta?.authRequired ||
      response?.meta?.rateLimited ||
      response?.data?.length
    )
      break
  }
  return response
}

/** API detail first; an incomplete answer falls back to the conversation's own page. */
async function readConversation(
  tabId: number,
  item: BackgroundListItem,
  signal: AbortSignal
): Promise<DetailResult> {
  const direct: DetailResult =
    (await chrome.tabs
      .sendMessage(tabId, {
        type: 'FETCH_CONVERSATION_DETAIL',
        data: { id: item.id, title: item.title }
      })
      .catch(() => undefined)) ?? {}
  throwIfExportCancelled(signal)
  if (hasUsableConversation(direct.data, item.id)) return direct
  // A throttled provider must not get a whole extra page load on top.
  if (readRateLimit(direct).rateLimited || isAuthenticationRequiredError(direct.error))
    return direct
  return handleFetchConversationDetailInBackgroundTab(item, signal)
}

async function downloadConversation(
  conversation: Conversation,
  item: Pick<ConversationListItem, 'updatedAt'>,
  platformConfig: ScheduledExportSettings['platforms'][ExportablePlatform],
  settings: ExtensionSettings,
  signal: AbortSignal
): Promise<void> {
  const options = buildExportOptions('markdown', settings)
  const markdown = conversationToMarkdown(conversation, options)
  const filename = buildDownloadFilename(
    generateFilename(settings.filenamePattern, filenameConversation(conversation, settings)),
    conversation.platform,
    '.md',
    settings.downloadFolder,
    settings.customFolderName
  )
  await downloadBackgroundPayload(
    markdown,
    'text/markdown',
    {
      filename,
      saveAs: false,
      ...(platformConfig.overwriteExistingFiles ? { conflictAction: 'overwrite' as const } : {})
    },
    { signal }
  )
  await markAsExported({
    id: conversation.id,
    platform: conversation.platform as ExportablePlatform,
    title: conversation.title,
    exportedAt: Date.now(),
    ...(item.updatedAt ? { sourceUpdatedAt: item.updatedAt } : {}),
    filename
  })
}

/**
 * Filename source for scheduled Markdown. A share copy redacts the title and
 * replaces the provider ID with a stable pseudonym, so {id} and {full_id} stay
 * unique per conversation (same-name overwrite keeps working) without writing
 * the provider ID.
 */
export function filenameConversation(
  conversation: Conversation,
  settings: Pick<ExtensionSettings, 'safeShare'>
): Conversation {
  if (!settings.safeShare) return conversation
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
