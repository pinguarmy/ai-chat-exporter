/**
 * Scheduled auto-export settings: on/off, one interval for every enabled
 * platform, request pacing, per-platform options and the last-run status.
 */

import { Toggle } from '../Toggle'
import { InfoTooltip } from '../InfoTooltip'
import { t, localeTag, type Locale, type MessageKey } from '../../core/i18n'
import type {
  ExportablePlatform,
  PlatformScheduleConfig,
  ScheduledExportSettings,
  ScheduledExportStatus
} from '../../core/types'
import { ALL_PLATFORMS, SCHEDULE_INTERVAL_OPTIONS } from '../../core/scheduled-export'
import {
  COPY,
  INTERVAL_LABEL_KEYS,
  PLATFORM_LABELS,
  PLATFORM_STATUS_LABEL_KEYS
} from './options-constants'

interface ScheduleCardProps {
  scheduleSettings: ScheduledExportSettings
  scheduleExpanded: boolean
  setScheduleExpanded: (update: boolean | ((previous: boolean) => boolean)) => void
  scheduleStatus: ScheduledExportStatus | null
  nextRunAt: Partial<Record<ExportablePlatform, number>>
  stoppingScheduledExport: boolean
  locale: Locale
  T: (key: MessageKey) => string
  previewFolder: string
  saveScheduleSettings: (schedule: ScheduledExportSettings) => Promise<void>
  triggerScheduledExport: () => void
  stopScheduledExport: () => void
  clearExportHistory: () => void
}

export function ScheduleCard({
  scheduleSettings,
  scheduleExpanded,
  setScheduleExpanded,
  scheduleStatus,
  nextRunAt,
  stoppingScheduledExport,
  locale,
  T,
  previewFolder,
  saveScheduleSettings,
  triggerScheduledExport,
  stopScheduledExport,
  clearExportHistory
}: ScheduleCardProps) {
  const save = (patch: Partial<ScheduledExportSettings>) =>
    void saveScheduleSettings({ ...scheduleSettings, ...patch })
  const savePlatform = (platform: ExportablePlatform, patch: Partial<PlatformScheduleConfig>) =>
    save({
      platforms: {
        ...scheduleSettings.platforms,
        [platform]: { ...scheduleSettings.platforms[platform], ...patch }
      }
    })
  const dateFormatter = new Intl.DateTimeFormat(localeTag(locale), {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })

  return (
    <div className="options-card schedule-card">
      <div className="options-card-header schedule-card-header">
        <h2>{T('Scheduled Auto-Export')}</h2>
        <div className="schedule-card-header-actions">
          <Toggle
            label={T('Enable Scheduled Export')}
            description={T('Enables automated background scans and continuous backup')}
            checked={scheduleSettings.enabled}
            onChange={enabled => {
              if (enabled) setScheduleExpanded(true)
              save({ enabled })
            }}
            className="schedule-enable-toggle"
          />
          <button
            type="button"
            className="schedule-collapse-button"
            onClick={() => setScheduleExpanded(value => !value)}
            aria-expanded={scheduleExpanded}
            aria-controls="scheduled-export-details"
          >
            <span>{scheduleExpanded ? T('Collapse') : T('Expand')}</span>
            <svg aria-hidden="true" viewBox="0 0 16 16" fill="none">
              <path d="m4 6 4 4 4-4" />
            </svg>
          </button>
        </div>
      </div>

      {scheduleExpanded && (
        <div id="scheduled-export-details">
          <p className="options-card-intro">
            {T(
              'Silently export new chats automatically from platforms when extension is running in background. Files are saved in Markdown.'
            )}{' '}
            {t(COPY.savedTo, locale, `Downloads/${previewFolder}`)}
            <InfoTooltip text={T(COPY.timing)} />
          </p>

          <div className="schedule-panel">
            <div className="options-row">
              <div className="option-label text-sm">{T('Frequency')}</div>
              <select
                className="input select schedule-control"
                value={scheduleSettings.intervalMinutes}
                onChange={e => save({ intervalMinutes: Number(e.target.value) })}
                aria-label={T('Frequency')}
              >
                {SCHEDULE_INTERVAL_OPTIONS.map(minutes => (
                  <option key={minutes} value={minutes}>
                    {T(INTERVAL_LABEL_KEYS[minutes])}
                  </option>
                ))}
              </select>
            </div>

            <div className="options-row">
              <div className="option-label text-sm">
                {T('Request Rate Limit Delay')}
                <InfoTooltip
                  text={t(
                    COPY.requestDelay,
                    locale,
                    (scheduleSettings.requestDelayMs / 1000).toFixed(0)
                  )}
                />
              </div>
              <input
                type="range"
                min={1000}
                max={10000}
                step={1000}
                value={scheduleSettings.requestDelayMs}
                onChange={e => save({ requestDelayMs: Number(e.target.value) })}
                className="options-range"
                aria-label={T('Request delay range')}
              />
            </div>

            <div className="platform-ledger">
              {ALL_PLATFORMS.map(platform => {
                const config = scheduleSettings.platforms[platform]
                const platformStatus = scheduleStatus?.platformStatuses?.[platform]
                const retryAt = platformStatus?.retryAt
                const nextRun = nextRunAt[platform]
                const label = PLATFORM_LABELS[platform]
                return (
                  <div
                    key={platform}
                    className={`platform-row ${config.enabled ? 'is-enabled' : ''}`}
                  >
                    <div className="platform-row-head">
                      <Toggle
                        label={label}
                        checked={config.enabled}
                        onChange={enabled => savePlatform(platform, { enabled })}
                        ariaLabel={t('Enable schedule for {0}', locale, label)}
                        className="platform-row-toggle"
                      />
                    </div>
                    {config.enabled && scheduleSettings.enabled && (
                      <>
                        <div className="platform-status-line" role="status">
                          {platformStatus
                            ? T(PLATFORM_STATUS_LABEL_KEYS[platformStatus.state])
                            : T(COPY.platformStatusNotChecked)}
                          {' · '}
                          {retryAt && retryAt > Date.now()
                            ? t(
                                'Rate limited. Resumes automatically after {0}.',
                                locale,
                                dateFormatter.format(retryAt)
                              )
                            : nextRun === undefined || nextRun <= Date.now()
                              ? T(COPY.dueNow)
                              : t(COPY.nextRun, locale, dateFormatter.format(nextRun))}
                        </div>
                        <Toggle
                          id={`scheduled-skip-archived-${platform}`}
                          label={T('Skip Already Archived')}
                          checked={config.skipAlreadyExported}
                          onChange={skipAlreadyExported =>
                            savePlatform(platform, { skipAlreadyExported })
                          }
                          description={T(
                            'Turn off to re-export up to Per-platform max chats on every run without clearing export history.'
                          )}
                          ariaLabel={`${label}: ${T('Skip Already Archived')}`}
                        />
                        <Toggle
                          id={`scheduled-overwrite-existing-${platform}`}
                          label={T('Overwrite same-name scheduled files')}
                          checked={config.overwriteExistingFiles}
                          onChange={overwriteExistingFiles =>
                            savePlatform(platform, { overwriteExistingFiles })
                          }
                          description={T(
                            'Replaces an existing file only when the full download path matches. Use {platform}-{full_id} for one stable file per chat. Old differently named files are not removed. Manual exports are unchanged.'
                          )}
                          ariaLabel={`${label}: ${T('Overwrite same-name scheduled files')}`}
                        />
                        <label className="platform-field">
                          <span>{T('Per-platform max')}</span>
                          <input
                            type="number"
                            className="input options-number"
                            min={1}
                            max={100}
                            value={config.maxPerRun}
                            onChange={e =>
                              savePlatform(platform, {
                                maxPerRun: Math.min(100, Math.max(1, Number(e.target.value) || 1))
                              })
                            }
                            aria-label={t('Max limit for {0}', locale, label)}
                          />
                        </label>
                      </>
                    )}
                  </div>
                )
              })}
            </div>
          </div>

          <ScheduleStatus
            status={scheduleStatus}
            stopping={stoppingScheduledExport}
            T={T}
            onRun={triggerScheduledExport}
            onStop={stopScheduledExport}
            onClear={clearExportHistory}
          />
        </div>
      )}
    </div>
  )
}

function ScheduleStatus({
  status,
  stopping,
  T,
  onRun,
  onStop,
  onClear
}: {
  status: ScheduledExportStatus | null
  stopping: boolean
  T: (key: MessageKey) => string
  onRun: () => void
  onStop: () => void
  onClear: () => void
}) {
  return (
    <div className="status-panel">
      <span className="section-label mb-2 block">{T('Background Task Status')}</span>
      {status?.isRunning ? (
        <div className="status-running">
          <span className="spinner status-spinner"></span>
          <span className="status-running-label">{T('Running Auto-Export...')}</span>
          {status.currentPlatform && (
            <span className="badge">{PLATFORM_LABELS[status.currentPlatform]}</span>
          )}
        </div>
      ) : status?.lastRunAt ? (
        <div className="status-summary">
          <div>
            {T('Last started:')} {new Date(status.lastRunAt).toLocaleString()}
          </div>
          {status.lastRunFinishedAt && (
            <div>
              {T('Last finished:')} {new Date(status.lastRunFinishedAt).toLocaleString()}
            </div>
          )}
          <div className="status-counts">
            <span>
              {T('Exported:')} <strong className="status-ok">{status.lastRunExported}</strong>
            </span>
            {status.lastRunFailed > 0 && (
              <span>
                {T('Failed:')} <strong className="status-bad">{status.lastRunFailed}</strong>
              </span>
            )}
          </div>
          {status.lastRunError && (
            <div className="status-bad status-error">
              {T('Error:')} {status.lastRunError}
            </div>
          )}
          {status.lastRunCancelled && (
            <div className="status-cancelled">
              {T(
                'Stopped by user. Completed files were kept; queued conversations will be eligible next run.'
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="status-empty">{T('No background exports completed yet.')}</div>
      )}

      <div className="status-actions">
        <button
          className="btn btn-outline btn-compact"
          onClick={onRun}
          disabled={status?.isRunning}
          title={T(COPY.runNowHint)}
        >
          {T('Trigger Run Now')}
        </button>
        {status?.isRunning && (
          <button
            className="btn btn-outline btn-compact status-stop-btn"
            onClick={onStop}
            disabled={stopping}
          >
            {stopping ? T('Stopping…') : T('Stop Export')}
          </button>
        )}
        <button
          className="btn btn-outline btn-compact"
          onClick={onClear}
          disabled={status?.isRunning}
        >
          {T('Clear Logs & History')}
        </button>
      </div>
    </div>
  )
}
