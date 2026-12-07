/**
 * Background scheduled-export status: polls storage for the last-run summary
 * and per-platform checkpoints, derives each platform's next run locally, and
 * exposes the manual trigger / stop / clear-history actions.
 */

import { useEffect, useState } from 'react'
import type {
  ExportablePlatform,
  ScheduledExportSettings,
  ScheduledExportStatus
} from '../../../core/types'
import {
  RECENT_CHATGPT_SCHEDULE_KEY,
  type RecentChatGptScheduleState
} from '../../../core/recent-chatgpt'
import { ALL_PLATFORMS } from '../../../core/scheduled-export'
import {
  activeScheduledCooldownUntil,
  scheduledRateLimitKey
} from '../../../core/scheduled-rate-limit'
import { getNextWindowedScheduledRunAt } from '../../../core/scheduled-window'
import { sendBackgroundMessage } from '../../../platform/background-messages'
import { createLogger, errorName } from '../../../core/logger'

const log = createLogger('Options')

const platformKeys = ALL_PLATFORMS

export function useScheduledExportStatus(scheduleSettings: ScheduledExportSettings) {
  const [scheduleStatus, setScheduleStatus] = useState<ScheduledExportStatus | null>(null)
  const [nextRunAt, setNextRunAt] = useState<Partial<Record<ExportablePlatform, number | null>>>({})
  // Per-provider cooldown after a throttled run (active entries only).
  const [rateLimitedUntil, setRateLimitedUntil] = useState<
    Partial<Record<ExportablePlatform, number>>
  >({})
  const [stoppingScheduledExport, setStoppingScheduledExport] = useState(false)

  // The background task owns the final state. Keep the destructive action
  // disabled while its cancellation is unwinding, then re-enable it as soon
  // as storage confirms the run has finished.
  useEffect(() => {
    if (scheduleStatus && !scheduleStatus.isRunning) {
      setStoppingScheduledExport(false)
    }
  }, [scheduleStatus])

  // Poll status and the per-platform checkpoints periodically. The next run
  // is derived locally from the same schedule rules as the worker, so it does
  // not need another persisted field that could drift from the checkpoint.
  useEffect(() => {
    const loadStatus = async () => {
      try {
        const checkpointKeys = platformKeys.map(platform => `scheduledExport-lastRun-${platform}`)
        const result = await chrome.storage.local.get([
          'scheduledExportStatus',
          RECENT_CHATGPT_SCHEDULE_KEY,
          ...platformKeys.map(scheduledRateLimitKey),
          ...checkpointKeys
        ])
        const status = (result.scheduledExportStatus as ScheduledExportStatus | undefined) || null
        setScheduleStatus(status)

        const now = Date.now()
        const cooldowns: Partial<Record<ExportablePlatform, number>> = {}
        for (const platform of platformKeys) {
          const until = activeScheduledCooldownUntil(result[scheduledRateLimitKey(platform)], now)
          if (until !== undefined) cooldowns[platform] = until
        }
        setRateLimitedUntil(cooldowns)

        if (!scheduleSettings.enabled) {
          setNextRunAt({})
          return
        }

        const nextRuns: Partial<Record<ExportablePlatform, number | null>> = {}
        for (const platform of platformKeys) {
          const config = scheduleSettings.platforms[platform]
          if (!config?.enabled) continue
          const state =
            platform === 'chatgpt'
              ? (result[RECENT_CHATGPT_SCHEDULE_KEY] as RecentChatGptScheduleState | undefined)
              : undefined
          const lastRunValue =
            platform === 'chatgpt' && config.recentChangedOnly
              ? state?.lastAttemptAt
              : result[`scheduledExport-lastRun-${platform}`]
          const lastRun =
            typeof lastRunValue === 'number' && Number.isFinite(lastRunValue) ? lastRunValue : 0
          // `null`: the weekday/hour restriction leaves no automatic slot.
          const due = getNextWindowedScheduledRunAt(config, lastRun, now, scheduleSettings)
          nextRuns[platform] =
            due === null
              ? null
              : Math.max(due, state?.retryAfterUntil ?? 0, cooldowns[platform] ?? 0)
        }
        setNextRunAt(nextRuns)
      } catch {
        /* next-run times are informational; keep the previous values when storage is unreadable */
      }
    }
    loadStatus()
    const interval = setInterval(loadStatus, 5000)
    return () => clearInterval(interval)
  }, [scheduleSettings])

  /**
   * Trigger manual scheduled export run
   */
  const triggerScheduledExport = async () => {
    try {
      await sendBackgroundMessage({ type: 'SCHEDULED_EXPORT_RUN' })
    } catch (err) {
      log.error(`Failed to trigger scheduled export (${errorName(err)})`)
    }
  }

  const stopScheduledExport = async () => {
    setStoppingScheduledExport(true)
    try {
      const result = await sendBackgroundMessage({ type: 'SCHEDULED_EXPORT_STOP' })
      if (result?.error) throw new Error(result.error)
      if (!result?.data) {
        setStoppingScheduledExport(false)
        return
      }
      setScheduleStatus(previous =>
        previous ? { ...previous, lastRunCancelled: true, stopRequested: true } : previous
      )
    } catch (err) {
      setStoppingScheduledExport(false)
      log.error(`Failed to stop scheduled export (${errorName(err)})`)
    }
  }

  /**
   * Clear all exported history
   */
  const clearExportHistory = async () => {
    try {
      const result = await sendBackgroundMessage({ type: 'SCHEDULED_EXPORT_CLEAR_HISTORY' })
      if (result?.error) throw new Error(result.error)
      // The worker removes the persisted status; reflect that immediately
      // instead of leaving an old failure panel visible until the next poll.
      setScheduleStatus(null)
    } catch (err) {
      log.error(`Failed to clear export history (${errorName(err)})`)
    }
  }

  return {
    scheduleStatus,
    nextRunAt,
    rateLimitedUntil,
    stoppingScheduledExport,
    triggerScheduledExport,
    stopScheduledExport,
    clearExportHistory
  }
}
