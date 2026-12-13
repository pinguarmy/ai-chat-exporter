/**
 * Static labels and copy for the options page. Translation keys here are
 * passed to T/t through variables (e.g. T(COPY.dueNow)).
 */

import type { MessageKey } from '../../core/i18n'
import type { ExportablePlatform, ScheduledExportPlatformState } from '../../core/types'

/** App version pulled from the extension manifest (single source of truth) */
export const APP_VERSION = chrome.runtime.getManifest()?.version ?? ''

export const PLATFORM_LABELS: Record<ExportablePlatform, string> = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
  gemini: 'Gemini',
  deepseek: 'DeepSeek',
  grok: 'Grok'
}

/** Labels for SCHEDULE_INTERVAL_OPTIONS (minutes). */
export const INTERVAL_LABEL_KEYS: Record<number, MessageKey> = {
  60: 'Hourly',
  360: 'Every 6 Hours',
  1440: 'Daily',
  10080: 'Weekly'
}

export const PLATFORM_STATUS_LABEL_KEYS: Record<ScheduledExportPlatformState, MessageKey> = {
  ready: 'Ready — signed in',
  auth_required: 'Sign-in required',
  rate_limited: 'Rate limited — retry later',
  error: 'Check failed'
}

export const COPY = {
  savedTo: 'Saved to: {0}',
  timing:
    'Runs while the browser and the extension are running, at or shortly after each interval.',
  requestDelay: 'Minimum interval between starting detail reads for each provider ({0}s)',
  runNowHint: 'Runs immediately, ignoring the interval and any rate-limit pause.',
  nextRun: 'Next run: {0}',
  dueNow: 'Due on the next background check',
  platformStatusNotChecked: 'Not checked yet'
} as const satisfies Record<string, MessageKey>
