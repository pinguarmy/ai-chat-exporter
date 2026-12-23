/**
 * The account's AI Mode history, from the request Google's own page sends to
 * fill its history panel. Each entry carries the state token that opens the
 * thread; its id alone does not. Tokens stay in this module's callers' memory:
 * they are never part of a list item, an exported file or a log.
 *
 * The page asks once and pages no further, so whether older threads exist is
 * unknown and the list is never reported as complete.
 */
import type { ConversationListItem } from '../../core/types'
import { isRateLimitedResponse, rateLimitErrorFromResponse } from '../../core/provider-rate-limit'
import { validThreadId } from './page'

const LIST_PATH = '/httpservice/web/AimThreadsService/ListThreads'
const LIST_TIMEOUT_MS = 15_000
const STATE_TOKEN = /^[\w.~=+/-]{8,4096}$/

export interface HistoryThread {
  id: string
  title: string
  stateToken: string
  /** Opening question, to notice when a page has not loaded the oldest turns. */
  firstQuestion?: string
  createdAt?: number
  updatedAt?: number
}

const text = (value: unknown) =>
  typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() || undefined : undefined

/** `[seconds, nanoseconds]` as epoch milliseconds. */
function timestamp(value: unknown): number | undefined {
  const seconds = Array.isArray(value) ? Number(value[0]) : Number.NaN
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined
}

function readEntry(entry: unknown): HistoryThread | null {
  if (!Array.isArray(entry) || !Array.isArray(entry[0])) return null
  const [stateToken, rawId] = entry[0] as unknown[]
  const id = typeof rawId === 'string' ? validThreadId(rawId) : null
  if (!id || typeof stateToken !== 'string' || !STATE_TOKEN.test(stateToken)) return null
  const firstQuestion = text(entry[20])
  const createdAt = timestamp(entry[5])
  const updatedAt = timestamp(entry[6])
  return {
    id,
    stateToken,
    title: text(entry[1]) ?? text(entry[21]) ?? firstQuestion ?? 'Untitled Conversation',
    ...(firstQuestion ? { firstQuestion } : {}),
    ...(createdAt ? { createdAt } : {}),
    ...(updatedAt ? { updatedAt } : {})
  }
}

/** Throws unless the body has the known shape; entries it cannot place are skipped. */
export function parseHistory(body: string): HistoryThread[] {
  let payload: unknown
  try {
    payload = JSON.parse(body.replace(/^\)\]\}'\s*/, ''))
  } catch {
    throw new Error('AI Mode history is not JSON')
  }
  const entries = Array.isArray(payload) ? (payload[0] ?? []) : null
  if (!Array.isArray(entries)) throw new Error('AI Mode history has an unknown shape')
  const threads = new Map<string, HistoryThread>()
  for (const entry of entries) {
    const thread = readEntry(entry)
    if (thread && !threads.has(thread.id)) threads.set(thread.id, thread)
  }
  if (entries.length && !threads.size) throw new Error('AI Mode history has an unknown shape')
  return [...threads.values()]
}

/** With several Google accounts signed in, the page's address names the one in use. */
function forAccount(url: URL, pageUrl: string): URL {
  const account = new URL(pageUrl).searchParams.get('authuser')
  if (account && /^\d{1,2}$/.test(account)) url.searchParams.set('authuser', account)
  return url
}

export async function fetchHistory(pageUrl = location.href): Promise<HistoryThread[]> {
  const url = forAccount(new URL(LIST_PATH, pageUrl), pageUrl)
  url.searchParams.set('udm', '50')
  url.searchParams.set('reqpld', '[null,null,0]')
  url.searchParams.set('msc', 'gwsclient')
  const response = await fetch(url.href, {
    credentials: 'include',
    signal: AbortSignal.timeout(LIST_TIMEOUT_MS)
  })
  if (isRateLimitedResponse(response)) throw rateLimitErrorFromResponse(response)
  if (!response.ok) throw new Error(`AI Mode history request failed (${response.status})`)
  return parseHistory(await response.text())
}

/** Address that opens the thread. Holds the state token: for the hidden frame only. */
export function threadPageUrl(thread: HistoryThread, pageUrl = location.href): string {
  const url = forAccount(new URL('/search?udm=50', pageUrl), pageUrl)
  url.searchParams.set('mstk', thread.stateToken)
  url.searchParams.set('mtid', thread.id)
  url.searchParams.set('csuir', '1')
  return url.href
}

export const historyListItem = (
  { id, title, createdAt, updatedAt }: HistoryThread,
  pageUrl = location.href
): ConversationListItem => ({
  id,
  title,
  url: new URL('/search?udm=50', pageUrl).href,
  platform: 'google-ai-mode',
  ...(createdAt ? { createdAt } : {}),
  ...(updatedAt ? { updatedAt } : {})
})
