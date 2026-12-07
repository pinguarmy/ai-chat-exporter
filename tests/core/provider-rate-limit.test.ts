import { describe, expect, it } from 'vitest'
import {
  BULK_CONSECUTIVE_FAILURE_LIMIT,
  isProviderRateLimitError,
  isProviderThrottleResponse,
  shouldStopBulkRun,
  isRateLimitedResponse,
  PROVIDER_RATE_LIMITED_ERROR,
  ProviderRateLimitError,
  MAX_RETRY_AFTER_MS,
  rateLimitErrorFromResponse,
  rateLimitedResponse,
  readRateLimit,
  retryAfterMsFromResponse
} from '../../src/core/provider-rate-limit'

describe('provider rate-limit signal', () => {
  it('recognizes a 429 response without needing provider response text', () => {
    expect(isRateLimitedResponse({ status: 429 })).toBe(true)
    expect(isRateLimitedResponse({ status: 403 })).toBe(false)
    expect(isRateLimitedResponse({ ok: false } as { status?: unknown })).toBe(false)
  })

  it('keeps the persisted diagnostic to a safe, provider-neutral sentinel', () => {
    expect(new ProviderRateLimitError().message).toBe(PROVIDER_RATE_LIMITED_ERROR)
    expect(isProviderRateLimitError(new ProviderRateLimitError())).toBe(true)
    expect(isProviderRateLimitError(PROVIDER_RATE_LIMITED_ERROR)).toBe(true)
    expect(isProviderRateLimitError('429 Too Many Requests')).toBe(true)
    expect(isProviderRateLimitError('network disconnected')).toBe(false)
  })

  it('treats overload, challenge and Retry-After responses as throttling but not JSON auth errors', () => {
    const h = (values: Record<string, string>) => ({
      get: (n: string) => values[n.toLowerCase()] ?? null
    })
    expect(isProviderThrottleResponse({ status: 429 })).toBe(true)
    expect(isProviderThrottleResponse({ status: 503 })).toBe(true)
    expect(isProviderThrottleResponse({ status: 529 })).toBe(true)
    expect(
      isProviderThrottleResponse({ status: 403, headers: h({ 'cf-mitigated': 'challenge' }) })
    ).toBe(true)
    expect(isProviderThrottleResponse({ status: 500, headers: h({ 'retry-after': '30' }) })).toBe(
      true
    )
    expect(
      isProviderThrottleResponse({ status: 403, headers: h({ 'content-type': 'text/html' }) })
    ).toBe(true)
    expect(
      isProviderThrottleResponse({
        status: 403,
        headers: h({ 'content-type': 'application/json' })
      })
    ).toBe(false)
    expect(isProviderThrottleResponse({ status: 401 })).toBe(false)
    expect(isProviderThrottleResponse({ status: 404 })).toBe(false)
    expect(isProviderThrottleResponse({ status: 200 })).toBe(false)
  })

  it('stops a bulk run at once on throttling and after repeated other failures', () => {
    expect(shouldStopBulkRun('rate_limited', 1)).toBe(true)
    expect(shouldStopBulkRun('verification_failed', 1)).toBe(false)
    expect(shouldStopBulkRun('verification_failed', BULK_CONSECUTIVE_FAILURE_LIMIT - 1)).toBe(false)
    expect(shouldStopBulkRun('verification_failed', BULK_CONSECUTIVE_FAILURE_LIMIT)).toBe(true)
  })

  it('reads Retry-After as seconds or an HTTP date, bounded and never negative', () => {
    const r = (value: string | null) => ({ headers: { get: () => value } })
    const now = Date.parse('2026-12-07T12:00:00Z')
    expect(retryAfterMsFromResponse(r('120'), now)).toBe(120_000)
    expect(retryAfterMsFromResponse(r('1.5'), now)).toBe(1500)
    expect(retryAfterMsFromResponse(r('Mon, 07 Dec 2026 12:05:00 GMT'), now)).toBe(300_000)
    expect(retryAfterMsFromResponse(r('Mon, 07 Dec 2026 11:00:00 GMT'), now)).toBeUndefined()
    expect(retryAfterMsFromResponse(r('soon'), now)).toBeUndefined()
    expect(retryAfterMsFromResponse(r(null), now)).toBeUndefined()
    expect(retryAfterMsFromResponse({}, now)).toBeUndefined()
    expect(retryAfterMsFromResponse(r('999999999'), now)).toBe(MAX_RETRY_AFTER_MS)
  })

  it('carries only a number on the error, keeping the safe sentinel message', () => {
    const error = rateLimitErrorFromResponse({ headers: { get: () => '30' } }, 0)
    expect(error).toBeInstanceOf(ProviderRateLimitError)
    expect(error.message).toBe(PROVIDER_RATE_LIMITED_ERROR)
    expect(error.retryAfterMs).toBe(30_000)
    expect(new ProviderRateLimitError(-5).retryAfterMs).toBeUndefined()
    expect(new ProviderRateLimitError(Number.NaN).retryAfterMs).toBeUndefined()
  })

  it('reads the rate-limit signal from errors, strings and runtime responses', () => {
    expect(readRateLimit(new ProviderRateLimitError(10_000))).toEqual({
      rateLimited: true,
      retryAfterMs: 10_000
    })
    expect(readRateLimit(new ProviderRateLimitError())).toEqual({ rateLimited: true })
    expect(readRateLimit(PROVIDER_RATE_LIMITED_ERROR)).toEqual({ rateLimited: true })
    expect(readRateLimit(new Error('Conversation verification failed'))).toEqual({
      rateLimited: false
    })
    expect(readRateLimit(undefined)).toEqual({ rateLimited: false })
    expect(
      readRateLimit({
        error: PROVIDER_RATE_LIMITED_ERROR,
        meta: { rateLimited: true, retryAfterMs: 5000 }
      })
    ).toEqual({ rateLimited: true, retryAfterMs: 5000 })
    expect(readRateLimit({ error: PROVIDER_RATE_LIMITED_ERROR })).toEqual({ rateLimited: true })
    expect(readRateLimit({ error: 'Not found', meta: { complete: false } })).toEqual({
      rateLimited: false
    })
    expect(rateLimitedResponse(new ProviderRateLimitError(2000))).toEqual({
      error: PROVIDER_RATE_LIMITED_ERROR,
      meta: { rateLimited: true, retryAfterMs: 2000 }
    })
    expect(rateLimitedResponse()).toEqual({
      error: PROVIDER_RATE_LIMITED_ERROR,
      meta: { rateLimited: true }
    })
  })
})
