/** Current-chat export: saves the verified conversation. */

import { useCallback } from 'react'
import { exportConversationFile } from '../../../platform/export-download'
import { buildExportOptions } from '../../../core/export-options'
import { isExportCancelledError } from '../../../core/export-cancel'
import {
  analyzeConversationIntegrity,
  conversationIntegrityError,
  isConversationExportable
} from '../../../core/conversation-integrity'
import type { Conversation, ExportFormat, ExtensionSettings } from '../../../core/types'
import type { Translate } from '../popup-utils'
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

export function useCurrentExport({ T, conversation, format, settings, run, status }: Options) {
  const { setLoading, setStoppingExport, activeExportControllerRef } = run
  const { setError, setSuccess, setExportNotice, setExportResult } = status

  /** Handle export action for current conversation. */
  const handleExport = useCallback(async () => {
    if (!conversation) {
      setError(T('No conversation to export'))
      return
    }

    if (!isConversationExportable(conversation)) {
      setError(conversationIntegrityError(analyzeConversationIntegrity(conversation)))
      return
    }

    // The title was already resolved at detection time (see
    // detectPlatformAndConversation), so this conversation object is the same
    // one the heading, preflight and preview showed.
    setLoading(true)
    setStoppingExport(false)
    setError(null)
    setSuccess(null)
    setExportNotice(null)
    setExportResult(null)
    const controller = new AbortController()
    activeExportControllerRef.current = controller

    try {
      // exportConversationFile resolves with the filename only after the
      // browser reports the download complete, so this success state always
      // reflects a real saved file — never a queued or cancelled one.
      const filename = await exportConversationFile(
        conversation,
        buildExportOptions(format, settings ?? undefined),
        settings ?? undefined,
        { signal: controller.signal }
      )
      setExportResult(filename)
    } catch (err) {
      // A cancelled export is a neutral outcome, not a success: keep the
      // button immediately retryable and say plainly that nothing new ran.
      if (isExportCancelledError(err))
        setExportNotice(T('Export stopped. Completed files were kept.'))
      else setError(err instanceof Error ? err.message : T('Export failed'))
    } finally {
      if (activeExportControllerRef.current === controller) activeExportControllerRef.current = null
      setStoppingExport(false)
      setLoading(false)
    }
  }, [
    conversation,
    format,
    settings,
    T,
    // Stable state setters and refs, listed for completeness.
    setLoading,
    setStoppingExport,
    activeExportControllerRef,
    setError,
    setSuccess,
    setExportNotice,
    setExportResult
  ])

  /** Reveal the browser's download folder; never guess a file path ourselves. */
  const openDownloadFolder = () => {
    try {
      chrome.downloads?.showDefaultFolder?.()
    } catch {
      setExportNotice(T('Could not open the download folder.'))
    }
  }

  return { handleExport, openDownloadFolder }
}
