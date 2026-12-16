/**
 * Current-chat export. A verified conversation is saved as a complete export;
 * one the provider cannot verify is saved as a clearly labelled unverified
 * copy of what the page has loaded (never recorded as archived).
 */

import { exportConversationFile } from '../../../platform/export-download'
import {
  exportNeedsGeminiImageAccess,
  requestGeminiImageAccess
} from '../../../platform/gemini-image-access'
import { buildExportOptions } from '../../../core/export-options'
import { isExportCancelledError } from '../../../core/export-cancel'
import { asUnverifiedCopy } from '../../../core/export-scope'
import { isConversationExportable } from '../../../core/conversation-integrity'
import type { Conversation, ExportFormat, ExtensionSettings } from '../../../core/types'
import { targetTabs, type Translate } from '../popup-utils'
import type { ExportRun } from './useExportRun'
import type { PopupStatus } from './usePopupStatus'

interface Options {
  T: Translate
  conversation: Conversation | null
  format: ExportFormat
  settings: ExtensionSettings | null
  run: ExportRun
  status: PopupStatus
}

/** Read only what the provider page has rendered (no provider API). */
async function readPageCopy(): Promise<Conversation | null> {
  const [tab] = await targetTabs()
  if (!tab?.id) return null
  const response = await chrome.tabs.sendMessage(tab.id, { type: 'PARSE_PAGE' })
  const page = response?.data as Conversation | null | undefined
  return page?.messages?.some(message => message.content?.trim()) ? page : null
}

export function useCurrentExport({ T, conversation, format, settings, run, status }: Options) {
  const { setLoading, setStoppingExport, activeExportControllerRef } = run
  const { setError, setSuccess, setExportNotice, setExportResult } = status

  const runExport = async (resolve: () => Promise<Conversation | null>, pageCopy = false) => {
    setLoading(true)
    setStoppingExport(false)
    setError(null)
    setSuccess(null)
    setExportNotice(null)
    setExportResult(null)
    const controller = new AbortController()
    activeExportControllerRef.current = controller
    try {
      const source = await resolve()
      if (!source) {
        setError(T('Nothing readable was found on this page.'))
        return
      }
      // A page read is never verified, whatever its parser reported.
      const verified = !pageCopy && isConversationExportable(source)
      const target = verified ? source : asUnverifiedCopy(source)
      const options = buildExportOptions(format, settings ?? undefined)
      // An unverified copy is never a complete archive.
      if (!verified) {
        options.archiveBundle = false
        options.includeRawPayload = false
      }
      // Resolves only after the browser reports the download complete.
      const filename = await exportConversationFile(target, options, settings ?? undefined, {
        signal: controller.signal
      })
      setExportResult(filename)
    } catch (err) {
      if (isExportCancelledError(err))
        setExportNotice(T('Export stopped. Completed files were kept.'))
      else setError(err instanceof Error ? err.message : T('Export failed'))
    } finally {
      if (activeExportControllerRef.current === controller) activeExportControllerRef.current = null
      setStoppingExport(false)
      setLoading(false)
    }
  }

  /** Export the detected conversation (an unverified copy when it is not verified). */
  const handleExport = () => {
    if (!conversation) {
      setError(T('No conversation to export'))
      return
    }
    // Asked here, inside the click, because browsers grant optional host
    // access only from a user gesture. Declining exports placeholders.
    const imageAccess = exportNeedsGeminiImageAccess(
      conversation,
      buildExportOptions(format, settings ?? undefined)
    )
      ? requestGeminiImageAccess()
      : undefined
    void runExport(async () => {
      await imageAccess
      return conversation
    })
  }

  /** The provider read failed outright: save what the page shows, labelled unverified. */
  const savePageCopy = () => void runExport(readPageCopy, true)

  /** Reveal the browser's download folder; never guess a file path ourselves. */
  const openDownloadFolder = () => {
    try {
      chrome.downloads?.showDefaultFolder?.()
    } catch {
      setExportNotice(T('Could not open the download folder.'))
    }
  }

  return { handleExport, savePageCopy, openDownloadFolder }
}

export type CurrentExportActions = ReturnType<typeof useCurrentExport>
