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

const validThreadId = (value: string | null | undefined) =>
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

/** Address of the conversation without the page's session and tracking parameters. */
export function conversationUrl(url: string, threadId: string | null): string {
  try {
    const parsed = new URL(url)
    const clean = new URL('/search?udm=50', parsed.origin)
    // A shared page is opened by its own token, an own thread by its id.
    const shared = ['smstk', 'smstidx'].filter(key => parsed.searchParams.has(key))
    if (shared.length)
      for (const key of shared) clean.searchParams.set(key, parsed.searchParams.get(key)!)
    else if (threadId) clean.searchParams.set('mtid', threadId)
    return clean.href
  } catch {
    return url
  }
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
  url = location.href
): Conversation | null {
  const turns = turnElements(root)
  const threadId = currentThreadId(root, url)
  const key = threadId ?? 'google-ai-mode-page'
  const reasons = new Set(['rendered_page_only'])
  const messages: ChatMessage[] = []
  let firstQuestion = ''
  turns.forEach((turn, index) => {
    const question = questionMarkdown(turn)
    if (question) messages.push({ id: `${key}-${index + 1}-user`, role: 'user', content: question })
    else reasons.add('question_not_found')
    if (index === 0) firstQuestion = turn.querySelector(QUESTION)?.textContent?.trim() ?? ''
    const reply = replyMessage(turn)
    if (reply) messages.push({ id: `${key}-${index + 1}-assistant`, ...reply })
    else reasons.add('reply_not_found')
  })
  if (!messages.length) return null
  return syncSourceCompleteness({
    id: key,
    title:
      (threadId && threadTitle(threadId, root)) ||
      titleFromMessageText(firstQuestion.replace(/\s+/g, ' ')) ||
      'Google AI Mode',
    url: conversationUrl(url, threadId),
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
