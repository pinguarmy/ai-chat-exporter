/**
 * Worker lifecycle: install defaults, alarms, one-time cleanup after an update,
 * and session-storage access for content scripts. Every register* function
 * only calls addListener and must run synchronously while the worker starts
 * (MV3 requirement).
 */
import { DEFAULT_SETTINGS, type SettingsStorage } from '../core/types'
import { SCHEDULE_CHECK_MINUTES } from '../core/scheduled-export'
import { MANUAL_RESUME_ALARM } from '../core/manual-export-job'
import { resumeManualJobFromAlarm } from '../platform/manual-export-job'
import { getScheduledExportSettings, startScheduledExport } from './scheduled-export'

const SCHEDULED_EXPORT_ALARM_NAME = 'scheduled-export-check'

export async function syncScheduledExportAlarm(): Promise<void> {
  try {
    const config = await getScheduledExportSettings()
    if (!config.enabled) {
      await chrome.alarms.clear(SCHEDULED_EXPORT_ALARM_NAME)
      return
    }
    const existing = await new Promise<chrome.alarms.Alarm | undefined>(resolve => {
      try {
        chrome.alarms.get(SCHEDULED_EXPORT_ALARM_NAME, alarm => resolve(alarm))
      } catch {
        resolve(undefined)
      }
    })
    if (existing?.periodInMinutes === SCHEDULE_CHECK_MINUTES) return
    await chrome.alarms.create(SCHEDULED_EXPORT_ALARM_NAME, {
      periodInMinutes: SCHEDULE_CHECK_MINUTES
    })
  } catch {
    // Alarm setup is best-effort. The next worker start retries it.
  }
}

/** Storage left behind by 1.7 (preview cache, page snapshots, recovery, old scheduler state). */
const RETIRED_KEY_PREFIXES = [
  'conversation-',
  'recoveryDraft',
  'recoveryPendingPauses',
  'page-snapshot-preview-',
  'scheduledExport-rateLimit-',
  'scheduledExport-chatgptRecent'
]
const RETIRED_KEYS = [
  'conversationSnapshotKeys',
  'conversationSnapshotSweepDoneV2',
  'pageSnapshotPreviewIndex',
  'scheduledExport-pendingDownloads',
  'scheduledExport-activeRun',
  'scheduledExport-stopRequest'
]

export async function removeRetiredStorage(): Promise<void> {
  const stored = await chrome.storage.local.get(null)
  const keys = Object.keys(stored).filter(
    key => RETIRED_KEYS.includes(key) || RETIRED_KEY_PREFIXES.some(prefix => key.startsWith(prefix))
  )
  if (keys.length > 0) await chrome.storage.local.remove(keys)
  await chrome.alarms.clear('cleanup-exports')

  // The 1.7 "recent ChatGPT" mode is gone. Its users would otherwise fall back to
  // archive-once and start exporting their whole history, so pause ChatGPT
  // until they turn it on again.
  const settings = (stored as SettingsStorage).settings
  const chatgpt = settings?.scheduledExport?.platforms?.chatgpt as
    (Record<string, unknown> & { enabled?: boolean }) | undefined
  if (chatgpt && 'recentChangedOnly' in chatgpt) {
    const { recentChangedOnly, recentMaxPerRun: _limit, ...rest } = chatgpt
    const platforms = { ...settings!.scheduledExport!.platforms, chatgpt: rest }
    if (recentChangedOnly === true) rest.enabled = false
    await chrome.storage.local.set({
      settings: { ...settings, scheduledExport: { ...settings!.scheduledExport, platforms } }
    })
  }
}

/** Listen for extension installation. */
export function registerInstallListener(): void {
  chrome.runtime.onInstalled.addListener(details => {
    if (details.reason === 'update') void removeRetiredStorage().catch(() => undefined)
    if (details.reason === 'install') {
      // Set default settings on first install
      void chrome.storage.local
        .set({ settings: DEFAULT_SETTINGS })
        .then(() => syncScheduledExportAlarm())
    }
  })
}

/**
 * The Gemini credential bridge lives in a content script, but
 * chrome.storage.session is a trusted-context area by default: without this
 * call every read and write from that content script is rejected. The access
 * level is per browser session and the session area is cleared on restart, so
 * this runs at worker startup rather than only from onInstalled.
 *
 * If this is unavailable the parser probes and falls back to
 * chrome.storage.local, which keeps exports working at the cost of writing
 * tokens to disk (see src/contents/gemini-parser.ts).
 */
export async function allowContentScriptSessionStorage(): Promise<boolean> {
  const session = chrome.storage?.session as
    | (chrome.storage.StorageArea & {
        setAccessLevel?: (options: { accessLevel: string }) => Promise<void>
      })
    | undefined
  if (typeof session?.setAccessLevel !== 'function') return false
  try {
    await session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' })
    return true
  } catch {
    // Older Chromium and some Firefox builds reject or omit this method.
    return false
  }
}

/**
 * The options page persists settings directly so every control can autosave.
 * React to that storage event as well, otherwise a newly selected interval
 * would not change the alarm until the next worker restart.
 */
export function registerSettingsAlarmSync(): void {
  chrome.storage?.onChanged?.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.settings) void syncScheduledExportAlarm()
  })
}

export function registerAlarmListener(): void {
  chrome.alarms.onAlarm.addListener(async alarm => {
    if (alarm.name === SCHEDULED_EXPORT_ALARM_NAME) {
      startScheduledExport(false)
    }
    if (alarm.name === MANUAL_RESUME_ALARM) void resumeManualJobFromAlarm()
  })
}
