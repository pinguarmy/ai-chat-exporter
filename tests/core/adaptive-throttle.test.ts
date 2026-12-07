import { describe, expect, it } from 'vitest'
import {
  AdaptiveThrottle,
  BACKGROUND_THROTTLE_LIMITS,
  BASE_REQUEST_INTERVAL_MS,
  FOREGROUND_THROTTLE_LIMITS,
  MAX_INTERVAL_MS,
  RELAX_AFTER_SUCCESSES,
  THROTTLE_BACKOFF_STEPS_MS,
  createThrottleState,
  restoreThrottleState
} from '../../src/core/adaptive-throttle'
import { isExportCancelledError } from '../../src/core/export-cancel'

/** A deterministic clock whose sleep simply advances time. */
function harness(start = 1_000_000, random = () => 0) {
  let now = start
  const sleeps: number[] = []
  return {
    get now() {
      return now
    },
    advance: (ms: number) => {
      now += ms
    },
    sleeps,
    options: {
      now: () => now,
      random,
      sleep: async (ms: number, signal?: AbortSignal) => {
        if (signal?.aborted) throw new Error('Export cancelled')
        sleeps.push(ms)
        now += ms
      }
    }
  }
}

describe('AdaptiveThrottle pacing', () => {
  it('starts immediately, then spaces reads by the provider base interval', async () => {
    const h = harness()
    const t = new AdaptiveThrottle('claude', h.options)
    await t.waitForTurn()
    expect(h.sleeps).toEqual([])
    await t.waitForTurn()
    expect(h.sleeps).toEqual([BASE_REQUEST_INTERVAL_MS.claude])
  })

  it('serializes concurrent callers so reads never start in a burst', async () => {
    const h = harness()
    const t = new AdaptiveThrottle(1000, h.options)
    const starts: number[] = []
    await Promise.all(
      [0, 1, 2].map(async () => {
        await t.waitForTurn()
        starts.push(h.now)
      })
    )
    expect(starts).toEqual([1_000_000, 1_001_000, 1_002_000])
  })

  it('adds up to 25% jitter to the spacing', async () => {
    const h = harness(0, () => 1)
    const t = new AdaptiveThrottle(1000, h.options)
    await t.waitForTurn()
    await t.waitForTurn()
    expect(h.sleeps).toEqual([1250])
  })

  it('stops waiting as soon as the run is cancelled', async () => {
    const h = harness()
    const t = new AdaptiveThrottle(1000, h.options)
    await t.waitForTurn()
    const controller = new AbortController()
    controller.abort()
    await expect(t.waitForTurn(controller.signal)).rejects.toSatisfy(isExportCancelledError)
  })
})

describe('AdaptiveThrottle back-off', () => {
  it('waits the escalating step, doubles the interval and reports a countdown target', async () => {
    const h = harness()
    const t = new AdaptiveThrottle(2000, h.options)
    await t.waitForTurn()
    const first = t.recordThrottle()
    expect(first).toEqual({
      action: 'wait',
      waitMs: THROTTLE_BACKOFF_STEPS_MS[0],
      resumeAt: h.now + THROTTLE_BACKOFF_STEPS_MS[0]
    })
    expect(t.intervalMs).toBe(4000)
    const countdowns: number[] = []
    await t.waitForTurn(undefined, at => countdowns.push(at))
    expect(countdowns).toEqual([first.resumeAt])
    expect(h.now).toBe(first.resumeAt)

    const second = t.recordThrottle()
    expect(second.action === 'wait' && second.waitMs).toBe(THROTTLE_BACKOFF_STEPS_MS[1])
    expect(t.intervalMs).toBe(8000)
  })

  it('honours a longer Retry-After from the provider', () => {
    const h = harness()
    const t = new AdaptiveThrottle(2000, h.options)
    const decision = t.recordThrottle(7 * 60_000)
    expect(decision).toMatchObject({ action: 'wait', waitMs: 7 * 60_000 })
  })

  it('never lets the interval exceed the cap', () => {
    const t = new AdaptiveThrottle(2000, {
      ...harness().options,
      limits: { ...BACKGROUND_THROTTLE_LIMITS, maxConsecutiveThrottles: 100 }
    })
    for (let i = 0; i < 20; i++) t.recordThrottle()
    expect(t.intervalMs).toBe(MAX_INTERVAL_MS)
  })

  it('relaxes toward the base interval after steady success, and resets the streak', () => {
    const t = new AdaptiveThrottle(2000, harness().options)
    t.recordThrottle()
    t.recordThrottle()
    expect(t.intervalMs).toBe(8000)
    for (let i = 0; i < RELAX_AFTER_SUCCESSES; i++) t.recordSuccess()
    expect(t.intervalMs).toBe(6400)
    expect(t.snapshot().consecutiveThrottles).toBe(0)
    for (let i = 0; i < RELAX_AFTER_SUCCESSES * 20; i++) t.recordSuccess()
    expect(t.intervalMs).toBe(2000)
  })

  it('pauses after too many throttles in a row', () => {
    const t = new AdaptiveThrottle('claude', {
      ...harness().options,
      limits: { ...FOREGROUND_THROTTLE_LIMITS, maxTotalWaitMs: Number.MAX_SAFE_INTEGER }
    })
    const decisions = Array.from(
      { length: FOREGROUND_THROTTLE_LIMITS.maxConsecutiveThrottles + 1 },
      () => t.recordThrottle()
    )
    expect(decisions.slice(0, -1).every(d => d.action === 'wait')).toBe(true)
    expect(decisions.at(-1)).toMatchObject({ action: 'pause', reason: 'too_many_throttles' })
  })

  it('pauses instead of waiting longer than a single wait may last, keeping the resume time', () => {
    const h = harness()
    const t = new AdaptiveThrottle('claude', h.options)
    const decision = t.recordThrottle(2 * 60 * 60_000)
    expect(decision).toMatchObject({
      action: 'pause',
      reason: 'wait_too_long',
      resumeAt: h.now + 2 * 60 * 60_000
    })
    expect(t.nextAllowedAt).toBe(h.now + 2 * 60 * 60_000)
  })

  it('pauses once the run has waited its total budget', () => {
    const t = new AdaptiveThrottle('claude', {
      ...harness().options,
      limits: { maxSingleWaitMs: 60_000, maxConsecutiveThrottles: 100, maxTotalWaitMs: 50_000 }
    })
    expect(t.recordThrottle().action).toBe('wait')
    t.recordSuccess()
    expect(t.recordThrottle()).toMatchObject({ action: 'pause', reason: 'total_wait_exceeded' })
  })
})

describe('AdaptiveThrottle state persistence', () => {
  it('round-trips through a snapshot', () => {
    const h = harness()
    const t = new AdaptiveThrottle('chatgpt', h.options)
    t.recordThrottle(45_000)
    const restored = new AdaptiveThrottle(
      restoreThrottleState(JSON.parse(JSON.stringify(t.snapshot())), 'chatgpt', h.now),
      h.options
    )
    expect(restored.snapshot()).toEqual(t.snapshot())
  })

  it('starts fresh from malformed persisted state', () => {
    expect(restoreThrottleState({ intervalMs: 'x' }, 'grok', 5)).toEqual(
      createThrottleState('grok', 5)
    )
    expect(restoreThrottleState(null, 'grok', 5)).toEqual(createThrottleState('grok', 5))
    expect(
      restoreThrottleState({ ...createThrottleState('grok', 5), nextAllowedAt: 1e15 }, 'grok', 5)
    ).toEqual(createThrottleState('grok', 5))
  })
})
