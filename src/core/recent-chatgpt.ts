import type { PlatformScheduleConfig } from './types'

export const RECENT_CHATGPT_SCHEDULE_KEY = 'scheduledExport-chatgptRecentSchedule'
export const RECENT_CHATGPT_STAGING_FOLDER = 'AI Chat Exports/ChatGPT Recent'
export const RECENT_INVENTORY_LIMIT = 1000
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

export type CatchUpRequest = { action: 'preview' } | { action: 'apply'; previewId: string }

export interface RecentChatGptRunStatus {
  mode?: 'preview' | 'apply'
  offset?: number
  previewId?: string
  hasMore?: boolean
  endOfList?: boolean
  windowGap?: boolean
  oldestPendingAt?: number
  outstanding?: number
  discovered?: number
  skipped?: number
  missingActivity?: number
  downloaded?: number
  failed?: number
  checkedAt: number
  partialCoverage?: boolean
  retryAfterUntil?: number
  stoppedAfterConsecutiveFailures?: boolean
  pending: number
  unknownVersions: number
  upToDate: number
}

export const recentChatGptVersionKey = (id: string) => `scheduledExport-chatgptRecentVersion-${id}`

/** Use the same local calendar as the scheduled-export clock. */
export function recentChatGptWindowStart(runStartedAt: number): number {
  const date = new Date(runStartedAt)
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - 1).getTime()
}

export function isRecentChatGptId(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
}

export interface RecentChatGptListItem {
  id?: string
  updatedAt?: number
}

type DatedItem = Required<RecentChatGptListItem>

function hasActivityTime(item: RecentChatGptListItem): item is DatedItem {
  return isRecentChatGptId(item.id) && Number.isFinite(item.updatedAt)
}

export function selectRecentChatGptCandidates(
  items: RecentChatGptListItem[],
  hasMore: boolean,
  runStartedAt: number,
  completedVersion: (id: string) => unknown,
  allHistory = false
) {
  const cutoff = allHistory ? 0 : recentChatGptWindowStart(runStartedAt)
  const dated = items.filter(hasActivityTime)
  const ordered = dated.every(
    (item, index) => index === 0 || dated[index - 1].updatedAt >= item.updatedAt
  )
  const partialCoverage =
    dated.length < items.length ||
    !ordered ||
    (hasMore && (!dated.length || dated[dated.length - 1].updatedAt >= cutoff))
  const byId = new Map<string, DatedItem>()
  for (const item of dated) {
    // A manual page must keep versions that arrived while the tab loaded.
    // Apply defers them until their provider time is within the next run.
    if (item.updatedAt < cutoff || (!allHistory && item.updatedAt > runStartedAt)) {
      continue
    }
    if ((byId.get(item.id)?.updatedAt ?? 0) < item.updatedAt)
      byId.set(item.id, { id: item.id, updatedAt: item.updatedAt })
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

/** Reconcile known downloads and keep the oldest outstanding activity across checks. */
export function updateRecentInventory(
  previous: Record<string, number>,
  lastRecentAt: number | undefined,
  now: number,
  eligible: DatedItem[],
  version: (id: string) => unknown
) {
  const pending = { ...previous }
  let windowGap = false
  for (const [id, stamp] of Object.entries(pending)) {
    const done = version(id)
    if (typeof done === 'number' && Number.isFinite(done) && done >= stamp) delete pending[id]
  }
  // Check the last recent window even if the next check is a manual preview.
  // Older entries discovered only by paging were never in that window.
  if (lastRecentAt !== undefined) {
    const cutoff = recentChatGptWindowStart(now)
    const previousCutoff = recentChatGptWindowStart(lastRecentAt)
    windowGap ||=
      lastRecentAt < cutoff ||
      Object.values(pending).some(stamp => stamp >= previousCutoff && stamp < cutoff)
  }
  for (const item of eligible) pending[item.id] = Math.max(pending[item.id] ?? 0, item.updatedAt)
  // A bounded local inventory keeps old unresolved work. A dropped entry is a gap.
  const pendingIds = Object.keys(pending)
  if (pendingIds.length > RECENT_INVENTORY_LIMIT) {
    windowGap = true
    pendingIds.sort((a, b) => pending[a] - pending[b])
    for (const id of pendingIds.slice(RECENT_INVENTORY_LIMIT)) delete pending[id]
  }
  return { pending, windowGap }
}

export interface RecentChatGptPage {
  items: RecentChatGptListItem[]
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
