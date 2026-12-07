/**
 * Live progress for a foreground bulk run (only rendered while fetching or
 * exporting) with the Stop action.
 */

import { useEffect, useState } from 'react'
import type { BulkExportProgress } from '../../core/types'
import { formatCountdown, getPlatformLabel, type Translate } from './popup-utils'

/** Visible countdown only: hidden from assistive tech so it is not read every second. */
function WaitCountdown({ bulkProgress, T }: { bulkProgress: BulkExportProgress; T: Translate }) {
  const resumeAt = bulkProgress.resumeAt ?? 0
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [resumeAt])
  const provider = getPlatformLabel(bulkProgress.waitingPlatform ?? null) ?? T('The provider')
  return (
    <>
      <span aria-hidden="true">
        {T(
          '{0} is limiting requests. Resuming automatically in {1}',
          provider,
          formatCountdown(resumeAt - now)
        )}
      </span>
      {/* Announced once when the wait starts (the node mounts with this text). */}
      <span
        role="status"
        aria-live="polite"
        style={{
          position: 'absolute',
          width: 1,
          height: 1,
          overflow: 'hidden',
          clip: 'rect(0 0 0 0)',
          whiteSpace: 'nowrap'
        }}
      >
        {T('{0} is limiting requests. The export will resume automatically.', provider)}
      </span>
    </>
  )
}

interface BulkProgressBarProps {
  bulkProgress: BulkExportProgress
  stoppingExport: boolean
  T: Translate
  stopActiveExport: () => void
}

export function BulkProgressBar({
  bulkProgress,
  stoppingExport,
  T,
  stopActiveExport
}: BulkProgressBarProps) {
  return (
    <div className="flex-col gap-1">
      <div className="flex justify-between text-xs font-medium">
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: bulkProgress.status === 'waiting' ? 'normal' : 'nowrap',
            position: 'relative',
            maxWidth: '280px'
          }}
        >
          {bulkProgress.status === 'waiting' ? (
            <WaitCountdown bulkProgress={bulkProgress} T={T} />
          ) : bulkProgress.status === 'fetching' ? (
            T('Fetching...')
          ) : (
            `${T('Exporting:')}${bulkProgress.current}`
          )}
        </span>
        <span>{Math.round((bulkProgress.completed / bulkProgress.total) * 100)}%</span>
      </div>
      <div className="progress-bg">
        <div
          className="progress-fill"
          style={{ width: `${(bulkProgress.completed / bulkProgress.total) * 100}%` }}
        />
      </div>
      <button
        type="button"
        className="btn btn-outline btn-compact export-stop-btn"
        onClick={stopActiveExport}
        disabled={stoppingExport}
      >
        {stoppingExport ? T('Stopping…') : T('Stop Export')}
      </button>
    </div>
  )
}
