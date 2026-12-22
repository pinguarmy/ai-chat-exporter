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
import type {
  ActivityStep,
  ChatMessage,
  ConversationArtifact,
  MessageReference
} from '../../core/types'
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

/**
 * The Deep Research plan of a reply that asks to confirm it (field 56:
 * `[title, [[n, stage, text?], …], …]`, seen in real replies), as Markdown.
 */
export function extractGeminiResearchPlan(candidate: unknown): string | undefined {
  const plan = field(pick(candidate, 12), 55)
  const stages = pick(plan, 1)
  if (!Array.isArray(stages)) return undefined
  const lines: string[] = []
  const title = normalizeReferenceTitle(pick(plan, 0), '')
  if (title) lines.push(`**${title.replace(/[*[\]]/g, ' ')}**`)
  stages.slice(0, 20).forEach((stage, i) => {
    const name = normalizeReferenceTitle(pick(stage, 1), '')
    if (!name) return
    lines.push(`${i + 1}. ${name}`)
    const text = pick(stage, 2)
    if (typeof text !== 'string') return
    // "(1) …" and "(a) …" are Gemini's own numbering of steps and sub-steps.
    for (const line of text.split('\n')) {
      const step = /^(\s*)\((\d{1,2}|[a-z])\)\s+(.+)$/.exec(line)
      if (!step) {
        if (line.trim()) lines.push(`      ${line.trim()}`)
      } else if (/\d/.test(step[2])) lines.push(`   ${step[2]}. ${step[3].trim()}`)
      else lines.push(`      - ${step[3].trim()}`)
    }
  })
  if (lines.length < 2) return undefined
  return title ? [lines[0], '', ...lines.slice(1)].join('\n') : lines.join('\n')
}

/**
 * Thinking steps with their headings: `[37][1][i]` holds the heading at `[5]`
 * and its text at `[6]`; a web search is named at `[1]` and lists its pages at
 * `[7][k]` = `[favicon, url, title]`. Falls back to the whole text at
 * `[37][0][0]`.
 */
export function extractGeminiActivity(candidate: unknown): ActivityStep[] | undefined {
  const block = pick(candidate, 37)
  const whole = pick(block, 0, 0)
  const steps: ActivityStep[] = []
  const list = pick(block, 1)
  for (const entry of Array.isArray(list) ? list : []) {
    const title = normalizeReferenceTitle(pick(entry, 5), '')
    const body = pick(entry, 6)
    const text = typeof body === 'string' ? body.trim() : ''
    const tool = pick(entry, 1)
    if (typeof tool === 'string' && tool.trim()) {
      const pages = pick(entry, 7)
      const list = new SourceList()
      for (const page of Array.isArray(pages) ? pages : []) list.add(pick(page, 1), pick(page, 2))
      steps.push({
        kind: 'search',
        title: tool.trim(),
        ...(list.references.length ? { results: list.references } : {})
      })
    } else if (title || text)
      steps.push({ kind: 'thinking', ...(title ? { title } : {}), ...(text ? { text } : {}) })
  }
  const text = typeof whole === 'string' ? whole.trim() : ''
  // Never lose thinking text because its step list looked different.
  if (text && !steps.some(step => step.text))
    return [...steps.filter(step => step.kind !== 'thinking'), { kind: 'thinking', text }]
  return steps.length ? steps : undefined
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

/** The pages of a reply's inline visualizations, under the id its text names. */
export function extractGeminiWidgets(
  candidate: unknown
): Array<{ id: string; artifact: ConversationArtifact & { title: string } }> {
  const list = pick(candidate, 41)
  if (!Array.isArray(list)) return []
  const titles = new Set<string>()
  return list.slice(0, MAX_DOCUMENTS).flatMap(entry => {
    const id = pick(entry, 0)
    const raw = pick(entry, 4) ?? pick(entry, 14, 0)
    if (typeof id !== 'string' || typeof raw !== 'string') return []
    const content = /^\s*(`{3,})[^\n`]*\n([\s\S]*?)\n\1\s*$/.exec(raw)?.[2] ?? raw
    if (!HTML_DOCUMENT.test(content)) return []
    const named = /<title>([^<]{1,200})<\/title>/i.exec(content)?.[1] ?? ''
    const base = normalizeReferenceTitle(named.replace(/[*[\]&]/g, ' '), '') || 'Interactive chart'
    let title = base
    for (let n = 2; titles.has(title); n++) title = `${base} ${n}`
    titles.add(title)
    return [
      {
        id,
        artifact: {
          type: 'html' as const,
          title,
          content,
          language: 'html',
          mimeType: 'text/html',
          inline: true
        }
      }
    ]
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
