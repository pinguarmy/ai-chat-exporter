/**
 * Storage for the per-provider scheduled-export cooldown. The pure rules live
 * in core/scheduled-rate-limit.ts.
 */
import type { ExportablePlatform } from '../core/types'
import {
  nextScheduledCooldown,
  readScheduledRateLimit,
  scheduledRateLimitKey,
  type ScheduledRateLimitState,
  type ScheduledThrottleSignal
} from '../core/scheduled-rate-limit'

/** Persist (and return) the cooldown after a throttled run; the streak grows each time. */
export async function recordScheduledPlatformCooldown(
  platform: ExportablePlatform,
  signal: ScheduledThrottleSignal,
  now: number = Date.now()
): Promise<ScheduledRateLimitState | undefined> {
  const key = scheduledRateLimitKey(platform)
  try {
    const stored = await chrome.storage.local.get(key)
    const next = nextScheduledCooldown(readScheduledRateLimit(stored[key]), signal, now)
    await chrome.storage.local.set({ [key]: next })
    return next
  } catch {
    // Never let bookkeeping fail the run; the next throttle just recomputes.
    return undefined
  }
}

/** A run that read from the provider without being throttled ends the streak. */
export async function clearScheduledPlatformCooldown(platform: ExportablePlatform): Promise<void> {
  const key = scheduledRateLimitKey(platform)
  try {
    const stored = await chrome.storage.local.get(key)
    if (stored[key] !== undefined) await chrome.storage.local.remove(key)
  } catch {
    /* a stale record only delays the next run until its own `until` */
  }
}
