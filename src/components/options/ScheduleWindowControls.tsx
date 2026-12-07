/**
 * Optional weekday and local-hour restriction for automatic scheduled
 * exports. Both limits are off by default; "Run now" always bypasses them.
 */

import { Toggle } from '../Toggle'
import { localeTag, t, type Locale, type MessageKey } from '../../core/i18n'
import { getScheduleWindowError } from '../../core/scheduled-window'
import type { ScheduledExportSettings } from '../../core/types'

interface ScheduleWindowControlsProps {
  settings: ScheduledExportSettings
  locale: Locale
  onChange: (settings: ScheduledExportSettings) => void
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6]
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0]
const MON_TO_FRI = [1, 2, 3, 4, 5]

export function ScheduleWindowControls({
  settings,
  locale,
  onChange
}: ScheduleWindowControlsProps) {
  const T = (key: MessageKey) => t(key, locale)
  const error = getScheduleWindowError(settings)
  // 2024-01-07 was a Sunday, so index 0–6 maps to Sunday–Saturday.
  const weekday = new Intl.DateTimeFormat(localeTag(locale), { weekday: 'long' })
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const days = settings.allowedDays
  const daily = settings.dailyWindow

  return (
    <fieldset className="schedule-window">
      <legend className="section-label">{T('Automatic export days & hours')}</legend>
      <p className="platform-hint">{t('Device local time zone: {0}', locale, timezone)}</p>

      <Toggle
        label={T('Limit to selected weekdays')}
        checked={days != null}
        onChange={enabled => onChange({ ...settings, allowedDays: enabled ? ALL_DAYS : null })}
      />
      {days != null && (
        <>
          <div className="schedule-weekdays">
            {MONDAY_FIRST.map(day => (
              <label key={day}>
                <input
                  type="checkbox"
                  checked={days.includes(day)}
                  onChange={event =>
                    onChange({
                      ...settings,
                      allowedDays: event.target.checked
                        ? [...days, day]
                        : days.filter(value => value !== day)
                    })
                  }
                />
                {weekday.format(new Date(2024, 0, 7 + day))}
              </label>
            ))}
          </div>
          <button
            type="button"
            className="btn btn-outline btn-compact"
            onClick={() => onChange({ ...settings, allowedDays: MON_TO_FRI })}
          >
            {T('Weekdays (Mon–Fri)')}
          </button>
          <p className="platform-hint">
            {T('Weekdays means Monday–Friday; public holidays are not excluded.')}
          </p>
        </>
      )}

      <Toggle
        label={T('Limit to a daily time window')}
        checked={daily != null}
        onChange={enabled =>
          onChange({ ...settings, dailyWindow: enabled ? { start: '', end: '' } : null })
        }
      />
      {daily != null && (
        <div className="platform-row-controls">
          {(['start', 'end'] as const).map(boundary => (
            <label className="platform-field" key={boundary}>
              <span>
                {T(
                  boundary === 'start'
                    ? 'Window start (inclusive)'
                    : 'Window end (inclusive minute)'
                )}
              </span>
              <input
                type="time"
                className="input schedule-control schedule-time-control"
                value={daily[boundary]}
                aria-invalid={error === 'time'}
                onChange={event =>
                  onChange({
                    ...settings,
                    dailyWindow: { ...daily, [boundary]: event.target.value }
                  })
                }
              />
            </label>
          ))}
        </div>
      )}

      {error && (
        <p className="schedule-note status-bad" role="alert">
          {T(
            error === 'days'
              ? 'No weekdays selected — automatic exports are paused.'
              : 'Choose valid, different start and end times — automatic exports are paused.'
          )}
        </p>
      )}
      {daily != null && (
        <p className="platform-hint">
          {T(
            'Interval schedules follow window start + N × interval, not save time or last run. Only the latest due slot runs after a late wake. Explicit daily/weekly times take priority.'
          )}
        </p>
      )}
      {(days != null || daily != null) && (
        <p className="platform-hint">
          {T(
            'With days/hours restrictions, the browser checks once per minute. Platform export frequencies stay unchanged.'
          )}
        </p>
      )}
      <p className="platform-hint">
        {T(
          'An overnight window belongs to its starting weekday. After the window closes, no new provider requests start; downloads already started can finish. Run now bypasses these restrictions.'
        )}
      </p>
    </fieldset>
  )
}
