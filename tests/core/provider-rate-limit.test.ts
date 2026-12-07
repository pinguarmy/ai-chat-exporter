import { describe, expect, it } from 'vitest'
import {
  BULK_CONSECUTIVE_FAILURE_LIMIT,
  isProviderRateLimitError,
  isProviderThrottleResponse,
  shouldStopBulkRun,
  isRateLimitedResponse,
  PROVIDER_RATE_LIMITED_ERROR,
  ProviderRateLimitError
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
})
