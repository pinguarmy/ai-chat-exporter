/**
 * Thinking, search steps and citations of one Claude message.
 *
 * `thinking`, `tool_use` and `tool_result` follow captured payloads. The
 * members of web results (`{ type: 'knowledge', title, url, metadata }`) and of
 * citations (`{ start_index, end_index, title, url, sources }`) are NOT
 * captured yet: they are read defensively, and anything that does not match is
 * ignored. Tools other than web search, page fetch, Research and code contribute only
 * their display name: their arguments and results may hold connector data.
 */
import type { ActivityStep, ChatMessage, MessageReference } from '../core/types'
import { isJsonRecord, type JsonRecord } from '../core/provider-payload'
import {
  dedupeMessageReferences,
  isPrivateReferenceUrl,
  normalizeReferenceTitle,
  sanitizeReferenceUrl
} from '../core/message-references'

const SEARCH_TOOLS = new Set(['web_search', 'websearch', 'image_search'])
const FETCH_TOOLS = new Set(['web_fetch', 'webfetch', 'fetch'])
const RESEARCH_TOOLS = new Set(['launch_extended_search_task', 'research'])
const CODE_TOOLS = new Set(['repl', 'analysis', 'bash_tool', 'bash', 'code_execution'])
/** Their output is exported as an artifact, so a step would only repeat it. */
const ARTIFACT_TOOL =
  /^artifacts?$|^(?:write|edit)$|create_file$|show_widget$|chart_display(?:_v\d+)?$|str_replace$|present_files$|^mcp__claude-artifacts__/
/** Claude's own housekeeping; its page does not show these calls either. */
const HIDDEN_TOOL = /^(?:toolsearch|wrapup)$/
const PUBLIC_RESULT_TOOL =
  /^(?:web_search|websearch|image_search|web_fetch|webfetch|fetch|launch_extended_search_task|research)$/

const nonEmpty = (value: unknown): string =>
  typeof value === 'string' && value.trim() ? value.trim() : ''

/** A public source from any record that carries a web address. */
function sourceOf(value: unknown): MessageReference | null {
  if (!isJsonRecord(value)) return null
  const url = sanitizeReferenceUrl(value.url)
  if (!url) return null
  const metadata = isJsonRecord(value.metadata) ? value.metadata : {}
  const source = normalizeReferenceTitle(metadata.site_name ?? value.source, '')
  return {
    type: 'web',
    title: normalizeReferenceTitle(value.title, '') || new URL(url).hostname,
    url,
    private: isPrivateReferenceUrl(url),
    ...(source ? { source } : {})
  }
}

/** `WebSearch` returns one text: a title line and an address line per result. */
function listedPages(item: unknown): unknown[] {
  if (!isJsonRecord(item) || item.type !== 'text') return [item]
  return Array.from(
    nonEmpty(item.text).matchAll(/^(\S[^\n]*)\n(https?:\/\/\S+)$/gm),
    ([, title, url]) => ({ title, url })
  )
}

function resultSources(content: unknown): MessageReference[] {
  if (!Array.isArray(content)) return []
  return dedupeMessageReferences(
    content
      .flatMap(listedPages)
      .map(sourceOf)
      .filter((source): source is MessageReference => source !== null)
  )
}

function duration(block: JsonRecord): number | undefined {
  const start = Date.parse(nonEmpty(block.start_timestamp))
  const stop = Date.parse(nonEmpty(block.stop_timestamp))
  return stop > start ? stop - start : undefined
}

function thinkingStep(block: JsonRecord): ActivityStep | null {
  if (block.hidden === true || block.thinking_hidden === true) return null
  const summaries = Array.isArray(block.summaries)
    ? block.summaries.flatMap(item => (isJsonRecord(item) ? [nonEmpty(item.summary)] : []))
    : []
  const headings = summaries.filter(Boolean)
  const text = nonEmpty(block.thinking)
  // Claude shows its last summary as the heading of the finished thought.
  const title = headings.at(-1)
  if (!text && !title) return null
  const durationMs = duration(block)
  return {
    kind: 'thinking',
    ...(title ? { title } : {}),
    ...(text ? { text } : {}),
    ...(durationMs ? { durationMs } : {})
  }
}

function toolStep(block: JsonRecord): ActivityStep | null {
  const name = nonEmpty(block.name).toLowerCase()
  const input: JsonRecord = isJsonRecord(block.input) ? block.input : {}
  if (!name || ARTIFACT_TOOL.test(name) || HIDDEN_TOOL.test(name)) return null
  if (SEARCH_TOOLS.has(name)) {
    const query = nonEmpty(input.query)
    return { kind: 'search', ...(query ? { queries: [query] } : {}) }
  }
  if (FETCH_TOOLS.has(name)) {
    const page = sourceOf({ url: input.url })
    return page ? { kind: 'open', results: [page] } : null
  }
  if (RESEARCH_TOOLS.has(name)) {
    const task = nonEmpty(input.command) || nonEmpty(input.query)
    return { kind: 'tool', title: 'Research', ...(task ? { text: task } : {}) }
  }
  if (CODE_TOOLS.has(name)) {
    const code = nonEmpty(input.code) || nonEmpty(input.command)
    return {
      kind: 'tool',
      title: name === 'repl' ? 'JavaScript' : 'Code',
      ...(code ? { text: code } : {})
    }
  }
  const connector = /^mcp__(.+?)__(.+)$/.exec(name)
  const title = connector ? `${connector[1]}: ${connector[2]}` : name.replace(/^.*:/, '')
  return { kind: 'tool', title: title.replace(/[_-]+/g, ' ') }
}

function outputText(content: unknown): string {
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content
    .flatMap(item => (isJsonRecord(item) && item.type === 'text' ? [nonEmpty(item.text)] : []))
    .filter(Boolean)
    .join('\n')
}

/** The steps Claude shows for one message, in block order. */
export function extractClaudeActivity(blocks: unknown[]): ActivityStep[] | undefined {
  const steps: ActivityStep[] = []
  const byCall = new Map<string, { step: ActivityStep; name: string }>()
  for (const block of blocks) {
    if (!isJsonRecord(block)) continue
    if (block.type === 'thinking') {
      const step = thinkingStep(block)
      if (step) steps.push(step)
    } else if (block.type === 'tool_use' || block.type === 'server_tool_use') {
      const step = toolStep(block)
      if (!step) continue
      steps.push(step)
      if (typeof block.id === 'string')
        byCall.set(block.id, { step, name: nonEmpty(block.name).toLowerCase() })
    } else if (block.type === 'tool_result' || block.type === 'web_search_tool_result') {
      const call = typeof block.tool_use_id === 'string' ? byCall.get(block.tool_use_id) : undefined
      if (!call) continue
      if (PUBLIC_RESULT_TOOL.test(call.name)) {
        const results = resultSources(block.content)
        if (results.length) call.step.results = results
      } else if (CODE_TOOLS.has(call.name)) {
        const output = outputText(block.content)
        if (output) call.step.output = output
      }
    }
  }
  return steps.length ? steps : undefined
}

export interface CitedText {
  references?: MessageReference[]
  citationSpans?: ChatMessage['citationSpans']
}

/**
 * Sources of a cited text, and markers at the end of each cited passage.
 *
 * `locate` turns an offset in the provider's text into one in the exported
 * text, or null when the two differ there. If several offsets land inside a
 * word, they do not mean what we assume; the sources are then listed without
 * markers rather than placed wrongly.
 */
export function readClaudeCitations(
  citations: unknown,
  text: string,
  locate: (offset: number) => number | null = offset => offset
): CitedText {
  if (!Array.isArray(citations)) return {}
  const references: MessageReference[] = []
  const spans = new Map<number, Set<number>>()
  let placed = 0
  let misplaced = 0
  for (const citation of citations) {
    if (!isJsonRecord(citation)) continue
    const details = isJsonRecord(citation.details) ? citation.details : {}
    const nested = Array.isArray(citation.sources) ? citation.sources.map(sourceOf) : []
    const sources = [sourceOf({ ...citation, url: citation.url ?? details.url }), ...nested].filter(
      (source): source is MessageReference => source !== null
    )
    if (!sources.length) continue
    const indexes = sources.map(source => {
      const known = references.findIndex(item => item.url === source.url)
      return known >= 0 ? known : references.push(source) - 1
    })
    const end = typeof citation.end_index === 'number' ? locate(citation.end_index) : null
    if (end === null || !Number.isInteger(end) || end <= 0 || end > text.length) continue
    placed++
    if (/\w/.test(text[end - 1]) && /\w/.test(text[end] ?? '')) misplaced++
    const at = spans.get(end) ?? new Set<number>()
    indexes.forEach(index => at.add(index))
    spans.set(end, at)
  }
  if (!references.length) return {}
  const trusted = misplaced * 10 <= placed
  return {
    references,
    ...(spans.size && trusted
      ? {
          citationSpans: [...spans]
            .sort((a, b) => a[0] - b[0])
            .map(([end, indexes]) => ({ start: end, end, referenceIndexes: [...indexes] }))
        }
      : {})
  }
}

/** Merge the citations of a message's text blocks into its exported content. */
export function extractClaudeMessageCitations(
  blocks: unknown[],
  content: string,
  normalize: (text: string) => string
): CitedText {
  const references: MessageReference[] = []
  const citationSpans: NonNullable<ChatMessage['citationSpans']> = []
  let from = 0
  for (const block of blocks) {
    if (!isJsonRecord(block) || block.type !== 'text' || typeof block.text !== 'string') continue
    const raw = block.text
    const base = content.indexOf(normalize(raw), from)
    if (base >= 0) from = base + normalize(raw).length
    const cited = readClaudeCitations(block.citations, content, offset => {
      if (base < 0) return null
      const before = normalize(raw.slice(0, offset))
      return before && content.startsWith(before, base) ? base + before.length : null
    })
    const indexes = (cited.references || []).map(reference => {
      const known = references.findIndex(item => item.url === reference.url)
      return known >= 0 ? known : references.push(reference) - 1
    })
    for (const span of cited.citationSpans || [])
      citationSpans.push({ ...span, referenceIndexes: span.referenceIndexes.map(i => indexes[i]) })
  }
  return {
    ...(references.length ? { references } : {}),
    ...(citationSpans.length ? { citationSpans } : {})
  }
}
