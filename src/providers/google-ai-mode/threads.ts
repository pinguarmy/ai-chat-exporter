/**
 * The history panel, and opening a thread from it as a click would. This is the
 * fallback for when the history request (history.ts) or the hidden frame
 * (thread-frame.ts) does not work.
 */
import type { ConversationListItem } from '../../core/types'
import {
  currentThreadId,
  openThreadIds,
  startsWithQuestion,
  threadTitle,
  turnElements
} from './page'

const LIST = '[data-xid="threads-list-root"]'
const POLL_MS = 250
/** The conversation must not change for this long before it is read. */
const SETTLED_MS = 1500
/** Extra patience while the oldest turns are not on the page yet. */
const OLDER_TURNS_MS = 6_000
const OPEN_TIMEOUT_MS = 25_000
const MAX_SCROLLS = 40

export class ThreadOpenError extends Error {
  override readonly name = 'ThreadOpenError'
}

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

const threadButtons = () =>
  Array.from(document.querySelectorAll<HTMLElement>(`${LIST} [data-thread-id]`))

export function listThreads(): ConversationListItem[] {
  const items = new Map<string, ConversationListItem>()
  for (const button of threadButtons()) {
    const id = button.getAttribute('data-thread-id')
    if (!id || items.has(id)) continue
    items.set(id, {
      id,
      title: threadTitle(id) ?? 'Untitled Conversation',
      url: new URL('/search?udm=50', location.href).href,
      platform: 'google-ai-mode'
    })
  }
  return [...items.values()]
}

/** Scroll the panel until it stops adding older threads. */
export async function loadAllThreads(): Promise<ConversationListItem[]> {
  let quiet = 0
  for (let i = 0; i < MAX_SCROLLS && quiet < 3; i++) {
    const before = threadButtons().length
    if (!before) break
    threadButtons().at(-1)?.scrollIntoView?.({ block: 'end' })
    await wait(POLL_MS * 2)
    quiet = threadButtons().length > before ? 0 : quiet + 1
  }
  return listThreads()
}

/** Changes whenever a turn is added or its text grows. */
function pageState(root: ParentNode): string {
  const turns = turnElements(root)
  // The page marks the newest turn; without it older or newer turns are pending.
  if (!turns.length || !turns.at(-1)?.hasAttribute('data-last-turn')) return ''
  return turns.map(turn => turn.textContent?.length ?? 0).join()
}

/**
 * Wait until `find` returns the page showing the thread and that page has
 * stopped changing. Long threads load their oldest turns on scrolling up; while
 * the first one is not the thread's opening question, more time is allowed.
 */
export async function waitForThread(
  find: () => ParentNode | null,
  timeoutMs: number,
  openingQuestion?: string
): Promise<ParentNode> {
  const deadline = Date.now() + timeoutMs
  let state = ''
  let since = Date.now()
  while (Date.now() < deadline) {
    await wait(POLL_MS)
    const root = find()
    const next = root ? pageState(root) : ''
    if (next !== state) {
      state = next
      since = Date.now()
    } else if (root && state) {
      const settled = startsWithQuestion(root, openingQuestion) ? SETTLED_MS : OLDER_TURNS_MS
      if (Date.now() - since >= settled) return root
    }
    if (root && state) turnElements(root)[0].scrollIntoView?.({ block: 'start' })
  }
  throw new ThreadOpenError('Provider read timed out')
}

/** Click thread `id` in the panel; resolve once the page shows exactly that thread. */
export async function openThread(
  id: string,
  openingQuestion?: string,
  timeoutMs = OPEN_TIMEOUT_MS
): Promise<void> {
  const showsThread = () => {
    const ids = openThreadIds()
    return ids.length ? ids.length === 1 && ids[0] === id : currentThreadId() === id
  }
  let previousTurns: Element[] = []
  if (!showsThread()) {
    const button = threadButtons().find(element => element.getAttribute('data-thread-id') === id)
    if (!button) throw new ThreadOpenError('Open the AI Mode history panel, then refresh the list.')
    previousTurns = turnElements()
    button.click()
  }
  await waitForThread(
    // The id can change before the old conversation has left the page.
    () => (showsThread() && !previousTurns.some(turn => turn.isConnected) ? document : null),
    timeoutMs,
    openingQuestion
  )
}
