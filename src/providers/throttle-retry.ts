/**
 * Bounded in-parser retry for LIST pagination pages.
 *
 * A throttle on page N of an account-history list used to truncate the list or
 * fail the whole read. A single page is cheap to repeat, so the parser retries
 * the SAME page a few times with a growing wait before giving up. Conversation
 * DETAIL reads are deliberately not retried here: detail pacing and retry is
 * orchestrated across items by the caller.
 *
 * This module is imported by content scripts: keep it free of DOM, i18n and
 * storage dependencies, and never log or retain provider text.
 */
import { isProviderRateLimitError, readRateLimit } from '../core/provider-rate-limit'
import type { RunGuard } from '../core/run-deadline'

/** Waits before retry 1, 2 and 3; the provider's Retry-After raises (never lowers) them. */
export const LIST_PAGE_RETRY_WAITS_MS: readonly number[] = [5_000, 15_000, 45_000]

/** A Retry-After longer than this is surfaced to the orchestrator, not slept in-parser. */
export const MAX_IN_PARSER_RETRY_AFTER_MS = 120_000

export interface ListPageRetryOptions {
  guard?: RunGuard
  /** Test seam. Defaults to a timer-based sleep. */
  sleep?: (ms: number) => Promise<void>
}

const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

/**
 * Run `attempt` (one page fetch + JSON read that throws a rate-limit error when
 * throttled). On a throttle, wait and run it again, up to three retries. The
 * guard is checked immediately before every retry, after the wait. The final
 * throttle error is rethrown for the caller to turn into "nothing fetched"
 * (throw) or "partial list" (rateLimited metadata). Any other error, including
 * a closed-window error, propagates immediately.
 */
export async function retryThrottledListPage<T>(
  attempt: () => Promise<T>,
  options: ListPageRetryOptions = {}
): Promise<T> {
  const sleep = options.sleep ?? defaultSleep
  for (let retry = 0; ; retry++) {
    try {
      options.guard?.check()
      return await attempt()
    } catch (error) {
      if (!isProviderRateLimitError(error) || retry >= LIST_PAGE_RETRY_WAITS_MS.length) throw error
      const { retryAfterMs } = readRateLimit(error)
      if (retryAfterMs !== undefined && retryAfterMs > MAX_IN_PARSER_RETRY_AFTER_MS) throw error
      await sleep(Math.max(retryAfterMs ?? 0, LIST_PAGE_RETRY_WAITS_MS[retry]))
    }
  }
}

/** List metadata fragment for a list that stopped partway because of throttling. */
export function throttledListMeta(error: unknown): { rateLimited: true; retryAfterMs?: number } {
  const { retryAfterMs } = readRateLimit(error)
  return retryAfterMs === undefined ? { rateLimited: true } : { rateLimited: true, retryAfterMs }
}
