/**
 * Background scheduled-export status for the options page: polls the last-run
 * summary and checkpoints, and exposes the run / stop / clear-history actions.
 */

import { useEffect, useState } from 'react'
import type {
  ExportablePlatform,
  ScheduledExportSettings,
  ScheduledExportStatus
} from '../../../core/types'
import { ALL_PLATFORMS, nextScheduledRunAt } from '../../../core/scheduled-export'
import { sendBackgroundMessage } from '../../../platform/background-messages'
import { createLogger, errorName } from '../../../core/logger'

const log = createLogger('Options')
const lastRunKey = (platform: ExportablePlatform) => `scheduledExport-lastRun-${platform}`

export function useScheduledExportStatus(scheduleSettings: ScheduledExportSettings) {
  const [scheduleStatus, setScheduleStatus] = useState<ScheduledExportStatus | null>(null)
  const [nextRunAt, setNextRunAt] = useState<Partial<Record<ExportablePlatform, number>>>({})
  const [stoppingScheduledExport, setStoppingScheduledExport] = useState(false)

  useEffect(() => {
    if (scheduleStatus && !scheduleStatus.isRunning) setStoppingScheduledExport(false)
  }, [scheduleStatus])

  useEffect(() => {
    const load = async () => {
      try {
        const stored = await chrome.storage.local.get([
          'scheduledExportStatus',
          ...ALL_PLATFORMS.map(lastRunKey)
        ])
        setScheduleStatus((stored.scheduledExportStatus as ScheduledExportStatus) || null)
        const now = Date.now()
        const next: Partial<Record<ExportablePlatform, number>> = {}
        for (const platform of ALL_PLATFORMS) {
          const lastRun = Number(stored[lastRunKey(platform)]) || 0
          next[platform] = nextScheduledRunAt(lastRun, scheduleSettings.intervalMinutes, now)
        }
        setNextRunAt(next)
      } catch {
        /* informational; keep the previous values when storage is unreadable */
      }
    }
    void load()
    const interval = setInterval(load, 5000)
    return () => clearInterval(interval)
  }, [scheduleSettings])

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
      if (!result?.data) setStoppingScheduledExport(false)
    } catch (err) {
      setStoppingScheduledExport(false)
      log.error(`Failed to stop scheduled export (${errorName(err)})`)
    }
  }

  const clearExportHistory = async () => {
    try {
      const result = await sendBackgroundMessage({ type: 'SCHEDULED_EXPORT_CLEAR_HISTORY' })
      if (result?.error) throw new Error(result.error)
      setScheduleStatus(null)
    } catch (err) {
      log.error(`Failed to clear export history (${errorName(err)})`)
    }
  }

  return {
    scheduleStatus,
    nextRunAt,
    stoppingScheduledExport,
    triggerScheduledExport,
    stopScheduledExport,
    clearExportHistory
  }
}
