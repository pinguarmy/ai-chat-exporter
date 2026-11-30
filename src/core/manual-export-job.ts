import type { Conversation, ConversationListItem, ExtensionSettings, ExportOptions } from './types'
import { conversationToMarkdown } from './export-markdown'
import { buildArchive } from './export-archive'
import { generateFilename } from './filename'
import { prepareShareCopy } from './share-copy'
import { buildDownloadFilename } from './download-path'
import type { BulkFailedItem } from './bulk-retry'

/** Persisted shape of a Markdown/archive bulk export queue (storage lives in platform/manual-export-job). */
export const MANUAL_JOB_KEY = 'manualExportJob'
export interface ManualExportJob {
  id: string
  status: 'running' | 'done' | 'interrupted' | 'cancelled'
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
  extensionVersion: () => string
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
    const archive = await buildArchive(conversation, options, extensionVersion())
    return { filename, content: archive.bytes, mimeType: 'application/zip' }
  }
  return {
    filename,
    content: conversationToMarkdown(conversation, options),
    mimeType: 'text/markdown'
  }
}
