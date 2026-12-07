/**
 * A deliberately small, provider-neutral rate-limit signal.
 *
 * Provider parsers run against private web APIs whose response envelopes vary.
 * The scheduled queue only needs to know that it should stop adding pressure;
 * it must not persist raw provider messages, URLs, titles, or credentials.
 */

export const PROVIDER_RATE_LIMITED_ERROR = 'AI_CHAT_EXPORTER_RATE_LIMITED'

/** Longest provider-advertised wait we carry; anything longer is clamped. */
export const MAX_RETRY_AFTER_MS = 6 * 60 * 60_000

/** Keep only a bounded, finite, positive number of milliseconds. */
export function normalizeRetryAfterMs(value: unknown): number | undefined {
  const ms = typeof value === 'number' ? value : Number.NaN
  if (!Number.isFinite(ms) || ms <= 0) return undefined
  return Math.min(Math.ceil(ms), MAX_RETRY_AFTER_MS)
}

export class ProviderRateLimitError extends Error {
  /**
   * How long the provider asked us to wait, when it said so (Retry-After).
   * A number only: never the provider's raw header or body.
   */
  readonly retryAfterMs?: number

  constructor(retryAfterMs?: number) {
    super(PROVIDER_RATE_LIMITED_ERROR)
    this.name = 'ProviderRateLimitError'
    const normalized = normalizeRetryAfterMs(retryAfterMs)
    if (normalized !== undefined) this.retryAfterMs = normalized
  }
}

/**
 * Milliseconds a response's `Retry-After` header asks for: delay-seconds or an
 * HTTP date. Undefined when absent, malformed or already in the past.
 */
export function retryAfterMsFromResponse(
  response: { headers?: unknown } | null | undefined,
  now: number = Date.now()
): number | undefined {
  const headers = response?.headers as { get?: (name: string) => string | null } | undefined
  let raw: string | null
  try {
    raw = typeof headers?.get === 'function' ? headers.get('retry-after') : null
  } catch {
    raw = null
  }
  const value = raw?.trim()
  if (!value) return undefined
  if (/^\d+(?:\.\d+)?$/.test(value)) return normalizeRetryAfterMs(Number(value) * 1000)
  const at = Date.parse(value)
  return Number.isFinite(at) ? normalizeRetryAfterMs(at - now) : undefined
}

/** The rate-limit error for a throttled response, carrying its Retry-After. */
export function rateLimitErrorFromResponse(
  response: { headers?: unknown } | null | undefined,
  now: number = Date.now()
): ProviderRateLimitError {
  return new ProviderRateLimitError(retryAfterMsFromResponse(response, now))
}

/** What an orchestrator needs to know about a provider read that failed. */
export interface RateLimitSignal {
  rateLimited: boolean
  retryAfterMs?: number
}

/**
 * Read the rate-limit signal from anything a provider read can fail with: a
 * thrown error, an error string, or a parser-runtime response shaped
 * `{ error, meta: { rateLimited, retryAfterMs } }`.
 */
export function readRateLimit(value: unknown): RateLimitSignal {
  if (value == null) return { rateLimited: false }
  if (typeof value === 'object' && !(value instanceof Error)) {
    const record = value as { error?: unknown; meta?: unknown }
    const meta = (record.meta && typeof record.meta === 'object' ? record.meta : {}) as {
      rateLimited?: unknown
      retryAfterMs?: unknown
    }
    const rateLimited = meta.rateLimited === true || isProviderRateLimitError(record.error)
    if (!rateLimited) return { rateLimited: false }
    const retryAfterMs =
      normalizeRetryAfterMs(meta.retryAfterMs) ??
      (record.error instanceof ProviderRateLimitError ? record.error.retryAfterMs : undefined)
    return retryAfterMs === undefined ? { rateLimited } : { rateLimited, retryAfterMs }
  }
  if (!isProviderRateLimitError(value)) return { rateLimited: false }
  const retryAfterMs =
    value instanceof Error
      ? normalizeRetryAfterMs((value as { retryAfterMs?: unknown }).retryAfterMs)
      : undefined
  return retryAfterMs === undefined ? { rateLimited: true } : { rateLimited: true, retryAfterMs }
}

/** Runtime-message shape for a throttled read (no provider text, only a number). */
export function rateLimitedResponse(error?: unknown): {
  error: string
  meta: { rateLimited: true; retryAfterMs?: number }
} {
  const { retryAfterMs } = readRateLimit(error ?? PROVIDER_RATE_LIMITED_ERROR)
  return {
    error: PROVIDER_RATE_LIMITED_ERROR,
    meta: retryAfterMs === undefined ? { rateLimited: true } : { rateLimited: true, retryAfterMs }
  }
}

/** A fetch response may be a lightweight test double, so `status` is optional. */
export function isRateLimitedResponse(response: { status?: unknown } | null | undefined): boolean {
  return Number(response?.status) === 429
}

/**
 * Match the extension's own safe sentinel first. The fallback terms cover a
 * runtime message forwarded by a provider content script without retaining the
 * original provider response anywhere in storage or visible diagnostics.
 */
export function isProviderRateLimitError(error: unknown): boolean {
  if (error instanceof ProviderRateLimitError) return true
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  return (
    message === PROVIDER_RATE_LIMITED_ERROR ||
    /(?:\b429\b|rate\s*limit|too many requests|请求(?:过于)?频繁|请求过多|访问过于频繁)/i.test(
      message
    )
  )
}

/**
 * Statuses a provider (or the CDN in front of it) uses for temporary
 * throttling or overload, none of which say anything about the transcript.
 */
const TEMPORARY_UNAVAILABLE_STATUSES = new Set([429, 502, 503, 504, 529])

interface HeaderReader {
  get?: (name: string) => string | null
}

function headerOf(response: { headers?: unknown } | null | undefined, name: string): string {
  const headers = response?.headers as HeaderReader | undefined
  try {
    return (typeof headers?.get === 'function' ? headers.get(name) : null) ?? ''
  } catch {
    return ''
  }
}

/**
 * Wider than {@link isRateLimitedResponse}: also covers overload statuses, a
 * CDN challenge (`cf-mitigated`, or an HTML body where the API promised JSON on
 * a 403), and any 403/5xx that carries `Retry-After`. A JSON 401/403 is a real
 * authentication failure and is deliberately NOT matched.
 */
export function isProviderThrottleResponse(
  response: { status?: unknown; headers?: unknown } | null | undefined
): boolean {
  const status = Number(response?.status)
  if (TEMPORARY_UNAVAILABLE_STATUSES.has(status)) return true
  if (headerOf(response, 'cf-mitigated')) return true
  if ((status === 403 || status >= 500) && headerOf(response, 'retry-after')) return true
  if (status === 403 && /text\/html/i.test(headerOf(response, 'content-type'))) return true
  return false
}

/**
 * `response.json()` that reports an HTML body (an interstitial/challenge page
 * served with 200) as throttling instead of a generic parse failure. The body
 * is never inspected or retained.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function readJsonOrThrottle<T = Record<string, any>>(response: Response): Promise<T> {
  try {
    return await response.json()
  } catch (error) {
    if (/text\/html/i.test(headerOf(response, 'content-type'))) throw new ProviderRateLimitError()
    throw error
  }
}

/** Bulk run circuit breaker: consecutive failures that stop adding provider pressure. */
export const BULK_CONSECUTIVE_FAILURE_LIMIT = 5

/**
 * A provider throttle stops the run at once; any other failure stops it only
 * after {@link BULK_CONSECUTIVE_FAILURE_LIMIT} failures in a row.
 */
export function shouldStopBulkRun(category: string, consecutiveFailures: number): boolean {
  return category === 'rate_limited' || consecutiveFailures >= BULK_CONSECUTIVE_FAILURE_LIMIT
}
