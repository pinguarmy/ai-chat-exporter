/**
 * Serializable timing policy for automatic scheduled work.
 *
 * The background worker computes one absolute `notAfter` instant (the first
 * millisecond at which the user's days/hours restriction no longer allows new
 * work) and sends it with every automatic provider request. Content scripts
 * check it immediately before EVERY provider HTTP request, including
 * pagination pages and auth/detail retries, so a window that closes mid-run
 * stops new provider traffic instead of only gating the first request.
 * Manual exports and the explicit Run now action never carry a deadline.
 *
 * This module is imported by content scripts: it must stay free of i18n,
 * storage and DOM dependencies.
 */

export interface RunDeadline {
  /** Epoch milliseconds. No provider request may start at or after this instant. */
  notAfter: number
}

export const WINDOW_CLOSED_ERROR = 'AI_CHAT_EXPORTER_WINDOW_CLOSED'

/** Safe sentinel: carries no provider URL, title or content. */
export class WindowClosedError extends Error {
  constructor() {
    super(WINDOW_CLOSED_ERROR)
    this.name = 'WindowClosedError'
  }
}

export function isWindowClosedError(error: unknown): boolean {
  return (
    error instanceof WindowClosedError ||
    (error instanceof Error && error.message === WINDOW_CLOSED_ERROR)
  )
}

export function isRunDeadline(value: unknown): value is RunDeadline {
  return (
    Boolean(value) &&
    typeof value === 'object' &&
    typeof (value as { notAfter?: unknown }).notAfter === 'number' &&
    Number.isFinite((value as { notAfter: number }).notAfter)
  )
}

/**
 * A per-request guard. `closed` is sticky and records that the window closed
 * while a provider flow was running, even if a parser's own error handling
 * swallowed the thrown {@link WindowClosedError}; the runtime reads it to
 * report a paused (not failed, not complete) result.
 */
export interface RunGuard {
  readonly closed: boolean
  /** Throw {@link WindowClosedError} when no new provider request may start. */
  check(): void
  /** Non-throwing form of {@link check}. */
  isOpen(): boolean
}

export interface ProviderRequestOptions {
  /** Absent for manual exports: nothing restricts them. */
  guard?: RunGuard
}

export function createRunGuard(
  deadline?: RunDeadline,
  now: () => number = () => Date.now()
): RunGuard {
  let closed = false
  const guard: RunGuard = {
    get closed() {
      return closed
    },
    isOpen() {
      if (closed) return false
      if (deadline && now() >= deadline.notAfter) closed = true
      return !closed
    },
    check() {
      if (!guard.isOpen()) throw new WindowClosedError()
    }
  }
  return guard
}

/** Wrap a fetch-shaped function so the guard is checked immediately before each call. */
export function guardFetch<R>(
  fetchFn: (input: string, init?: RequestInit) => Promise<R>,
  guard?: RunGuard
): (input: string, init?: RequestInit) => Promise<R> {
  if (!guard) return fetchFn
  return (input, init) => {
    guard.check()
    return fetchFn(input, init)
  }
}
