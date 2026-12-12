// @vitest-environment jsdom
import { render, cleanup } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { PlatformScheduleLedger } from '../../../src/components/options/PlatformScheduleLedger'
import { ChatGptHistory } from '../../../src/components/options/ChatGptHistory'
import { getDefaultScheduledExportSettings } from '../../../src/core/scheduled-export'
import type { ScheduledExportStatus } from '../../../src/core/types'

vi.hoisted(() => {
  vi.stubGlobal('chrome', { runtime: { getManifest: () => ({ version: '1.0' }) } })
})
afterEach(cleanup)

it('separates manual page coverage from the recent activity window', () => {
  const schedule = getDefaultScheduledExportSettings()
  schedule.enabled = true
  Object.assign(schedule.platforms.chatgpt, { enabled: true, recentChangedOnly: true })
  function panels(mode?: 'preview' | 'apply') {
    const status: ScheduledExportStatus = {
      lastRunExported: 0,
      lastRunFailed: 0,
      isRunning: false,
      recentChatGpt: {
        mode,
        previewId: mode ? 'plan' : undefined,
        checkedAt: 1,
        pending: 1,
        discovered: 4,
        partialCoverage: true,
        stoppedAfterConsecutiveFailures: mode === 'apply',
        windowGap: true,
        unknownVersions: 1,
        upToDate: 2,
        missingActivity: 1
      }
    }
    return (
      <>
        <PlatformScheduleLedger
          scheduleSettings={schedule}
          scheduleStatus={status}
          nextRunAt={{}}
          locale="en"
          T={key => key}
          saveScheduleSettings={vi.fn()}
        />
        <ChatGptHistory status={status} locale="en" />
      </>
    )
  }
  const view = render(panels())
  expect(view.getByText(/first list page may not cover/)).toBeTruthy()
  for (const mode of ['preview', 'apply'] as const) {
    view.rerender(panels(mode))
    expect(view.queryByText(/first list page may not cover/)).toBeNull()
    expect(view.getByText(/recent window may have gaps/)).toBeTruthy()
    if (mode === 'preview') {
      expect(view.getByText(/2 already up to date/)).toBeTruthy()
      expect(view.getByText(/Missing activity time for 1/)).toBeTruthy()
    }
    if (mode === 'apply') expect(view.getByText(/Stopped after 3 failed attempts/)).toBeTruthy()
    expect(view.getByText(/This page may leave gaps/)).toBeTruthy()
    expect(view.getByRole('button', { name: 'Download previewed batch' })).toBeTruthy()
  }
})
