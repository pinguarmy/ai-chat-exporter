/**
 * The history panel, and opening a thread from it.
 *
 * Threads are buttons without an address, and Google documents no request for
 * them, so a bulk export opens each one in the user's tab, as a click would,
 * and reads the page once it provably shows that thread.
 */
import type { ConversationListItem } from '../../core/types'
import { conversationUrl, currentThreadId, openThreadIds, threadTitle, turnElements } from './page'

const LIST = '[data-xid="threads-list-root"]'
const POLL_MS = 250
/** The conversation must not change for this long before it is read. */
const SETTLED_MS = 1500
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
      url: conversationUrl(location.href, id),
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
function pageState(): string {
  const turns = turnElements()
  // The page marks the newest turn; without it older or newer turns are pending.
  if (!turns.length || !turns.at(-1)?.hasAttribute('data-last-turn')) return ''
  return turns.map(turn => turn.textContent?.length ?? 0).join()
}

/** Resolve once the page shows exactly thread `id` and has stopped changing. */
export async function openThread(id: string, timeoutMs = OPEN_TIMEOUT_MS): Promise<void> {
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
  const deadline = Date.now() + timeoutMs
  let state = ''
  let since = Date.now()
  while (Date.now() < deadline) {
    await wait(POLL_MS)
    // The id can change before the old conversation has left the page.
    const ready = showsThread() && !previousTurns.some(turn => turn.isConnected)
    const next = ready ? pageState() : ''
    if (next !== state) {
      state = next
      since = Date.now()
    } else if (state && Date.now() - since >= SETTLED_MS) return
  }
  throw new ThreadOpenError('Provider read timed out')
}
