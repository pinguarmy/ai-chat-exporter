import { useState } from 'react'
import { t, localeTag, type Locale } from '../../core/i18n'
import type { ScheduledExportStatus } from '../../core/types'
import {
  RECENT_CHATGPT_CONSECUTIVE_FAILURE_LIMIT,
  type CatchUpRequest
} from '../../core/recent-chatgpt'
import { sendBackgroundMessage } from '../../platform/background-messages'

/** Show the last page, outstanding activity and explicit manual recovery controls. */
export function ChatGptHistory({
  status,
  locale
}: {
  status: ScheduledExportStatus | null
  locale: Locale
}) {
  const [error, setError] = useState(false)
  const page = status?.recentChatGpt
  const waiting = !!page?.retryAfterUntil && page.retryAfterUntil > Date.now()
  const disabled = status?.isRunning || waiting
  const date = (value: number) => new Date(value).toLocaleString(localeTag(locale))
  async function start(data: CatchUpRequest) {
    try {
      const response = await sendBackgroundMessage({ type: 'CHATGPT_CATCH_UP', data })
      setError(!response?.data)
    } catch {
      setError(true)
    }
  }
  return (
    <section className="status-panel">
      <h3>{t('ChatGPT history', locale)}</h3>
      <p className="platform-hint">
        {t(
          'Preview reads one list page. Download uses the current limits and settings. Scheduling stays unchanged.',
          locale
        )}
      </p>
      <div role="status">
        {page?.discovered !== undefined && (
          <>
            <p>
              {t(
                'Found {0} · Downloaded {1} · Skipped {2} · Failed {3} · Deferred {4}',
                locale,
                page.discovered,
                page.downloaded ?? 0,
                page.skipped ?? 0,
                page.failed ?? 0,
                page.pending
              )}
            </p>
            {page.offset !== undefined && <p>{t('List offset {0}', locale, page.offset)}</p>}
            {page.mode === 'preview' && (
              <p>
                {t(
                  '{0} not attempted on this page, {1} with no known saved version, {2} already up to date.',
                  locale,
                  page.pending,
                  page.unknownVersions,
                  page.upToDate
                )}
              </p>
            )}
            {page.mode && page.stoppedAfterConsecutiveFailures && (
              <p>
                {t(
                  'Stopped after {0} failed attempts in a row.',
                  locale,
                  RECENT_CHATGPT_CONSECUTIVE_FAILURE_LIMIT
                )}
              </p>
            )}
            {page.mode && page.partialCoverage && (
              <p>
                {t(
                  'This page may leave gaps. Review skipped entries and check for more pages.',
                  locale
                )}
              </p>
            )}
            {!!page.missingActivity && (
              <p>{t('Missing activity time for {0} entries.', locale, page.missingActivity)}</p>
            )}
            {!!page.oldestPendingAt && (
              <p>
                {t(
                  'Oldest pending activity {0} ({1} tracked)',
                  locale,
                  date(page.oldestPendingAt),
                  page.outstanding ?? 0
                )}
              </p>
            )}
            {page.windowGap && (
              <p className="status-bad">
                {t('The recent window may have gaps. Check the history pages.', locale)}
              </p>
            )}
            {page.endOfList && (
              <p>{t('End of list reached. Changes during paging can leave gaps.', locale)}</p>
            )}
          </>
        )}
        {waiting && (
          <p>
            {t(
              'ChatGPT checks are paused until {0} after a provider restriction.',
              locale,
              date(page.retryAfterUntil!)
            )}
          </p>
        )}
        {error && (
          <p className="status-bad">
            {t('Cannot start a history check. Check the background task status.', locale)}
          </p>
        )}
      </div>
      <div className="status-actions">
        <button
          type="button"
          className="btn btn-outline btn-compact"
          disabled={disabled}
          onClick={() => void start({ action: 'preview' })}
        >
          {t('Preview history page', locale)}
        </button>
        {page?.previewId && (
          <button
            type="button"
            className="btn btn-primary btn-compact"
            disabled={disabled}
            onClick={() => void start({ action: 'apply', previewId: page.previewId! })}
          >
            {t(page.pending || page.failed ? 'Download previewed batch' : 'Finish page', locale)}
          </button>
        )}
      </div>
    </section>
  )
}
