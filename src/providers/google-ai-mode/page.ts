/**
 * Reading an open AI Mode conversation from the page.
 *
 * Google gives the page no transcript endpoint the exporter could check
 * against, so every result is an unverified copy of what the page has loaded.
 */
import type { ChatMessage, Conversation } from '../../core/types'
import { createVerificationEvidence, syncSourceCompleteness } from '../../core/verification'
import { titleFromMessageText } from '../page-metadata'
import { cleanSourceUrl, replyMarkdown, SourceList } from './markdown'

const TURN = '[data-scope-id="turn"]'
const REPLY = '[data-container-id="main-col"]'
const SOURCES = '[data-container-id="rhs-col"] [data-src-id] a[href]'
const QUESTION = '[jsname="y5v2y"]'
const THREAD_ID = /^[\w-]{8,64}$/

export const turnElements = (root: ParentNode = document) => Array.from(root.querySelectorAll(TURN))

export const validThreadId = (value: string | null | undefined) =>
  value && THREAD_ID.test(value) ? value : null

/** Every place where the page names the open thread; they can disagree while it switches. */
export function openThreadIds(root: ParentNode = document): string[] {
  const ids = [
    ...Array.from(root.querySelectorAll('[data-session-thread-id]'), element =>
      element.getAttribute('data-session-thread-id')
    ),
    ...Array.from(root.querySelectorAll('[data-thread-id][aria-current="true"]'), element =>
      element.getAttribute('data-thread-id')
    )
  ]
  return [...new Set(ids.map(validThreadId).filter((id): id is string => id !== null))]
}

/** The open thread's id, or null when the page names none or more than one. */
export function currentThreadId(root: ParentNode = document, url = location.href): string | null {
  const ids = openThreadIds(root)
  if (ids.length) return ids.length === 1 ? ids[0] : null
  try {
    return validThreadId(new URL(url).searchParams.get('mtid'))
  } catch {
    return null
  }
}

/**
 * Address that opens the conversation again, without session and tracking
 * parameters. An own thread has none to offer: Google ignores its id without the
 * account's state token, which does not belong in a file.
 */
export function conversationUrl(url: string): string {
  try {
    const parsed = new URL(url)
    if (!parsed.searchParams.has('smstk')) return ''
    const shared = new URL('/search?udm=50', parsed.origin)
    for (const key of ['smstk', 'smstidx']) {
      const value = parsed.searchParams.get(key)
      if (value) shared.searchParams.set(key, value)
    }
    return shared.href
  } catch {
    return ''
  }
}

const plainText = (value: string | null | undefined) => (value ?? '').replace(/\s+/g, ' ').trim()

const firstQuestion = (root: ParentNode) =>
  plainText(turnElements(root)[0]?.querySelector(QUESTION)?.textContent)

/** False only when the first turn on the page is provably not the opening question. */
export function startsWithQuestion(root: ParentNode, opening: string | undefined): boolean {
  // Google may shorten the question in the history.
  const expected = plainText(opening).replace(/(?:…|\.{3})$/, '')
  const shown = firstQuestion(root)
  return !expected || shown.startsWith(expected) || (!!shown && expected.startsWith(shown))
}

/** The question, with whatever the user attached or quoted above it. */
function questionMarkdown(turn: Element): string {
  const question = turn.querySelector(QUESTION)
  const reply = turn.querySelector(REPLY)
  if (!question || reply?.contains(question)) return ''
  const text = (question.textContent ?? '').trim()
  // Heading for screen readers, then quoted text or files, then the bubble.
  const quotes: string[] = []
  let sibling = turn.querySelector('h2')?.nextElementSibling
  for (; sibling && !sibling.contains(question); sibling = sibling.nextElementSibling) {
    const quote = (sibling.textContent ?? '').trim()
    if (quote) quotes.push(quote.replace(/^/gm, '> '))
  }
  // Without the bubble as an end point the siblings are not a quote.
  return [...(sibling ? quotes : []), text].filter(Boolean).join('\n\n')
}

function replyMessage(turn: Element): Omit<ChatMessage, 'id'> | null {
  const reply = turn.querySelector(REPLY)
  if (!reply) return null
  const panel = Array.from(turn.querySelectorAll(SOURCES))
  const titles = new Map<string, string>()
  for (const link of panel) {
    const url = cleanSourceUrl(link.getAttribute('href'))
    const title = link.getAttribute('aria-label')?.trim()
    if (url && title && !titles.has(url)) titles.set(url, title)
  }
  const sources = new SourceList(titles)
  const { content, citationSpans } = replyMarkdown(reply, sources)
  if (!content) return null
  for (const link of panel)
    sources.add(link.getAttribute('href'), link.getAttribute('aria-label') ?? link.textContent)
  return {
    role: 'assistant',
    content,
    ...(sources.references.length ? { references: sources.references } : {}),
    ...(citationSpans ? { citationSpans } : {})
  }
}

/** Title of a thread as the history panel shows it. */
export function threadTitle(id: string, root: ParentNode = document): string | null {
  const row = Array.from(root.querySelectorAll('[data-thread-id]')).find(
    element => element.getAttribute('data-thread-id') === id
  )
  return row?.textContent?.replace(/\s+/g, ' ').trim() || null
}

export function parseGoogleAiModePage(
  root: ParentNode = document,
  url = location.href,
  /** What the account's history says about this thread, when it is known. */
  known: { title?: string; firstQuestion?: string; createdAt?: number } = {}
): Conversation | null {
  const turns = turnElements(root)
  const threadId = currentThreadId(root, url)
  const key = threadId ?? 'google-ai-mode-page'
  const reasons = new Set(['rendered_page_only'])
  const messages: ChatMessage[] = []
  if (!startsWithQuestion(root, known.firstQuestion)) reasons.add('opening_question_not_found')
  turns.forEach((turn, index) => {
    const question = questionMarkdown(turn)
    if (question) messages.push({ id: `${key}-${index + 1}-user`, role: 'user', content: question })
    else reasons.add('question_not_found')
    const reply = replyMessage(turn)
    if (reply) messages.push({ id: `${key}-${index + 1}-assistant`, ...reply })
    else reasons.add('reply_not_found')
  })
  if (!messages.length) return null
  return syncSourceCompleteness({
    id: key,
    title:
      known.title ||
      (threadId && threadTitle(threadId, root)) ||
      titleFromMessageText(firstQuestion(root)) ||
      'Google AI Mode',
    url: conversationUrl(url),
    ...(known.createdAt ? { createdAt: known.createdAt } : {}),
    messages,
    platform: 'google-ai-mode',
    source: 'dom',
    verification: createVerificationEvidence({
      provider: 'google-ai-mode',
      source: 'dom',
      transcript: { verified: false, method: 'dom-unverified', reasons: [...reasons] }
    })
  })
}
