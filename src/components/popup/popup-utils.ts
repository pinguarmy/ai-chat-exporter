import type { MessageKey } from '../../core/i18n'
/**
 * Pure helpers shared by the popup shell, its panels and its hooks.
 */

import { conversationToMarkdown } from '../../core/export-markdown'
import { t, type Locale } from '../../core/i18n'
import type { BackgroundResponse } from '../../platform/background-messages'
import type { ManualExportJob } from '../../platform/manual-export-job'
import type { BulkFailureCategory } from '../../core/bulk-selection'
import type {
  Conversation,
  ConversationPlatform,
  ExportFormat,
  ExtensionSettings
} from '../../core/types'
import { isGoogleAiModeUrl } from '../../providers/google-ai-mode/url'

/** Tab mode type */
export type TabMode = 'current' | 'bulk'

/** Locale-bound translator passed down from the popup shell. */
/**
 * Unwrap a START_MANUAL_EXPORT reply. A missing reply (no listener) used to
 * surface as a TypeError from `result!.data`; it still throws, now explicitly.
 * Data-less replies still clear the job (null), as the previous undefined did
 * for every truthiness-only consumer.
 */
export function requireManualJob(
  result: BackgroundResponse<ManualExportJob> | undefined
): ManualExportJob | null {
  if (!result) throw new TypeError('No response from the background worker')
  return result.data ?? null
}

export type Translate = (key: MessageKey, ...args: Array<string | number>) => string

export type ConversationListLoadMeta = {
  source: 'api' | 'sidebar'
  complete: boolean
  dateField?: 'last_activity'
  pagesFetched?: number
}

export function getConversationListLoadMeta(value: unknown): ConversationListLoadMeta | null {
  if (!value || typeof value !== 'object') return null
  const candidate = value as Partial<ConversationListLoadMeta>
  if (
    (candidate.source !== 'api' && candidate.source !== 'sidebar') ||
    typeof candidate.complete !== 'boolean'
  ) {
    return null
  }
  return {
    source: candidate.source,
    complete: candidate.complete,
    ...(candidate.dateField === 'last_activity' ? { dateField: candidate.dateField } : {}),
    ...(Number.isFinite(candidate.pagesFetched) ? { pagesFetched: candidate.pagesFetched } : {})
  }
}

/**
 * Detect platform from URL
 */
export function detectPlatformFromUrl(
  url: string
): ConversationPlatform | null {
  try {
    const parsed = new URL(url)
    if (parsed.hostname === 'chatgpt.com' || parsed.hostname === 'chat.openai.com') return 'chatgpt'
    if (parsed.hostname === 'gemini.google.com') return 'gemini'
    if (parsed.hostname === 'claude.ai') return 'claude'
    if (parsed.hostname === 'deepseek.com' || parsed.hostname === 'chat.deepseek.com')
      return 'deepseek'
    if (parsed.hostname === 'grok.com' || parsed.hostname === 'www.grok.com') return 'grok'
    if (isGoogleAiModeUrl(url)) return 'google-ai-mode'
  } catch {
    /* an unparseable URL is simply not a supported provider page */
  }
  return null
}

export async function targetTabs(): Promise<chrome.tabs.Tab[]> {
  const id = new URLSearchParams(window.location.search).get('sourceTab')
  if (id && /^\d+$/.test(id)) return [await chrome.tabs.get(Number(id))]
  return chrome.tabs.query({ active: true, currentWindow: true })
}

/** Local clock time (e.g. "2:35 PM") for telling the user when to retry. */
export function formatLocalTime(epochMs: number): string {
  return new Date(epochMs).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
}

/** m:ss countdown for a wait of `ms` milliseconds (rounded up to whole seconds). */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  return `${minutes}:${String(total % 60).padStart(2, '0')}`
}

export function getPlatformLabel(platform: string | null): string | null {
  return platform === 'chatgpt'
    ? 'ChatGPT'
    : platform === 'gemini'
      ? 'Gemini'
      : platform === 'claude'
        ? 'Claude'
        : platform === 'deepseek'
          ? 'DeepSeek'
          : platform === 'grok'
            ? 'Grok'
            : platform === 'google-ai-mode'
              ? 'Google AI Mode'
              : null
}

export const getCategoryLabel = (category: BulkFailureCategory, loc: Locale): string => {
  switch (category) {
    case 'rate_limited':
      return t('Rate limited', loc)
    case 'network_error':
      return t('Network error', loc)
    case 'verification_failed':
      return t('Verification failed', loc)
    case 'export_failed':
      return t('Export error', loc)
    default:
      return t('Unknown error', loc)
  }
}

export const estimateSize = (conv: Conversation, settings: ExtensionSettings | null) => {
  try {
    const exportOptions = {
      format: 'markdown' as ExportFormat,
      includeMetadata: settings?.includeMetadata ?? true,
      includeMessageCount: settings?.includeMessageCount ?? false,
      includeTechnicalDetails: settings?.includeTechnicalDetails ?? false,
      includeCodeBlocks: settings?.includeCodeBlocks ?? true,
      includeImages: settings?.includeImages ?? true,
      exportArtifacts: settings?.exportArtifacts ?? true,
      includeUploadedFiles: settings?.includeUploadedFiles ?? true,
      referenceExportMode: settings?.referenceExportMode ?? 'safe-links',
      locale: settings?.locale ?? 'en'
    }
    const markdown = conversationToMarkdown(conv, exportOptions)
    const bytes = new Blob([markdown]).size
    if (bytes < 1024) return `${bytes} B`
    return `${(bytes / 1024).toFixed(1)} KB`
  } catch {
    return '0 KB'
  }
}
