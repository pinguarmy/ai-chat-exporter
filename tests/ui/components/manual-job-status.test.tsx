// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { ManualJobStatus, formatCountdown } from '../../../src/components/popup/ManualJobStatus'
import { DEFAULT_SETTINGS } from '../../../src/core/types'
import type { ManualExportJob } from '../../../src/core/manual-export-job'

const job = (overrides: Partial<ManualExportJob>): ManualExportJob => ({
  id: 'j',
  status: 'waiting',
  items: [
    { id: 'a', title: 'A', platform: 'claude', url: 'https://claude.ai/chat/a' },
    { id: 'b', title: 'B', platform: 'claude', url: 'https://claude.ai/chat/b' }
  ],
  settings: DEFAULT_SETTINGS,
  completedIds: ['a'],
  failed: [],
  updatedAt: 0,
  ...overrides
})
const T = (key: string) => key
const renderJob = (value: ManualExportJob, onStop = vi.fn()) =>
  render(
    <ManualJobStatus
      manualJob={value}
      loading={false}
      locale="en"
      T={T}
      onStop={onStop}
      onResume={vi.fn()}
      onRetryFailed={vi.fn()}
    />
  )

beforeEach(() => vi.useFakeTimers())
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

it('formats countdowns as m:ss', () => {
  expect(formatCountdown(150_000)).toBe('2:30')
  expect(formatCountdown(1)).toBe('0:01')
  expect(formatCountdown(-5)).toBe('0:00')
})

it('shows a live countdown while waiting and keeps Stop available', () => {
  const onStop = vi.fn()
  renderJob(job({ resumeAt: Date.now() + 150_000, waitingPlatform: 'claude' }), onStop)
  expect(
    screen.getByText(/Claude is limiting requests\. Resuming automatically in 2:30/)
  ).toBeTruthy()
  expect(screen.getByText(/Completed files are kept/)).toBeTruthy()
  act(() => {
    vi.advanceTimersByTime(30_000)
  })
  expect(screen.getByText(/Resuming automatically in 2:00/)).toBeTruthy()
  screen.getByRole('button', { name: 'Stop Export' }).click()
  expect(onStop).toHaveBeenCalled()
  expect(screen.queryByRole('button', { name: 'Resume remaining' })).toBeNull()
})

it('explains a rate-limit pause and offers Resume remaining once its automatic resume is spent', () => {
  renderJob(
    job({ status: 'interrupted', interruptReason: 'rate_limited', waitingPlatform: 'claude' })
  )
  expect(screen.getByText(/Resume remaining to continue/)).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Resume remaining' })).toBeTruthy()
})
