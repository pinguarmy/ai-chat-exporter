/**
 * Sources of a Gemini reply and documents opened beside it.
 *
 * Grounding groups at candidate `[2][1][i]` come from our own capture: the
 * cited passage at `[0][0]` and its pages at `[2][k]` = `[url, title, favicon,
 * snippet]`. Canvas documents and research reports (`[30][i]` = `[id, …, title,
 * …, body]`) and their citation groups (field 43: `[[" [cite: 1, 2]"], entries]`)
 * follow an open-source reverse-engineered client and are not captured by us,
 * so every value is validated and anything unexpected yields nothing.
 */
import type { ChatMessage, ConversationArtifact, MessageReference } from '../../core/types'
import {
  isPrivateReferenceUrl,
  normalizeReferenceTitle,
  sanitizeReferenceUrl
} from '../../core/message-references'
import { looksLikeMarkdown } from '../../core/markdown-detect'

function pick(value: unknown, ...path: number[]): unknown {
  let current = value
  for (const index of path) {
    if (!Array.isArray(current)) return undefined
    current = current[index]
  }
  return current
}

/** A field by number: at its position, else in the trailing sparse object. */
function field(container: unknown, index: number): unknown {
  if (!Array.isArray(container)) return undefined
  const last = container.at(-1)
  const isBundle = (value: unknown): value is Record<string, unknown> =>
    Boolean(value) && typeof value === 'object' && !Array.isArray(value)
  const direct = container[index]
  if (direct !== undefined && direct !== null && !isBundle(direct)) return direct
  return isBundle(last) ? last[String(index + 1)] : undefined
}

export interface CitedContent {
  content: string
  references?: MessageReference[]
  citationSpans?: ChatMessage['citationSpans']
}

class SourceList {
  readonly references: MessageReference[] = []

  add(rawUrl: unknown, title: unknown): number | null {
    const url = sanitizeReferenceUrl(rawUrl)
    if (!url) return null
    const known = this.references.findIndex(reference => reference.url === url)
    if (known >= 0) return known
    return (
      this.references.push({
        type: 'web',
        title: normalizeReferenceTitle(title, '') || new URL(url).hostname,
        url,
        private: isPrivateReferenceUrl(url)
      }) - 1
    )
  }
}

const CITE_MARKER = /[ \t]*\[cite:\s*([\d,\s]+)\]|\[cite_start\]/g

/** Sources by the number used in `[cite: N]` markers. */
function numberedSources(groups: unknown, list: SourceList): Map<number, number> {
  const byNumber = new Map<number, number>()
  if (!Array.isArray(groups)) return byNumber
  for (const group of groups) {
    const marker = pick(group, 0, 0)
    const entries = pick(group, 1)
    if (typeof marker !== 'string' || !Array.isArray(entries)) continue
    const numbers = marker.match(/\d+/g) ?? []
    numbers.forEach((number, i) => {
      if (byNumber.has(Number(number))) return
      const index = list.add(pick(entries[i], 3, 0, 1), pick(entries[i], 3, 0, 2))
      if (index !== null) byNumber.set(Number(number), index)
    })
  }
  return byNumber
}

/** Turn `[cite: N]` markers and grounding groups into numbered citations. */
function cite(text: string, citationGroups: unknown, grounding: unknown): CitedContent {
  const list = new SourceList()
  const byNumber = numberedSources(citationGroups, list)
  const spans: NonNullable<ChatMessage['citationSpans']> = []
  let content = ''
  let last = 0
  for (const match of text.matchAll(CITE_MARKER)) {
    content += text.slice(last, match.index)
    last = match.index + match[0].length
    const indexes = (match[1]?.match(/\d+/g) ?? [])
      .map(number => byNumber.get(Number(number)))
      .filter((index): index is number => index !== undefined)
    if (indexes.length)
      spans.push({ start: content.length, end: content.length, referenceIndexes: indexes })
  }
  content += text.slice(last)

  let from = 0
  for (const group of Array.isArray(grounding) ? grounding : []) {
    const pages = pick(group, 2)
    if (!Array.isArray(pages)) continue
    const indexes = pages
      .map(page => list.add(pick(page, 0), pick(page, 1)))
      .filter((index): index is number => index !== null)
    const passage = pick(group, 0, 0)
    if (!indexes.length || typeof passage !== 'string' || passage.trim().length < 4) continue
    // Only a passage found word for word gets a marker.
    const at = content.indexOf(passage.trim(), from)
    if (at < 0) continue
    from = at + passage.trim().length
    spans.push({ start: from, end: from, referenceIndexes: indexes })
  }
  return {
    content,
    ...(list.references.length ? { references: list.references } : {}),
    ...(spans.length ? { citationSpans: spans } : {})
  }
}

/** The reply's text with its sources. */
export function citeGeminiReply(candidate: unknown, text: string): CitedContent {
  return cite(text, field(pick(candidate, 12), 43), pick(candidate, 2, 1))
}

const MAX_DOCUMENTS = 20
const HTML_DOCUMENT = /^\s*(?:<!--[\s\S]*?-->\s*)*<(?:!doctype\s+html|html)\b/i

function documentShape(
  body: string,
  title: string
): Pick<ConversationArtifact, 'type' | 'language' | 'mimeType'> {
  if (HTML_DOCUMENT.test(body)) return { type: 'html', language: 'html', mimeType: 'text/html' }
  const extension = /\.([a-z0-9]{1,5})$/i.exec(title)?.[1]?.toLowerCase()
  if (extension && !['md', 'markdown', 'txt'].includes(extension))
    return { type: 'code', language: extension }
  if (looksLikeMarkdown(body) || extension)
    return { type: 'document', language: 'markdown', mimeType: 'text/markdown' }
  return { type: 'document', mimeType: 'text/plain' }
}

/** Canvas documents and research reports of one reply, in chip order. */
export function extractGeminiDocuments(candidate: unknown): Array<ConversationArtifact | null> {
  const list = pick(candidate, 30)
  if (!Array.isArray(list)) return []
  return list.slice(0, MAX_DOCUMENTS).map(entry => {
    const mirrored = pick(entry, 17, 0)
    const primary = pick(entry, 4)
    const raw = typeof primary === 'string' && primary.trim() ? primary : mirrored
    if (typeof raw !== 'string' || !raw.trim()) return null
    const title = normalizeReferenceTitle(pick(entry, 2), '') || 'Canvas'
    // Code canvases may arrive as one fenced block.
    const fenced = /^\s*(`{3,})([^\n`]*)\n([\s\S]*?)\n\1\s*$/.exec(raw)
    const body = fenced ? fenced[3] : raw
    const shape = documentShape(body, title)
    if (fenced && shape.type === 'document' && fenced[2].trim())
      return { type: 'code', title, content: body, language: fenced[2].trim().split(/[\s:]/)[0] }
    if (shape.type !== 'document') return { title, content: body, ...shape }
    const cited = cite(body, field(pick(entry, 17, 1), 43) ?? field(pick(entry, 5), 43), undefined)
    return { title, ...cited, ...shape }
  })
}

const MODEL_NAME =
  /^(?:Gemini\s+)?\d(?:\.\d)?\s+(?:Flash|Pro|Ultra|Nano|Deep Think|Thinking)\b[\w .-]{0,40}$/i

/** The model label of a turn, only when it reads like one. */
export function geminiModelName(value: unknown): string | undefined {
  if (typeof value !== 'string' || !MODEL_NAME.test(value.trim())) return undefined
  const name = value.trim()
  return /^gemini/i.test(name) ? name : `Gemini ${name}`
}
