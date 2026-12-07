/**
 * A deliberately small, provider-neutral rate-limit signal.
 *
 * Provider parsers run against private web APIs whose response envelopes vary.
 * The scheduled queue only needs to know that it should stop adding pressure;
 * it must not persist raw provider messages, URLs, titles, or credentials.
 */

export const PROVIDER_RATE_LIMITED_ERROR = 'AI_CHAT_EXPORTER_RATE_LIMITED'

export class ProviderRateLimitError extends Error {
  constructor() {
    super(PROVIDER_RATE_LIMITED_ERROR)
    this.name = 'ProviderRateLimitError'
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
