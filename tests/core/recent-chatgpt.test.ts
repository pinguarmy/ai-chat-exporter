import { expect, it } from 'vitest'
import {
  recentChatGptWindowStart,
  retryAfterDeadline,
  selectRecentChatGptCandidates
} from '../../src/core/recent-chatgpt'
import {
  getDefaultScheduledExportSettings,
  mergeScheduledExportSettings
} from '../../src/core/scheduled-export'
import type { ConversationListItem } from '../../src/core/types'

it.each([
  ['2026-03-08T03:30:00Z', '2026-03-06T05:00:00Z'],
  ['2026-03-08T12:00:00Z', '2026-03-07T05:00:00Z'],
  ['2026-03-09T04:00:00Z', '2026-03-08T05:00:00Z'],
  ['2026-11-02T05:00:00Z', '2026-11-01T04:00:00Z'],
  ['2026-11-03T05:00:00Z', '2026-11-02T05:00:00Z']
])('uses yesterday at Toronto midnight for a run at %s', (run, cutoff) => {
  expect(recentChatGptWindowStart(Date.parse(run))).toBe(Date.parse(cutoff))
})

it('reports incomplete coverage at the cutoff tie and complete coverage when an ordered page passes it', () => {
  const now = Date.parse('2026-03-08T12:00:00Z')
  const cutoff = recentChatGptWindowStart(now)
  const item = (suffix: string, updatedAt: number): ConversationListItem => ({
    id: `00000000-0000-4000-8000-00000000000${suffix}`,
    platform: 'chatgpt',
    title: 'Synthetic chat',
    url: 'https://chatgpt.com/',
    updatedAt
  })
  const atCutoff = item('1', cutoff)
  const tooOld = item('2', cutoff - 1)
  const result = (items: ConversationListItem[]) =>
    selectRecentChatGptCandidates(items, true, now, () => undefined)
  expect(result([atCutoff])).toMatchObject({ eligible: [atCutoff], partialCoverage: true })
  expect(result([atCutoff, tooOld])).toMatchObject({
    eligible: [atCutoff],
    partialCoverage: false
  })
  expect(result([tooOld, atCutoff]).partialCoverage).toBe(true)
})

it('accepts Retry-After seconds and HTTP dates and ignores expired or invalid values', () => {
  const now = Date.parse('Sun, 08 Mar 2026 12:00:00 GMT')
  const deadline = Date.parse('Sun, 08 Mar 2026 12:05:01 GMT')
  expect(retryAfterDeadline('301', now)).toBe(deadline)
  expect(retryAfterDeadline('Sun, 08 Mar 2026 12:05:01 GMT', now)).toBe(deadline)
  expect(retryAfterDeadline('Sun, 08 Mar 2026 11:00:00 GMT', now)).toBeUndefined()
  expect(retryAfterDeadline('Invalid', now)).toBeUndefined()
})

it.each([
  [undefined, 1, true, 1],
  [undefined, 2, true, 2],
  [undefined, 20, true, 3],
  [undefined, 1, false, 3],
  [42.9, 1, true, 42],
  [-9, 20, true, 1],
  [101, 20, true, 100],
  [Number.NaN, 20, true, 3],
  [Number.POSITIVE_INFINITY, 20, true, 3]
])(
  'normalizes recent cap %s with legacy limit %i and prior opt-in %s',
  (recentMaxPerRun, maxPerRun, recentChangedOnly, expected) => {
    const settings = getDefaultScheduledExportSettings()
    Object.assign(settings.platforms.chatgpt, { recentChangedOnly, recentMaxPerRun, maxPerRun })
    settings.platforms.claude.recentMaxPerRun = 80

    const resolved = mergeScheduledExportSettings(settings)
    expect(resolved.platforms.chatgpt).toMatchObject({ recentMaxPerRun: expected, maxPerRun })
    expect(resolved.platforms.claude.recentMaxPerRun).toBeUndefined()
  }
)
