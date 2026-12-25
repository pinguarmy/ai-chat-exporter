/**
 * Shared helpers for the interactive export download flow: turn rendered
 * Markdown into a completed browser download, then record the finished
 * export with the background worker.
 */

import type { Conversation, ExportFormat, ExportOptions } from '../core/types'
import { buildArchive } from '../core/export-archive'
import { sanitizeSvg } from '../core/svg-sanitize'
import { sendBackgroundMessage } from './background-messages'
import { downloadAndWait, resolveDownloadedFilename } from './download-completion'
import { throwIfExportCancelled } from '../core/export-cancel'
import { isPartialExport, partialFilenameSuffix } from '../core/export-scope'
import { loadLocale } from '../core/i18n'
import { prepareShareCopy } from '../core/share-copy'
import { conversationToMarkdown } from '../core/export-markdown'
import { generateFilename, sanitizeFilename } from '../core/filename'
import { buildDownloadFilename } from '../core/download-path'
import { prepareExportAssets } from './asset-resolution'
import type { ExtensionSettings } from '../core/types'

export interface TextDownloadOptions {
  /** Full download path (including any subfolder prefix) passed to the browser. */
  filename: string
  saveAs: boolean
  /** Cancels the in-flight download when the caller stops the export queue. */
  signal?: AbortSignal
}

/**
 * Download Markdown content as a file and wait until the browser reports
 * completion. Resolves to the browser-confirmed filename (the browser may
 * rename duplicates or honor a custom Save As location). The temporary
 * object URL is always revoked.
 */
export function downloadMarkdownFile(
  markdown: string,
  options: TextDownloadOptions
): Promise<string> {
  return downloadTextFile(markdown, 'text/markdown', options)
}

async function downloadTextFile(
  text: string,
  type: string,
  { filename, saveAs, signal }: TextDownloadOptions
): Promise<string> {
  const blob = new Blob([text], { type })
  const url = URL.createObjectURL(blob)
  try {
    const downloadId = await downloadAndWait(
      {
        url,
        filename,
        saveAs
      },
      60_000,
      chrome.downloads,
      { signal }
    )
    return resolveDownloadedFilename(downloadId, filename)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Record a completed export with the background worker (export history and
 * the duplicate-protection index). Throws when the queue was cancelled or
 * the worker reports a failure.
 */
export async function finalizeExport(
  conversation: Conversation,
  format: ExportFormat,
  filename: string,
  signal?: AbortSignal,
  sourceUpdatedAt?: number
): Promise<void> {
  if (conversation.selection)
    throw new Error('Selected messages cannot be recorded as complete exports')
  throwIfExportCancelled(signal)
  const { rawProviderPayload: _raw, ...historySafeConversation } = conversation
  const finalized = await sendBackgroundMessage({
    type: 'EXPORT_REQUEST',
    data: { conversation: historySafeConversation, format, filename, sourceUpdatedAt }
  })
  throwIfExportCancelled(signal)
  if (finalized?.error) throw new Error(finalized.error)
}

/** Interactive archive download with the same completion/cancellation contract. */
export async function downloadArchiveFile(
  conversation: Conversation,
  options: ExportOptions,
  download: TextDownloadOptions
): Promise<string> {
  // Exported documents use the requested locale's copy; load it first.
  await loadLocale(options.locale)
  const archive = await buildArchive(
    conversation,
    options,
    chrome.runtime.getManifest().version,
    undefined,
    { sanitizeSvg }
  )
  throwIfExportCancelled(download.signal)
  const url = URL.createObjectURL(
    new Blob([archive.bytes as BlobPart], { type: 'application/zip' })
  )
  try {
    const downloadId = await downloadAndWait(
      { url, filename: download.filename, saveAs: download.saveAs },
      60_000,
      chrome.downloads,
      { signal: download.signal }
    )
    return resolveDownloadedFilename(downloadId, download.filename)
  } finally {
    URL.revokeObjectURL(url)
  }
}

interface ConversationDownloadControl {
  signal?: AbortSignal
  /** Preserve per-item filename numbering for interactive bulk exports. */
  index?: number
  /** Last-activity time from the list that the conversation was chosen in. */
  sourceUpdatedAt?: number
  /** Preview downloads use the exact Markdown currently displayed. */
  markdown?: string
}

/** Shared interactive flow; PDF stays lazy-loaded and history follows completion. */
export async function exportConversationFile(
  conversation: Conversation,
  options: ExportOptions,
  settings?: Partial<ExtensionSettings>,
  control: ConversationDownloadControl = {}
): Promise<string> {
  const partial = isPartialExport(conversation)
  if (partial && (options.archiveBundle || options.includeRawPayload)) {
    throw new Error(
      'Selected messages cannot be saved as complete archives or with raw provider data'
    )
  }
  throwIfExportCancelled(control.signal)
  // Exported documents use the requested locale's copy; load it first.
  await loadLocale(options.locale)
  const filenameConversation = options.safeShare ? prepareShareCopy(conversation) : conversation
  const base =
    (settings?.filenamePattern
      ? generateFilename(settings.filenamePattern, filenameConversation, control.index)
      : sanitizeFilename(filenameConversation.title || 'conversation') || 'conversation') +
    partialFilenameSuffix(conversation)
  const extension =
    options.format !== 'markdown' ? `.${options.format}` : options.archiveBundle ? '.zip' : '.md'
  const filename = buildDownloadFilename(
    base,
    conversation.platform,
    extension,
    settings?.downloadFolder ?? 'default',
    settings?.customFolderName ?? 'AI Chat Exports'
  )
  const download = {
    filename,
    saveAs: settings?.askForSaveLocation ?? false,
    signal: control.signal
  }
  // The browser may rename duplicates ("foo (1).md") or honor a custom Save
  // As location; history and the UI must show the confirmed name, not the
  // requested one.
  let actualFilename: string
  if (options.format === 'pdf') {
    const { exportToPdf } = await import('./export-pdf-download')
    // Image bytes live only in this render copy, never in history or hand-offs.
    const rendered = await prepareExportAssets(conversation, options, { signal: control.signal })
    throwIfExportCancelled(control.signal)
    actualFilename = await exportToPdf(rendered, options, filename, download)
  } else if (options.format === 'html') {
    const { buildHtmlFile } = await import('./export-html-download')
    const rendered = await prepareExportAssets(conversation, options, { signal: control.signal })
    const html = await buildHtmlFile(rendered, options, control.signal)
    throwIfExportCancelled(control.signal)
    actualFilename = await downloadTextFile(html, 'text/html', download)
  } else if (options.archiveBundle) {
    const rendered = await prepareExportAssets(conversation, options, { signal: control.signal })
    throwIfExportCancelled(control.signal)
    actualFilename = await downloadArchiveFile(rendered, options, download)
  } else {
    // Re-render partial copies and share copies rather than trusting cached
    // Markdown that may predate the current scope or redaction settings.
    actualFilename = await downloadMarkdownFile(
      partial || options.safeShare
        ? conversationToMarkdown(conversation, options)
        : (control.markdown ?? conversationToMarkdown(conversation, options)),
      download
    )
  }
  if (!partial)
    await finalizeExport(
      conversation,
      options.format,
      actualFilename,
      control.signal,
      control.sourceUpdatedAt
    )
  return actualFilename
}
