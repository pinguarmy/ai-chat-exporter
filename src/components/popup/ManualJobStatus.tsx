/**
 * Banner for the background (manual) export job: progress, stop/resume/retry
 * and the failed-items list.
 */

import { useEffect, useState } from 'react'
import { t, type Locale } from '../../core/i18n'
import type { ManualExportJob } from '../../platform/manual-export-job'
import { getCategoryLabel, getPlatformLabel, type Translate } from './popup-utils'

/** m:ss for a countdown; never negative. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const minutes = Math.floor(total / 60)
  return `${minutes}:${String(total % 60).padStart(2, '0')}`
}

function useCountdown(target: number | undefined): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!target) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [target])
  return target ? Math.max(0, target - now) : 0
}

interface ManualJobStatusProps {
  manualJob: ManualExportJob
  loading: boolean
  locale: Locale
  T: Translate
  onStop: () => void
  onResume: () => void
  onRetryFailed: () => void
}

export function ManualJobStatus({
  manualJob,
  loading,
  locale,
  T,
  onStop,
  onResume,
  onRetryFailed
}: ManualJobStatusProps) {
  const remainingMs = useCountdown(manualJob.resumeAt)
  const provider =
    getPlatformLabel(manualJob.waitingPlatform ?? manualJob.items[0]?.platform ?? null) ||
    T('Background export')
  const waiting = manualJob.status === 'waiting'
  const autoPause =
    manualJob.status === 'interrupted' &&
    manualJob.interruptReason === 'rate_limited' &&
    manualJob.autoResumes === 1 &&
    remainingMs > 0
  const rateLimitNote =
    waiting || autoPause
      ? t(
          '{0} is limiting requests. Resuming automatically in {1}. Completed files are kept.',
          locale,
          provider,
          formatCountdown(remainingMs)
        )
      : manualJob.status === 'interrupted' && manualJob.interruptReason === 'rate_limited'
        ? t(
            '{0} is limiting requests. Resume remaining to continue. Completed files are kept.',
            locale,
            provider
          )
        : null
  return (
    <div className="manual-job-status" role="status">
      <div className="manual-job-summary">
        <span>
          {T('Background export')} ·{' '}
          {manualJob.diagnosticCount
            ? `${T('Export diagnostics')}: ${manualJob.diagnosticCount} · `
            : ''}{' '}
          {manualJob.completedIds.length}/{manualJob.items.length} ·{' '}
          {t('Failed: {0}', locale, manualJob.failed.length)} ·{' '}
          {T(
            manualJob.status === 'running'
              ? 'Running'
              : manualJob.status === 'waiting'
                ? 'Waiting'
                : manualJob.status === 'done'
                  ? 'Finished'
                  : manualJob.status === 'cancelled'
                    ? 'Cancelled'
                    : 'Interrupted'
          )}
        </span>
        <span className="manual-job-actions">
          {manualJob.status === 'running' || waiting ? (
            <button type="button" className="link-btn" onClick={onStop}>
              {T('Stop Export')}
            </button>
          ) : (
            <>
              {manualJob.completedIds.length < manualJob.items.length && (
                <button type="button" className="link-btn" onClick={onResume}>
                  {T('Resume remaining')}
                </button>
              )}
              {manualJob.failed.length > 0 && (
                <button
                  type="button"
                  className="link-btn retry-failed-btn"
                  onClick={onRetryFailed}
                  disabled={loading}
                  aria-label={t('Retry failed ({0})', locale, manualJob.failed.length)}
                >
                  {t('Retry failed ({0})', locale, manualJob.failed.length)}
                </button>
              )}
            </>
          )}
        </span>
      </div>
      {rateLimitNote && <div className="manual-job-note">{rateLimitNote}</div>}
      {/* Reuse the foreground bulk failed panel: titles come from the job's
          own items, ids/categories from manualJob.failed. */}
      {manualJob.status !== 'running' && !waiting && manualJob.failed.length > 0 && (
        <div className="bulk-failed-list">
          <span className="section-label">{T('Failed items:')}</span>
          <div className="bulk-failed-items">
            {manualJob.failed.map(item => {
              const title = manualJob.items.find(entry => entry.id === item.id)?.title || item.id
              return (
                <div key={item.id} className="bulk-failed-item">
                  <span className="bulk-failed-title" title={title}>
                    {title}
                  </span>
                  <span className={`badge badge-error badge-${item.category}`}>
                    {getCategoryLabel(item.category, locale)}
                  </span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
