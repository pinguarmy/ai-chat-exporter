/**
 * Per-provider cooldown for automatic scheduled exports (issue #46).
 *
 * When a provider keeps throttling a run, the run stops that provider and
 * records `until`: the earliest time the alarm scan may start it again. The
 * record holds numbers only (no provider text, URL or identifier) and lives in
 * its own storage key per provider, so a missing key (older installs) simply
 * means "no cooldown" and the status object can be rewritten freely.
 */
import type { AdaptiveThrottleLimits } from './adaptive-throttle'
import { normalizeRetryAfterMs } from './provider-rate-limit'
import type { ExportablePlatform } from './types'

/** A background run never lingers for hours: it rides out short throttles only. */
export const SCHEDULED_THROTTLE_LIMITS: AdaptiveThrottleLimits = {
  maxSingleWaitMs: 5 * 60_000,
  maxConsecutiveThrottles: 4,
  maxTotalWaitMs: 20 * 60_000
}

/** Cooldown floor per consecutive throttled run (the last step repeats). */
export const SCHEDULED_COOLDOWN_STEPS_MS: readonly number[] = [
  2 * 60_000,
  5 * 60_000,
  10 * 60_000,
  20 * 60_000,
  40 * 60_000,
  60 * 60_000
]

/** A cooldown that ended this long ago no longer counts toward the streak. */
const STREAK_FORGET_AFTER_MS = 24 * 60 * 60_000

export interface ScheduledRateLimitState {
  /** Epoch ms before which automatic runs skip this provider. */
  until: number
  /** Consecutive throttled runs (1 = first). */
  streak: number
}

export const scheduledRateLimitKey = (platform: ExportablePlatform): string =>
  `scheduledExport-rateLimit-${platform}`

/** Validate a stored record; anything malformed means "no cooldown". */
export function readScheduledRateLimit(value: unknown): ScheduledRateLimitState | undefined {
  if (!value || typeof value !== 'object') return undefined
  const { until, streak } = value as Partial<Record<keyof ScheduledRateLimitState, unknown>>
  if (typeof until !== 'number' || !Number.isFinite(until) || until <= 0) return undefined
  const count =
    typeof streak === 'number' && Number.isFinite(streak) && streak >= 1
      ? Math.min(1000, Math.floor(streak))
      : 1
  return { until, streak: count }
}

/** The cooldown end for a provider, or undefined when none is active at `now`. */
export function activeScheduledCooldownUntil(value: unknown, now: number): number | undefined {
  const state = readScheduledRateLimit(value)
  return state && state.until > now ? state.until : undefined
}

export interface ScheduledThrottleSignal {
  /** What the provider asked for (Retry-After), when it said so. */
  retryAfterMs?: number
  /** When the in-run throttle said the next read could start. */
  resumeAt?: number
}

/**
 * The next cooldown: the longest of the provider's Retry-After, the in-run
 * back-off and this streak's step, so repeated throttled runs wait longer.
 */
export function nextScheduledCooldown(
  previous: ScheduledRateLimitState | undefined,
  signal: ScheduledThrottleSignal,
  now: number
): ScheduledRateLimitState {
  const continues = previous !== undefined && now - previous.until < STREAK_FORGET_AFTER_MS
  const streak = continues ? previous.streak + 1 : 1
  const step =
    SCHEDULED_COOLDOWN_STEPS_MS[Math.min(streak - 1, SCHEDULED_COOLDOWN_STEPS_MS.length - 1)]
  const advertised = normalizeRetryAfterMs(signal.retryAfterMs) ?? 0
  const inRun =
    typeof signal.resumeAt === 'number' && Number.isFinite(signal.resumeAt)
      ? Math.max(0, signal.resumeAt - now)
      : 0
  return { until: now + Math.max(step, advertised, inRun), streak }
}
