import { describe, expect, it, vi } from 'vitest'
import {
  WINDOW_CLOSED_ERROR,
  WindowClosedError,
  createRunGuard,
  guardFetch,
  isRunDeadline,
  isWindowClosedError
} from '../../src/core/run-deadline'

describe('run deadline guard', () => {
  it('never closes without a deadline (manual exports and Run now)', () => {
    const guard = createRunGuard(undefined, () => Number.MAX_SAFE_INTEGER)
    expect(guard.isOpen()).toBe(true)
    expect(() => guard.check()).not.toThrow()
    expect(guard.closed).toBe(false)
  })

  it('allows requests until notAfter and closes at it, stickily', () => {
    let now = 1000
    const guard = createRunGuard({ notAfter: 2000 }, () => now)
    now = 1999
    expect(() => guard.check()).not.toThrow()
    now = 2000
    expect(() => guard.check()).toThrow(WindowClosedError)
    expect(guard.closed).toBe(true)
    now = 0 // a clock that moves backwards must not reopen a closed run
    expect(guard.isOpen()).toBe(false)
  })

  it('uses the real clock by default', () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(5000)
      const guard = createRunGuard({ notAfter: 6000 })
      expect(guard.isOpen()).toBe(true)
      vi.setSystemTime(6000)
      expect(guard.isOpen()).toBe(false)
    } finally {
      vi.useRealTimers()
    }
  })

  it('wraps fetch so the check happens immediately before each call', async () => {
    let now = 0
    const guard = createRunGuard({ notAfter: 10 }, () => now)
    const base = vi.fn(async (_input: string) => 'ok')
    const guarded = guardFetch(base, guard)
    await expect(guarded('a')).resolves.toBe('ok')
    now = 10
    expect(() => guarded('b')).toThrow(WindowClosedError)
    expect(base).toHaveBeenCalledTimes(1)
    expect(guardFetch(base, undefined)).toBe(base)
  })

  it('validates serialized deadlines and carries no private detail in its error', () => {
    expect(isRunDeadline({ notAfter: 1 })).toBe(true)
    for (const bad of [
      undefined,
      null,
      5,
      {},
      { notAfter: '1' },
      { notAfter: Infinity },
      { notAfter: NaN }
    ]) {
      expect(isRunDeadline(bad)).toBe(false)
    }
    const error = new WindowClosedError()
    expect(error.message).toBe(WINDOW_CLOSED_ERROR)
    expect(isWindowClosedError(error)).toBe(true)
    expect(isWindowClosedError(new Error(WINDOW_CLOSED_ERROR))).toBe(true)
    expect(isWindowClosedError(new Error('other'))).toBe(false)
  })
})
