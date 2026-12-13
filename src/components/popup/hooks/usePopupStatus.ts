/** Outcome/message state shared by the current-chat and bulk exports. */

import { useState } from 'react'

export function usePopupStatus() {
  const [error, setError] = useState<string | null>(null)
  const [success, setSuccess] = useState<string | null>(null)
  // Neutral outcome (e.g. user-cancelled): shown as information, never as
  // success, and never disables the export button.
  const [exportNotice, setExportNotice] = useState<string | null>(null)
  // Filename of the last current-chat export whose download actually completed.
  const [exportResult, setExportResult] = useState<string | null>(null)

  return {
    error,
    setError,
    success,
    setSuccess,
    exportNotice,
    setExportNotice,
    exportResult,
    setExportResult
  }
}

export type PopupStatus = ReturnType<typeof usePopupStatus>
