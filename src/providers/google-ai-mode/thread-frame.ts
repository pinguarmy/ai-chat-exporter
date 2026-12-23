/**
 * Reading a thread without touching the user's view: Google's own page loads it
 * in an invisible same-origin frame, and the frame is read like the page itself.
 */
import { ProviderRateLimitError } from '../../core/provider-rate-limit'
import { threadPageUrl, type HistoryThread } from './history'
import { openThreadIds } from './page'
import { ThreadOpenError, waitForThread } from './threads'

const FRAME_TIMEOUT_MS = 30_000
/** Longer than an export waits by itself, so the run pauses for the user. */
export const CHALLENGE_PAUSE_MS = 30 * 60_000

let current: HTMLIFrameElement | null = null

/** A newer read took over: this one must not go on to open its chat by clicking. */
export class ThreadReadReplacedError extends Error {
  override readonly name = 'ThreadReadReplacedError'
}

function createFrame(url: string): HTMLIFrameElement {
  const frame = document.createElement('iframe')
  // Scripts load the thread; without the other permissions the frame cannot
  // navigate the user's tab, open windows or submit anything.
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin')
  frame.setAttribute('aria-hidden', 'true')
  frame.setAttribute('inert', '')
  frame.tabIndex = -1
  // Full size and inside the viewport: the page loads older turns only when
  // they would be visible.
  frame.style.cssText =
    'position:fixed;inset:0;width:100vw;height:100vh;border:0;opacity:0;pointer-events:none;z-index:-1'
  frame.src = url
  return frame
}

/** The frame's document and address, or null while Google's page is not in it. */
function framePage(frame: HTMLIFrameElement): { root: Document; url: string } | null {
  try {
    const root = frame.contentDocument
    const url = frame.contentWindow?.location.href
    return root && url?.startsWith(location.origin) ? { root, url } : null
  } catch {
    // Another origin: the browser refused the page or Google redirected it.
    return null
  }
}

/** Load `thread` in the frame, pass its settled page to `read`, then discard it. */
export async function readThreadInFrame<T>(
  thread: HistoryThread,
  read: (root: Document, url: string) => T,
  timeoutMs = FRAME_TIMEOUT_MS
): Promise<T> {
  // One at a time: a stopped export leaves its last frame behind until here.
  current?.remove()
  const frame = createFrame(threadPageUrl(thread))
  current = frame
  let loaded = false
  frame.addEventListener('load', () => (loaded = true))
  document.documentElement.append(frame)
  try {
    const root = await waitForThread(
      () => {
        if (current !== frame) throw new ThreadReadReplacedError('Provider read was replaced')
        if (!frame.isConnected) throw new ThreadOpenError('The page discarded the chat.')
        const page = framePage(frame)
        if (!page) {
          if (loaded) throw new ThreadOpenError('The page could not load the chat in a frame.')
          return null
        }
        if (new URL(page.url).pathname.startsWith('/sorry/'))
          throw new ProviderRateLimitError(CHALLENGE_PAUSE_MS)
        // The address only repeats the request; the page itself must name the thread.
        const ids = openThreadIds(page.root)
        return ids.length === 1 && ids[0] === thread.id ? page.root : null
      },
      timeoutMs,
      thread.firstQuestion
    )
    return read(root as Document, framePage(frame)?.url ?? location.href)
  } finally {
    frame.remove()
    if (current === frame) current = null
  }
}
