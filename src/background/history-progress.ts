import {
  RECENT_CHATGPT_PAGE_SIZE,
  RECENT_INVENTORY_LIMIT,
  isRecentChatGptId,
  recentChatGptVersionKey,
  updateRecentInventory,
  selectRecentChatGptCandidates,
  type RecentChatGptPage,
  type RecentChatGptRunStatus,
  type CatchUpRequest
} from '../core/recent-chatgpt'
import { createScheduledRunId } from '../core/scheduled-run-state'

export const HISTORY_PROGRESS_KEY = 'chatgpt-history-progress-v1'
const historyErrors = {
  checkpoint: 'The saved history checkpoint is invalid. Check local storage before resuming.',
  preview: 'This page plan has expired. Preview the history page again.',
  empty: 'ChatGPT returned an empty page before the end of the list. Retry the preview.',
  settings: 'Cannot read export settings. Check the saved settings and retry.'
}

/** Allow only local diagnostic text to reach the persisted run status. */
export class HistoryCheckError extends Error {
  constructor(readonly reason: keyof typeof historyErrors) {
    super(historyErrors[reason])
  }
}

type Candidate = { id: string; updatedAt: number }

interface PagePlan {
  id: string
  checkedAt: number
  items: Candidate[]
  size: number
  hasMore: boolean
  missingActivity: number
  partialCoverage: boolean
}

interface HistoryProgress {
  offset: number
  plan?: PagePlan
  pending: Record<string, number>
  lastRecentAt?: number
  windowGap?: boolean
}

/** Read the checkpoint and reject an apply request without a matching preview. */
export async function loadProgress(request?: CatchUpRequest) {
  const stored =
    await chrome.storage.local.get<Record<string, HistoryProgress>>(HISTORY_PROGRESS_KEY)
  const { [HISTORY_PROGRESS_KEY]: state = { offset: 0, pending: {} } } = stored
  if (
    !state ||
    !Number.isSafeInteger(state.offset) ||
    state.offset < 0 ||
    !state.pending ||
    typeof state.pending !== 'object' ||
    Array.isArray(state.pending) ||
    Object.keys(state.pending).length > RECENT_INVENTORY_LIMIT ||
    !Object.entries(state.pending).every(
      ([id, stamp]) => isRecentChatGptId(id) && Number.isFinite(stamp) && stamp > 0
    )
  )
    throw new HistoryCheckError('checkpoint')
  if (request?.action === 'apply') {
    const plan = state.plan
    if (!plan || plan.id !== request.previewId) throw new HistoryCheckError('preview')
    if (
      !Array.isArray(plan.items) ||
      !Number.isFinite(plan.checkedAt) ||
      typeof plan.hasMore !== 'boolean' ||
      !Number.isSafeInteger(plan.size) ||
      plan.size < plan.items.length ||
      plan.size > RECENT_CHATGPT_PAGE_SIZE ||
      (plan.hasMore && !plan.size) ||
      !Number.isSafeInteger(state.offset + plan.size) ||
      !plan.items.every(
        item => isRecentChatGptId(item?.id) && Number.isFinite(item.updatedAt) && item.updatedAt > 0
      )
    )
      throw new HistoryCheckError('checkpoint')
  }
  return state
}

/** Plan one page and persist only IDs, timestamps, offsets and coverage data. */
export async function planPage(
  state: HistoryProgress,
  page: RecentChatGptPage,
  now: number,
  request?: CatchUpRequest
) {
  const applying = request?.action === 'apply'
  const prior = applying ? state.plan : undefined
  const items = page.items.slice(0, RECENT_CHATGPT_PAGE_SIZE)
  const hasMore = page.hasMore !== false || page.items.length > items.length
  if (request?.action === 'preview' && hasMore && !items.length)
    throw new HistoryCheckError('empty')
  const ids = new Set([
    ...Object.keys(state.pending),
    ...items.map(item => item.id).filter(isRecentChatGptId)
  ])
  const completed = await chrome.storage.local.get([...ids].map(recentChatGptVersionKey))
  const version = (id: string) => completed[recentChatGptVersionKey(id)]
  const { eligible, ...counts } = selectRecentChatGptCandidates(
    items,
    hasMore,
    prior?.checkedAt ?? now,
    version,
    !!request
  )
  const missingActivity =
    prior?.missingActivity ?? items.filter(item => !Number.isFinite(item.updatedAt)).length
  if (request?.action === 'preview') {
    state.plan = {
      id: createScheduledRunId(),
      checkedAt: now,
      items: eligible,
      size: items.length,
      hasMore,
      partialCoverage: counts.partialCoverage,
      missingActivity
    }
  }
  const inventory = updateRecentInventory(state.pending, state.lastRecentAt, now, eligible, version)
  state.pending = inventory.pending
  // A full first page can hide older activity even with zero known pending IDs.
  // Manual pagination alone does not imply a missed recent window.
  state.windowGap ||= inventory.windowGap || (!request && counts.partialCoverage)
  if (!request) state.lastRecentAt = now
  const discovered = prior?.size ?? items.length
  const status: RecentChatGptRunStatus = {
    ...counts,
    partialCoverage: prior?.partialCoverage ?? counts.partialCoverage,
    checkedAt: now,
    pending: eligible.length,
    discovered,
    hasMore,
    missingActivity,
    skipped: discovered - eligible.length,
    downloaded: 0,
    failed: 0,
    ...(request ? { offset: state.offset, previewId: state.plan?.id, mode: request.action } : {})
  }
  const save = async () => {
    const remaining = Object.values(state.pending)
    status.oldestPendingAt = remaining.length ? Math.min(...remaining) : undefined
    status.windowGap = !!state.windowGap
    status.outstanding = remaining.length
    await chrome.storage.local.set({ [HISTORY_PROGRESS_KEY]: state })
  }
  await save()
  const complete = async (id: string, stamp: number) => {
    if (state.pending[id] <= stamp) delete state.pending[id]
    status.downloaded = (status.downloaded ?? 0) + 1
    await save()
  }
  const finish = async () => {
    if (!prior) return
    // Re-read durable receipts after browser completion, including a resumed download.
    const done = await chrome.storage.local.get(
      prior.items.map(item => recentChatGptVersionKey(item.id))
    )
    const pending = prior.items.filter(item => {
      const stamp = done[recentChatGptVersionKey(item.id)]
      return typeof stamp !== 'number' || !Number.isFinite(stamp) || stamp < item.updatedAt
    })
    if (!pending.length) {
      state.offset = prior.hasMore ? state.offset + prior.size : 0
      delete state.plan
      status.offset = state.offset
      delete status.previewId
      status.endOfList = !prior.hasMore
    }
    await save()
  }
  return { eligible, status, complete, finish, save }
}
