import type { ConversationListItem, PlatformScheduleConfig } from './types'

export const RECENT_CHATGPT_SCHEDULE_KEY = 'scheduledExport-chatgptRecentSchedule'
export const RECENT_CHATGPT_STAGING_FOLDER = 'AI Chat Exports/ChatGPT Recent'
export const RECENT_CHATGPT_MAX_PER_RUN = 100
export const DEFAULT_RECENT_CHATGPT_MAX_PER_RUN = 3
export const RECENT_CHATGPT_CONSECUTIVE_FAILURE_LIMIT = 3
export const RECENT_CHATGPT_PAGE_SIZE = 100

export function clampRecentChatGptMaxPerRun(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.min(RECENT_CHATGPT_MAX_PER_RUN, Math.max(1, Math.floor(value)))
}

/** Carry forward a smaller limit from the first version of recent mode. */
export function recentChatGptMaxPerRun(
  config: Pick<PlatformScheduleConfig, 'recentChangedOnly' | 'recentMaxPerRun' | 'maxPerRun'>
): number {
  const fallback = config.recentChangedOnly
    ? Math.min(DEFAULT_RECENT_CHATGPT_MAX_PER_RUN, config.maxPerRun)
    : DEFAULT_RECENT_CHATGPT_MAX_PER_RUN
  return clampRecentChatGptMaxPerRun(config.recentMaxPerRun) ?? fallback
}

export interface RecentChatGptScheduleState {
  lastAttemptAt: number
  retryAfterUntil?: number
  deferred?: Record<string, { version: number; attemptedAt: number }>
}

export interface RecentChatGptRunStatus {
  checkedAt: number
  partialCoverage?: boolean
  retryAfterUntil?: number
  stoppedAfterConsecutiveFailures?: boolean
  pending: number
  unknownVersions: number
  upToDate: number
}

export const recentChatGptVersionKey = (id: string) => `scheduledExport-chatgptRecentVersion-${id}`

const torontoDate = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Toronto',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit'
})
const torontoOffset = new Intl.DateTimeFormat('en', {
  timeZone: 'America/Toronto',
  timeZoneName: 'longOffset'
})

/** Resolve calendar midnight, including on days when Toronto changes offset. */
export function recentChatGptWindowStart(runStartedAt: number): number {
  const parts = torontoDate.formatToParts(runStartedAt)
  const datePart = (type: 'year' | 'month' | 'day') =>
    Number(parts.find(part => part.type === type)?.value)
  const yesterdayUtc = new Date(
    Date.UTC(datePart('year'), datePart('month') - 1, datePart('day') - 1)
  )
  // Toronto's offset at UTC midnight still applies at local midnight. Its clock changes later.
  const offset = torontoOffset
    .formatToParts(yesterdayUtc)
    .find(part => part.type === 'timeZoneName')
  return Date.parse(`${yesterdayUtc.toISOString().slice(0, 10)}T00:00:00${offset!.value.slice(3)}`)
}

export function isRecentChatGptId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
}

type DatedItem = ConversationListItem & { updatedAt: number }

function hasActivityTime(item: ConversationListItem): item is DatedItem {
  return Number.isFinite(item.updatedAt)
}

export function selectRecentChatGptCandidates(
  items: ConversationListItem[],
  hasMore: boolean,
  runStartedAt: number,
  completedVersion: (id: string) => unknown
) {
  const cutoff = recentChatGptWindowStart(runStartedAt)
  const dated = items.filter(item => isRecentChatGptId(item.id)).filter(hasActivityTime)
  const ordered = dated.every(
    (item, index) => index === 0 || dated[index - 1].updatedAt >= item.updatedAt
  )
  const partialCoverage =
    dated.length < items.length ||
    !ordered ||
    (hasMore && (!dated.length || dated[dated.length - 1].updatedAt >= cutoff))
  const byId = new Map<string, DatedItem>()
  for (const item of dated) {
    if (item.updatedAt < cutoff || item.updatedAt > runStartedAt) {
      continue
    }
    if ((byId.get(item.id)?.updatedAt ?? 0) < item.updatedAt) byId.set(item.id, item)
  }

  let unknownVersions = 0
  let upToDate = 0
  const eligible: DatedItem[] = []
  for (const item of byId.values()) {
    const completed = completedVersion(item.id)
    if (typeof completed === 'number' && Number.isFinite(completed)) {
      if (item.updatedAt <= completed) {
        upToDate += 1
        continue
      }
    } else {
      unknownVersions += 1
    }
    eligible.push(item)
  }
  eligible.sort((a, b) => b.updatedAt - a.updatedAt)
  return { eligible, partialCoverage, unknownVersions, upToDate }
}

export interface RecentChatGptPage {
  items: ConversationListItem[]
  hasMore: boolean
}

export type RecentChatGptRestriction = {
  reason: 'rate_limited' | 'authentication_required'
  retryAfterUntil?: number
}

export class RecentChatGptRestrictionError extends Error {
  constructor(readonly restriction: RecentChatGptRestriction) {
    super('ChatGPT restricted the recent export request')
  }
}

/** Retry-After can be a delay in seconds or an HTTP date. */
export function retryAfterDeadline(header: string | null | undefined, now: number) {
  if (!header?.trim()) return undefined
  const value = header.trim()
  const deadline = /^\d+$/.test(value) ? now + Number(value) * 1000 : Date.parse(value)
  return Number.isFinite(deadline) && deadline > now && deadline <= 8.64e15 ? deadline : undefined
}
