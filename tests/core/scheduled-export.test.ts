import { describe, expect, it } from 'vitest'
import {
  ALL_PLATFORMS,
  delay,
  getDefaultScheduledExportSettings,
  isAuthenticationRequiredError,
  isExportCancelledError,
  isLikelyProviderLoginUrl,
  mergeScheduledExportSettings,
  nextScheduledRunAt
} from '../../src/core/scheduled-export'

describe('scheduled export settings', () => {
  it('defaults to off, daily, ChatGPT only, archive-once and no overwrite', () => {
    const defaults = getDefaultScheduledExportSettings()
    expect(defaults).toMatchObject({ enabled: false, intervalMinutes: 1440, requestDelayMs: 3000 })
    for (const platform of ALL_PLATFORMS) {
      expect(defaults.platforms[platform]).toEqual({
        enabled: platform === 'chatgpt',
        skipAlreadyExported: true,
        overwriteExistingFiles: false,
        maxPerRun: 20
      })
    }
  })

  it('repairs malformed values instead of storing NaN or unbounded limits', () => {
    const merged = mergeScheduledExportSettings({
      enabled: 'yes',
      intervalMinutes: 'soon',
      requestDelayMs: 99_999,
      platforms: {
        claude: { enabled: true, maxPerRun: 5000, overwriteExistingFiles: 'true' },
        grok: null
      }
    })
    expect(merged.enabled).toBe(false)
    expect(merged.intervalMinutes).toBe(1440)
    expect(merged.requestDelayMs).toBe(10_000)
    expect(merged.platforms.claude).toEqual({
      enabled: true,
      skipAlreadyExported: true,
      overwriteExistingFiles: false,
      maxPerRun: 100
    })
    expect(merged.platforms.grok.enabled).toBe(false)
    expect(mergeScheduledExportSettings({ intervalMinutes: 1 }).intervalMinutes).toBe(15)
  })

  it('carries an interval over from per-platform settings saved before 1.8', () => {
    const legacy = (platforms: Record<string, unknown>) =>
      mergeScheduledExportSettings({ platforms }).intervalMinutes
    expect(legacy({ chatgpt: { enabled: true, frequency: 'every6h' } })).toBe(360)
    expect(legacy({ claude: { enabled: true, frequency: 'custom', intervalMinutes: 90 } })).toBe(90)
    expect(legacy({ chatgpt: { enabled: false, frequency: 'hourly' } })).toBe(1440)
    expect(
      mergeScheduledExportSettings({
        intervalMinutes: 60,
        platforms: { chatgpt: { enabled: true, frequency: 'weekly' } }
      }).intervalMinutes
    ).toBe(60)
  })

  it('computes the next run from the last run and the interval', () => {
    const now = 1_800_000_000_000
    expect(nextScheduledRunAt(0, 60, now)).toBe(now)
    expect(nextScheduledRunAt(now - 10 * 60_000, 60, now)).toBe(now + 50 * 60_000)
    expect(nextScheduledRunAt(now - 2 * 60 * 60_000, 60, now)).toBe(now)
  })
})

describe('provider authentication signals', () => {
  it('recognizes explicit session errors without matching ordinary provider failures', () => {
    expect(isAuthenticationRequiredError(new Error('HTTP 401 Unauthorized'))).toBe(true)
    expect(isAuthenticationRequiredError('Session expired')).toBe(true)
    expect(isAuthenticationRequiredError(new Error('Failed to fetch conversations'))).toBe(false)
  })

  it('recognizes provider login redirects without treating normal app URLs as login pages', () => {
    expect(isLikelyProviderLoginUrl('claude', 'https://claude.ai/login')).toBe(true)
    expect(isLikelyProviderLoginUrl('gemini', 'https://accounts.google.com/ServiceLogin')).toBe(
      true
    )
    expect(isLikelyProviderLoginUrl('chatgpt', 'https://chatgpt.com/auth/login')).toBe(true)
    expect(isLikelyProviderLoginUrl('chatgpt', 'https://chatgpt.com/c/abc')).toBe(false)
    expect(isLikelyProviderLoginUrl('chatgpt', 'not a url')).toBe(false)
  })
})

describe('delay', () => {
  it('rejects with the cancellation error when aborted', async () => {
    const controller = new AbortController()
    const waiting = delay(60_000, controller.signal)
    controller.abort()
    await expect(waiting).rejects.toSatisfy(isExportCancelledError)
    await expect(delay(10, controller.signal)).rejects.toSatisfy(isExportCancelledError)
  })
})
