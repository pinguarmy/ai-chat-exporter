import { describe, expect, it } from 'vitest'
import {
  SCHEDULED_COOLDOWN_STEPS_MS,
  SCHEDULED_THROTTLE_LIMITS,
  activeScheduledCooldownUntil,
  nextScheduledCooldown,
  readScheduledRateLimit
} from '../../src/core/scheduled-rate-limit'

const MINUTE = 60_000

describe('scheduled cooldown rules', () => {
  it('keeps a background run from lingering for hours', () => {
    expect(SCHEDULED_THROTTLE_LIMITS).toEqual({
      maxSingleWaitMs: 5 * MINUTE,
      maxConsecutiveThrottles: 4,
      maxTotalWaitMs: 20 * MINUTE
    })
  })

  it('lengthens the cooldown for each consecutive throttled run and then repeats the last step', () => {
    let state = undefined as ReturnType<typeof readScheduledRateLimit>
    const now = 1_000_000_000_000
    const lengths: number[] = []
    for (let i = 0; i < 8; i++) {
      state = nextScheduledCooldown(state, {}, now)
      lengths.push(state.until - now)
      expect(state.streak).toBe(i + 1)
    }
    expect(lengths.slice(0, 6)).toEqual([...SCHEDULED_COOLDOWN_STEPS_MS])
    expect(lengths[7]).toBe(SCHEDULED_COOLDOWN_STEPS_MS.at(-1))
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b))
  })

  it('takes the longest of Retry-After, the in-run back-off and the streak step', () => {
    const now = 5_000_000
    expect(nextScheduledCooldown(undefined, { retryAfterMs: 30 * MINUTE }, now).until).toBe(
      now + 30 * MINUTE
    )
    expect(nextScheduledCooldown(undefined, { resumeAt: now + 7 * MINUTE }, now).until).toBe(
      now + 7 * MINUTE
    )
    expect(nextScheduledCooldown(undefined, { retryAfterMs: 1000 }, now).until).toBe(
      now + SCHEDULED_COOLDOWN_STEPS_MS[0]
    )
  })

  it('forgets a streak whose cooldown ended long ago', () => {
    const now = 10 * 24 * 60 * MINUTE
    const next = nextScheduledCooldown({ until: now - 25 * 60 * MINUTE, streak: 5 }, {}, now)
    expect(next.streak).toBe(1)
  })

  it('validates stored records', () => {
    expect(readScheduledRateLimit(undefined)).toBeUndefined()
    expect(readScheduledRateLimit({ until: 'x' })).toBeUndefined()
    expect(readScheduledRateLimit({ until: -1 })).toBeUndefined()
    expect(readScheduledRateLimit({ until: 5 })).toEqual({ until: 5, streak: 1 })
    expect(activeScheduledCooldownUntil({ until: 100, streak: 2 }, 99)).toBe(100)
    expect(activeScheduledCooldownUntil({ until: 100, streak: 2 }, 100)).toBeUndefined()
  })
})
