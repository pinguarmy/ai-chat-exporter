/**
 * Adaptive pacing for long runs against one provider (issue #46 follow-up).
 *
 * Providers (and the CDNs in front of them) throttle accounts that send many
 * requests in a row. Instead of failing the rest of a run, every bulk path
 * spaces provider reads with this controller and, when the provider pushes
 * back, waits and retries the same conversation automatically:
 *
 * - Each read waits for its turn: the current interval (a per-provider base
 *   plus up to 25% jitter) after the previous read started.
 * - A throttle doubles the interval (up to {@link MAX_INTERVAL_MS}) and backs
 *   off for the longer of the provider's Retry-After and an escalating step
 *   (30 s, 1, 2, 5, 10, 15 min), plus jitter.
 * - Steady success slowly relaxes the interval back toward the base.
 * - The run only pauses (for the user to resume later) when a single wait
 *   would exceed `maxSingleWaitMs`, after `maxConsecutiveThrottles` throttles
 *   without one success, or when the run's total waiting would exceed
 *   `maxTotalWaitMs`.
 *
 * The state is a plain object so the background job can persist it across an
 * MV3 worker restart. No provider text, URL or identifier is ever stored.
 */
import type { ConversationPlatform } from './types'
import { EXPORT_CANCELLED_MESSAGE, throwIfExportCancelled } from './export-cancel'
import { normalizeRetryAfterMs } from './provider-rate-limit'

/** Minimum spacing between provider reads before any throttling is seen. */
export const BASE_REQUEST_INTERVAL_MS: Readonly<Record<ConversationPlatform, number>> = {
  claude: 2000,
  chatgpt: 1200,
  gemini: 1500,
  deepseek: 1200,
  grok: 1500,
  // Each read opens a whole page in the user's tab.
  'google-ai-mode': 3000
}

export const MAX_INTERVAL_MS = 20_000
/** Escalating back-off after consecutive throttles (the last step repeats). */
export const THROTTLE_BACKOFF_STEPS_MS: readonly number[] = [
  30_000, 60_000, 120_000, 300_000, 600_000, 900_000
]
/** Successes needed before the interval relaxes one step toward the base. */
export const RELAX_AFTER_SUCCESSES = 10
const RELAX_FACTOR = 0.8
const INTERVAL_JITTER = 0.25
const BACKOFF_JITTER = 0.2

export interface AdaptiveThrottleLimits {
  /** A single wait longer than this pauses the run instead. */
  maxSingleWaitMs: number
  /** Throttles in a row (no success in between) before the run pauses. */
  maxConsecutiveThrottles: number
  /** Total time a run may spend waiting on throttles before it pauses. */
  maxTotalWaitMs: number
}

/** The popup must stay open while it waits, so it gives up sooner. */
export const FOREGROUND_THROTTLE_LIMITS: AdaptiveThrottleLimits = {
  maxSingleWaitMs: 15 * 60_000,
  maxConsecutiveThrottles: 6,
  maxTotalWaitMs: 60 * 60_000
}

/** The background job survives worker restarts (alarms), so it can wait longer. */
export const BACKGROUND_THROTTLE_LIMITS: AdaptiveThrottleLimits = {
  maxSingleWaitMs: 60 * 60_000,
  maxConsecutiveThrottles: 8,
  maxTotalWaitMs: 4 * 60 * 60_000
}

/** Serializable controller state (safe to persist: numbers only). */
export interface AdaptiveThrottleState {
  baseIntervalMs: number
  intervalMs: number
  /** Epoch ms before which no new provider read may start. */
  nextAllowedAt: number
  consecutiveThrottles: number
  successesSinceChange: number
  totalWaitMs: number
  throttleCount: number
}

export type ThrottleDecision =
  | {
      action: 'wait'
      /** How long the controller will hold the next read back. */
      waitMs: number
      /** Epoch ms when the next read may start (for countdown UI). */
      resumeAt: number
    }
  | {
      action: 'pause'
      reason: 'wait_too_long' | 'too_many_throttles' | 'total_wait_exceeded'
      /** Earliest sensible time to resume, when known. */
      resumeAt: number
    }

export interface AdaptiveThrottleOptions {
  limits?: AdaptiveThrottleLimits
  now?: () => number
  random?: () => number
  sleep?: (ms: number, signal?: AbortSignal) => Promise<void>
}

export function createThrottleState(
  platform: ConversationPlatform | number,
  now: number = Date.now()
): AdaptiveThrottleState {
  const base =
    typeof platform === 'number'
      ? Math.max(0, Math.floor(platform))
      : (BASE_REQUEST_INTERVAL_MS[platform] ?? 1500)
  return {
    baseIntervalMs: base,
    intervalMs: base,
    nextAllowedAt: now,
    consecutiveThrottles: 0,
    successesSinceChange: 0,
    totalWaitMs: 0,
    throttleCount: 0
  }
}

/** Validate persisted state; anything malformed starts fresh for the platform. */
export function restoreThrottleState(
  value: unknown,
  platform: ConversationPlatform | number,
  now: number = Date.now()
): AdaptiveThrottleState {
  const fresh = createThrottleState(platform, now)
  if (!value || typeof value !== 'object') return fresh
  const v = value as Partial<Record<keyof AdaptiveThrottleState, unknown>>
  const num = (x: unknown, min: number, max: number): number | undefined =>
    typeof x === 'number' && Number.isFinite(x) && x >= min && x <= max ? x : undefined
  const intervalMs = num(v.intervalMs, fresh.baseIntervalMs, MAX_INTERVAL_MS)
  const nextAllowedAt = num(v.nextAllowedAt, 0, now + 24 * 60 * 60_000)
  const consecutiveThrottles = num(v.consecutiveThrottles, 0, 1000)
  const successesSinceChange = num(v.successesSinceChange, 0, 1e9)
  const totalWaitMs = num(v.totalWaitMs, 0, 1e12)
  const throttleCount = num(v.throttleCount, 0, 1e9)
  if (
    intervalMs === undefined ||
    nextAllowedAt === undefined ||
    consecutiveThrottles === undefined ||
    successesSinceChange === undefined ||
    totalWaitMs === undefined ||
    throttleCount === undefined
  )
    return fresh
  return {
    baseIntervalMs: fresh.baseIntervalMs,
    intervalMs,
    nextAllowedAt,
    consecutiveThrottles,
    successesSinceChange,
    totalWaitMs,
    throttleCount
  }
}

function abortableSleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error(EXPORT_CANCELLED_MESSAGE))
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(new Error(EXPORT_CANCELLED_MESSAGE))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

export class AdaptiveThrottle {
  private state: AdaptiveThrottleState
  private readonly limits: AdaptiveThrottleLimits
  private readonly now: () => number
  private readonly random: () => number
  private readonly sleep: (ms: number, signal?: AbortSignal) => Promise<void>
  private turn: Promise<void> = Promise.resolve()

  constructor(
    platformOrState: ConversationPlatform | number | AdaptiveThrottleState,
    options: AdaptiveThrottleOptions = {}
  ) {
    this.now = options.now ?? (() => Date.now())
    this.random = options.random ?? Math.random
    this.sleep = options.sleep ?? abortableSleep
    this.limits = options.limits ?? FOREGROUND_THROTTLE_LIMITS
    this.state =
      typeof platformOrState === 'object'
        ? { ...platformOrState }
        : createThrottleState(platformOrState, this.now())
  }

  /** A copy of the current state, for persistence. */
  snapshot(): AdaptiveThrottleState {
    return { ...this.state }
  }

  /** Epoch ms before which no read starts (a countdown target while backing off). */
  get nextAllowedAt(): number {
    return this.state.nextAllowedAt
  }

  get intervalMs(): number {
    return this.state.intervalMs
  }

  /**
   * Wait until the next provider read may start, then reserve that start.
   * Calls are serialized, so concurrent workers never start in a burst.
   * `onWait` is told the target time whenever the wait is longer than the
   * normal spacing (i.e. a throttle back-off), so the UI can show a countdown.
   */
  async waitForTurn(signal?: AbortSignal, onWait?: (resumeAt: number) => void): Promise<void> {
    let release!: () => void
    const mine = new Promise<void>(resolve => (release = resolve))
    const previous = this.turn
    this.turn = previous.then(
      () => mine,
      () => mine
    )
    await previous
    try {
      throwIfExportCancelled(signal)
      const waitMs = this.state.nextAllowedAt - this.now()
      if (waitMs > 0) {
        if (waitMs > this.state.intervalMs * (1 + INTERVAL_JITTER))
          onWait?.(this.state.nextAllowedAt)
        await this.sleep(waitMs, signal)
      }
      throwIfExportCancelled(signal)
      const jitter = 1 + this.random() * INTERVAL_JITTER
      // A late timer must never shorten the spacing for the next read.
      this.state.nextAllowedAt = this.now() + Math.round(this.state.intervalMs * jitter)
    } finally {
      release()
    }
  }

  /** A read succeeded: forget the throttle streak and slowly speed back up. */
  recordSuccess(): void {
    this.state.consecutiveThrottles = 0
    this.state.successesSinceChange += 1
    if (
      this.state.successesSinceChange >= RELAX_AFTER_SUCCESSES &&
      this.state.intervalMs > this.state.baseIntervalMs
    ) {
      this.state.intervalMs = Math.max(
        this.state.baseIntervalMs,
        Math.round(this.state.intervalMs * RELAX_FACTOR)
      )
      this.state.successesSinceChange = 0
    }
  }

  /**
   * The provider throttled a read. Slow down and decide whether to wait and
   * retry the same item automatically or to pause the run for later.
   */
  recordThrottle(retryAfterMs?: number): ThrottleDecision {
    const now = this.now()
    const advertised = normalizeRetryAfterMs(retryAfterMs) ?? 0
    this.state.throttleCount += 1
    this.state.consecutiveThrottles += 1
    this.state.successesSinceChange = 0
    this.state.intervalMs = Math.min(
      MAX_INTERVAL_MS,
      Math.max(this.state.baseIntervalMs, this.state.intervalMs * 2)
    )
    const step =
      THROTTLE_BACKOFF_STEPS_MS[
        Math.min(this.state.consecutiveThrottles - 1, THROTTLE_BACKOFF_STEPS_MS.length - 1)
      ]
    const waitMs = Math.round(Math.max(advertised, step) * (1 + this.random() * BACKOFF_JITTER))
    const resumeAt = now + waitMs

    let reason: Extract<ThrottleDecision, { action: 'pause' }>['reason'] | null = null
    if (this.state.consecutiveThrottles > this.limits.maxConsecutiveThrottles)
      reason = 'too_many_throttles'
    else if (waitMs > this.limits.maxSingleWaitMs) reason = 'wait_too_long'
    else if (this.state.totalWaitMs + waitMs > this.limits.maxTotalWaitMs)
      reason = 'total_wait_exceeded'

    // Either way, nothing may start before the back-off has elapsed.
    this.state.nextAllowedAt = Math.max(this.state.nextAllowedAt, resumeAt)
    if (reason) return { action: 'pause', reason, resumeAt }
    this.state.totalWaitMs += waitMs
    return { action: 'wait', waitMs, resumeAt }
  }
}
