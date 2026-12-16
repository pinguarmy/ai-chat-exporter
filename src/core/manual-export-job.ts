import type {
  Conversation,
  ConversationListItem,
  ExportablePlatform,
  ExtensionSettings,
  ExportOptions
} from './types'
import type { AdaptiveThrottleState } from './adaptive-throttle'
import { conversationToMarkdown } from './export-markdown'
import { buildArchive } from './export-archive'
import { generateFilename } from './filename'
import { prepareShareCopy } from './share-copy'
import { buildDownloadFilename } from './download-path'
import type { BulkFailedItem } from './bulk-retry'

/** Persisted shape of a Markdown/archive bulk export queue (storage lives in platform/manual-export-job). */
export const MANUAL_JOB_KEY = 'manualExportJob'
export const MANUAL_RESUME_ALARM = 'manual-export-resume'
export interface ManualExportJob {
  id: string
  /**
   * `waiting`: the provider throttled a read; the job holds the same item back
   * until `resumeAt`, then retries it. A restarted worker keeps it waiting and
   * the resume alarm continues it.
   */
  status: 'running' | 'waiting' | 'done' | 'interrupted' | 'cancelled'
  /** Epoch ms when a `waiting` job retries, or when an `interrupted` rate-limit pause may resume. */
  resumeAt?: number
  /** Provider whose throttle caused the current wait (for the popup label). */
  waitingPlatform?: ExportablePlatform
  /** Why an `interrupted` job stopped without failing items (safe, bounded). */
  interruptReason?: 'rate_limited'
  /** Per-provider pacing state, so a worker restart keeps the slowed-down interval. */
  throttle?: Partial<Record<ExportablePlatform, AdaptiveThrottleState>>
  /** Tabs this job opened itself (never a tab the user already had open). */
  providerTabIds?: number[]
  /** 1 once a rate-limit pause has been granted its single automatic resume. */
  autoResumes?: number
  items: ConversationListItem[]
  settings: ExtensionSettings
  completedIds: string[]
  failed: BulkFailedItem[]
  diagnosticCount?: number
  activeTabId?: number
  activeDownload?: { id: number; item: ConversationListItem; filename: string }
  updatedAt: number
}

/**
 * Render one queue item without choosing a browser-specific URL scheme. The extension
 * version is injected so this stays free of browser-extension APIs.
 */
export async function buildManualExportPayload(
  conversation: Conversation,
  options: ExportOptions,
  settings: ExtensionSettings,
  index: number,
  extensionVersion: () => string,
  /** Downloads provider images for the archive copy (injected: needs a provider tab). */
  prepareAssets?: (conversation: Conversation) => Promise<Conversation>
): Promise<{ filename: string; content: string | Uint8Array<ArrayBuffer>; mimeType: string }> {
  const filenameConversation = settings.safeShare ? prepareShareCopy(conversation) : conversation
  const filename = buildDownloadFilename(
    generateFilename(settings.filenamePattern, filenameConversation, index + 1),
    conversation.platform,
    settings.archiveBundle ? '.zip' : '.md',
    settings.downloadFolder,
    settings.customFolderName
  )
  if (settings.archiveBundle) {
    const rendered = prepareAssets ? await prepareAssets(conversation) : conversation
    const archive = await buildArchive(rendered, options, extensionVersion())
    return { filename, content: archive.bytes, mimeType: 'application/zip' }
  }
  return {
    filename,
    content: conversationToMarkdown(conversation, options),
    mimeType: 'text/markdown'
  }
}
