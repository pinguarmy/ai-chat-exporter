/**
 * Scheduled export settings and scheduling rules. Pure: no chrome.* calls.
 */

import type { ExportablePlatform, PlatformScheduleConfig, ScheduledExportSettings } from './types'
import { EXPORT_CANCELLED_MESSAGE } from './export-cancel'

export {
  EXPORT_CANCELLED_MESSAGE,
  isExportCancelledError,
  throwIfExportCancelled
} from './export-cancel'

/** All exportable platform names */
export const ALL_PLATFORMS: ExportablePlatform[] = [
  'chatgpt',
  'claude',
  'gemini',
  'deepseek',
  'grok'
]

/** Whether the background worker can read this platform in a tab of its own. */
export function isExportablePlatform(platform: unknown): platform is ExportablePlatform {
  return ALL_PLATFORMS.includes(platform as ExportablePlatform)
}

/** Platform home pages opened in an inactive tab for a scheduled run. */
export const PLATFORM_URLS: Record<ExportablePlatform, string> = {
  chatgpt: 'https://chatgpt.com/',
  claude: 'https://claude.ai/',
  gemini: 'https://gemini.google.com/',
  deepseek: 'https://chat.deepseek.com/',
  grok: 'https://grok.com/'
}

/** Intervals offered in the options page: hourly, every 6 hours, daily, weekly. */
export const SCHEDULE_INTERVAL_OPTIONS = [60, 360, 1440, 10080] as const
const DEFAULT_INTERVAL_MINUTES = 1440
const MIN_INTERVAL_MINUTES = 15
const MAX_INTERVAL_MINUTES = 10080

/** Minutes between background checks for due platforms. */
export const SCHEDULE_CHECK_MINUTES = 15

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed)) return fallback
  return Math.min(max, Math.max(min, Math.floor(parsed)))
}

/** Interval implied by a settings record written before 1.8 (per-platform frequency). */
function legacyIntervalMinutes(
  platforms: Partial<Record<ExportablePlatform, Record<string, unknown> | null>>
): number | undefined {
  const legacy: Record<string, number> = { hourly: 60, every6h: 360, daily: 1440, weekly: 10080 }
  for (const platform of ALL_PLATFORMS) {
    const config = platforms[platform]
    if (!config?.enabled) continue
    if (config.frequency === 'custom') return Number(config.intervalMinutes)
    if (typeof config.frequency === 'string' && legacy[config.frequency])
      return legacy[config.frequency]
  }
  return undefined
}

export function getDefaultScheduledExportSettings(): ScheduledExportSettings {
  const platform = (enabled: boolean): PlatformScheduleConfig => ({
    enabled,
    skipAlreadyExported: true,
    overwriteExistingFiles: false,
    maxPerRun: 20
  })
  return {
    enabled: false,
    intervalMinutes: DEFAULT_INTERVAL_MINUTES,
    requestDelayMs: 3000,
    platforms: {
      chatgpt: platform(true),
      claude: platform(false),
      gemini: platform(false),
      deepseek: platform(false),
      grok: platform(false)
    }
  }
}

/** Resolve stored (possibly old or hand-edited) schedule settings against the defaults. */
export function mergeScheduledExportSettings(stored?: unknown): ScheduledExportSettings {
  const defaults = getDefaultScheduledExportSettings()
  const record = (stored && typeof stored === 'object' ? stored : {}) as Record<string, unknown>
  const storedPlatforms = (
    record.platforms && typeof record.platforms === 'object' ? record.platforms : {}
  ) as Partial<Record<ExportablePlatform, Record<string, unknown> | null>>

  const platforms = {} as Record<ExportablePlatform, PlatformScheduleConfig>
  for (const platform of ALL_PLATFORMS) {
    const fallback = defaults.platforms[platform]
    const value = storedPlatforms[platform] ?? {}
    platforms[platform] = {
      enabled: typeof value.enabled === 'boolean' ? value.enabled : fallback.enabled,
      skipAlreadyExported: value.skipAlreadyExported !== false,
      // Replacing a user's existing file must be an explicit opt-in.
      overwriteExistingFiles: value.overwriteExistingFiles === true,
      maxPerRun: clampInt(value.maxPerRun, 1, 100, fallback.maxPerRun)
    }
  }

  return {
    enabled: record.enabled === true,
    intervalMinutes: clampInt(
      record.intervalMinutes ?? legacyIntervalMinutes(storedPlatforms),
      MIN_INTERVAL_MINUTES,
      MAX_INTERVAL_MINUTES,
      DEFAULT_INTERVAL_MINUTES
    ),
    requestDelayMs: clampInt(record.requestDelayMs, 1000, 10_000, defaults.requestDelayMs),
    platforms
  }
}

/** Earliest time a platform is due again; `now` when it has never run. */
export function nextScheduledRunAt(lastRun: number, intervalMinutes: number, now: number): number {
  if (!(lastRun > 0)) return now
  return Math.max(now, lastRun + intervalMinutes * 60_000)
}

/**
 * Detect only clear login/expired-session signals. The raw provider error is
 * never persisted; callers use this predicate to choose a safe UI state.
 */
export function isAuthenticationRequiredError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return /\b401\b|unauthori[sz]ed|authentication(?:\s+required|\s+failed)?|not\s+authenticated|session\s+(?:expired|invalid)|(?:sign|log)[ -]?in\s+required|login\s+required|no\s+access\s+token|no\s+auth(?:entication)?\s+token/i.test(
    message
  )
}

/** A provider redirected its inactive tab to a sign-in page. */
export function isLikelyProviderLoginUrl(platform: ExportablePlatform, value?: string): boolean {
  if (typeof value !== 'string' || !value) return false
  try {
    const url = new URL(value)
    if (platform === 'gemini' && url.hostname === 'accounts.google.com') return true
    return /(?:^|\/)(?:login|signin|sign-in|auth)(?:\/|$|[?#])/i.test(
      `${url.pathname}${url.search}${url.hash}`
    )
  } catch {
    return false
  }
}

/** A delay that rejects promptly with the cancellation error when `signal` aborts. */
export function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error(EXPORT_CANCELLED_MESSAGE))
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(new Error(EXPORT_CANCELLED_MESSAGE))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}
