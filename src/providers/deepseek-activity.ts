/**
 * Thinking, search steps and citation markers of one DeepSeek message.
 *
 * Fragment shapes (`THINK`, `TOOL_SEARCH`, `TOOL_OPEN`, `RESPONSE`) are from
 * captured payloads. The text markers `[citation:N]` and `[reference:N]` are
 * not in our captures; they are only touched in replies that used a tool.
 */
import type { ActivityStep, ChatMessage, MessageReference } from '../core/types'
import { isJsonRecord, type JsonRecord } from '../core/provider-payload'
import {
  dedupeMessageReferences,
  isPrivateReferenceUrl,
  normalizeReferenceTitle,
  sanitizeReferenceUrl
} from '../core/message-references'

const nonEmpty = (value: unknown): string =>
  typeof value === 'string' && value.trim() ? value.trim() : ''

function fragmentsOf(item: JsonRecord): JsonRecord[] {
  return Array.isArray(item.fragments) ? item.fragments.filter(isJsonRecord) : []
}

const typeOf = (fragment: JsonRecord) => nonEmpty(fragment.type).toUpperCase()

function reference(value: unknown): MessageReference | null {
  if (!isJsonRecord(value)) return null
  const url = sanitizeReferenceUrl(value.url)
  if (!url) return null
  const source = normalizeReferenceTitle(value.site_name, '')
  return {
    type: 'web',
    title: normalizeReferenceTitle(value.title, '') || new URL(url).hostname,
    url,
    private: isPrivateReferenceUrl(url),
    ...(source ? { source } : {})
  }
}

export function extractDeepSeekActivity(item: JsonRecord): ActivityStep[] | undefined {
  const steps: ActivityStep[] = []
  for (const fragment of fragmentsOf(item)) {
    const type = typeOf(fragment)
    if (type === 'THINK') {
      const text = nonEmpty(fragment.content)
      const seconds = fragment.elapsed_secs
      if (text)
        steps.push({
          kind: 'thinking',
          text,
          ...(typeof seconds === 'number' && seconds > 0 ? { durationMs: seconds * 1000 } : {})
        })
    } else if (type === 'TOOL_SEARCH') {
      const queries = (Array.isArray(fragment.queries) ? fragment.queries : [])
        .map(query => nonEmpty(isJsonRecord(query) ? query.query : query))
        .filter(Boolean)
      const results = dedupeMessageReferences(
        (Array.isArray(fragment.results) ? fragment.results : [])
          .map(reference)
          .filter((result): result is MessageReference => result !== null)
      )
      if (queries.length || results.length)
        steps.push({
          kind: 'search',
          ...(queries.length ? { queries } : {}),
          ...(results.length ? { results } : {})
        })
    } else if (type === 'TOOL_OPEN') {
      const page = reference(fragment.result)
      if (page) steps.push({ kind: 'open', results: [page] })
    }
  }
  return steps.length ? steps : undefined
}

const MARKER = /[ \t]*\[(citation|reference):(\d+)\]/g

/** Replace DeepSeek's citation markers by numbered citations. */
export function citeDeepSeekReply(
  item: JsonRecord,
  content: string,
  references: MessageReference[]
): Pick<ChatMessage, 'content' | 'references' | 'citationSpans'> {
  const unchanged = { content, ...(references.length ? { references } : {}) }
  const fragments = fragmentsOf(item)
  if (!fragments.some(fragment => typeOf(fragment).startsWith('TOOL_'))) return unchanged
  if (!content.match(MARKER)) return unchanged

  const byCitation = new Map<number, MessageReference>()
  const byFragment = new Map<unknown, MessageReference>()
  for (const fragment of fragments) {
    const page = reference(fragment.result)
    if (page && fragment.id !== undefined) byFragment.set(fragment.id, page)
    for (const result of Array.isArray(fragment.results) ? fragment.results : []) {
      const source = reference(result)
      if (source && isJsonRecord(result) && typeof result.cite_index === 'number')
        byCitation.set(result.cite_index, source)
    }
  }
  const cited = fragments
    .filter(fragment => typeOf(fragment) === 'RESPONSE' && Array.isArray(fragment.references))
    .flatMap(fragment => fragment.references as unknown[])
  const resolve = (kind: string, number: number): MessageReference | undefined => {
    if (kind === 'citation') return byCitation.get(number)
    const target = cited[number]
    return isJsonRecord(target) ? byFragment.get(target.id) : undefined
  }

  const listed = [...references]
  const spans: NonNullable<ChatMessage['citationSpans']> = []
  let text = ''
  let last = 0
  for (const match of content.matchAll(MARKER)) {
    text += content.slice(last, match.index)
    last = match.index + match[0].length
    const source = resolve(match[1], Number(match[2]))
    if (!source) continue
    const known = listed.findIndex(item => item.url === source.url)
    const index = known >= 0 ? known : listed.push(source) - 1
    spans.push({ start: text.length, end: text.length, referenceIndexes: [index] })
  }
  text += content.slice(last)
  return {
    content: text,
    ...(listed.length ? { references: listed } : {}),
    ...(spans.length ? { citationSpans: spans } : {})
  }
}
