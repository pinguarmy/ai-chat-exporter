/**
 * Thinking and search steps ChatGPT shows above an answer.
 *
 * Read from the conversation payload's own display messages: `thoughts`
 * (summaries with their text), web tool calls, their `search_result_groups`,
 * and code runs. Messages marked hidden are skipped, and any other tool
 * (connectors, file search …) contributes only its name, because its arguments
 * and results may hold private account data.
 */
import type { ActivityStep, MessageReference } from '../core/types'
import { isJsonRecord, readPath, type ChatGptPayloadMessage } from '../core/provider-payload'
import {
  dedupeMessageReferences,
  isPrivateReferenceUrl,
  normalizeReferenceTitle,
  sanitizeReferenceUrl
} from '../core/message-references'

const WEB_TOOL = /^(?:web|browser)(?:\.|$)/
const CODE_TOOL = /^(?:python|python_user_visible|container\.exec)$/
/** Internal plumbing that is not a step the user would recognize. */
const SILENT_TOOL = /^(?:bio|memory|model_editable_context|user_settings|genui|api_tool)(?:\.|$)/

const nonEmpty = (value: unknown): string =>
  typeof value === 'string' && value.trim() ? value.trim() : ''

function strings(value: unknown, ...keys: string[]): string[] {
  if (!Array.isArray(value)) return []
  return value.flatMap(item => {
    if (typeof item === 'string') return nonEmpty(item) ? [nonEmpty(item)] : []
    if (!isJsonRecord(item)) return []
    const found = keys.map(key => nonEmpty(item[key])).find(Boolean)
    return found ? [found] : []
  })
}

function bodyText(message: ChatGptPayloadMessage): string {
  if (typeof message.content?.text === 'string') return message.content.text
  const parts = Array.isArray(message.content?.parts) ? message.content.parts : []
  return parts.map(part => (typeof part === 'string' ? part : (part?.text ?? ''))).join('\n')
}

/** Queries and opened pages of one web tool call. */
function readWebCall(source: string): { queries: string[]; opened: string[] } {
  try {
    const call: unknown = JSON.parse(source)
    if (isJsonRecord(call))
      return {
        queries: [...strings(call.search_query, 'q'), ...strings(call.image_query, 'q')],
        opened: strings(call.open, 'ref_id')
      }
  } catch {
    /* older calls are not JSON */
  }
  const legacy = [...source.matchAll(/\bsearch\(\s*(["'])(.+?)\1/g)].map(match => match[2])
  return { queries: legacy, opened: [] }
}

function searchResults(metadata: unknown): MessageReference[] {
  if (!isJsonRecord(metadata) || !Array.isArray(metadata.search_result_groups)) return []
  const results: MessageReference[] = []
  for (const group of metadata.search_result_groups) {
    if (!isJsonRecord(group) || !Array.isArray(group.entries)) continue
    for (const entry of group.entries) {
      if (!isJsonRecord(entry)) continue
      const url = sanitizeReferenceUrl(entry.url)
      if (!url) continue
      const source = normalizeReferenceTitle(entry.attribution, '')
      results.push({
        type: 'web',
        title: normalizeReferenceTitle(entry.title, '') || new URL(url).hostname,
        url,
        private: isPrivateReferenceUrl(url),
        ...(source ? { source } : {})
      })
    }
  }
  return dedupeMessageReferences(results)
}

/** ChatGPT wraps labels in bidirectional isolates, which show up as boxes in some viewers. */
const label = (value: unknown): string =>
  nonEmpty(value)
    .replace(/[\u200E\u200F\u2066-\u2069]/g, '')
    .trim()

/**
 * The steps behind one grouped line such as "Searched the web". Current replies
 * keep no tool messages; the queries and pages are only listed in
 * `metadata.dil_v2_reasoning.appData.items[]`.
 */
function groupedSteps(metadata: unknown): ActivityStep[] {
  const items = readPath(metadata, 'dil_v2_reasoning', 'appData', 'items')
  const steps: ActivityStep[] = []
  for (const item of Array.isArray(items) ? items.filter(isJsonRecord) : []) {
    const title = label(item.label)
    if (item.type !== 'web_search') {
      // Connector and file steps may name private data: keep the tool's kind only.
      const kind = nonEmpty(item.type).replace(/[._]+/g, ' ')
      if (kind) steps.push({ kind: 'tool', title: kind })
      continue
    }
    const queries = strings(item.queries, 'q', 'query', 'label').map(label).filter(Boolean)
    const pages: MessageReference[] = []
    for (const resource of Array.isArray(item.resources)
      ? item.resources.filter(isJsonRecord)
      : []) {
      const url = sanitizeReferenceUrl(resource.url)
      if (url)
        pages.push({
          type: 'web',
          title: normalizeReferenceTitle(label(resource.title), '') || new URL(url).hostname,
          url,
          private: isPrivateReferenceUrl(url)
        })
    }
    const results = dedupeMessageReferences(pages)
    if (!queries.length && !results.length) continue
    const opened = !queries.length && /^opened\b/i.test(title)
    steps.push({
      kind: opened ? 'open' : 'search',
      ...(queries.length ? { queries } : title && !opened ? { title } : {}),
      ...(results.length ? { results } : {})
    })
  }
  return steps
}

/** Collects the steps between two visible messages, in transcript order. */
export class ChatGptActivityCollector {
  private steps: ActivityStep[] = []
  private pendingTool: ActivityStep | null = null

  constructor(private readonly catalog: ReadonlyMap<string, MessageReference>) {}

  add(message: ChatGptPayloadMessage): void {
    if (message.metadata?.is_visually_hidden_from_conversation) return
    const role = message.author?.role || message.role
    const recipient = message.recipient && message.recipient !== 'all' ? message.recipient : ''
    const contentType = message.content?.content_type
    if (role === 'assistant' && contentType === 'thoughts') this.addThoughts(message)
    else if (role === 'assistant' && contentType === 'reasoning_recap') this.addRecap(message)
    else if (role === 'assistant' && recipient) this.addCall(message, recipient)
    else if (role === 'tool') this.addResult(message)
  }

  /** The steps so far; the next visible answer owns them. */
  take(): ActivityStep[] | undefined {
    const steps = this.steps
    this.steps = []
    this.pendingTool = null
    return steps.length ? steps : undefined
  }

  private addThoughts(message: ChatGptPayloadMessage): void {
    const thoughts = (message.content as { thoughts?: unknown }).thoughts
    const grouped = groupedSteps(message.metadata)
    if (!Array.isArray(thoughts)) {
      this.steps.push(...grouped)
      return
    }
    for (const thought of thoughts) {
      if (!isJsonRecord(thought)) continue
      const title = nonEmpty(thought.summary)
      const text = nonEmpty(thought.content) || strings(thought.chunks).join('')
      // "Searched the web" only names the steps that follow.
      if (!text && grouped.length) continue
      if (title || text)
        this.steps.push({
          kind: 'thinking',
          ...(title ? { title } : {}),
          ...(text ? { text } : {})
        })
    }
    this.steps.push(...grouped)
  }

  /** "Thought for 24s": keeps the duration, on the turn's first thinking step. */
  private addRecap(message: ChatGptPayloadMessage): void {
    const seconds = (message.metadata as Record<string, unknown> | undefined)?.finished_duration_sec
    if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0) return
    const first = this.steps.find(step => step.kind === 'thinking')
    if (first) first.durationMs = (first.durationMs ?? 0) + seconds * 1000
    else if (seconds >= 5) {
      // "Worked for a couple of seconds", with no thought to read, says nothing.
      const title = nonEmpty(message.content?.content)
      if (title) this.steps.unshift({ kind: 'thinking', title, durationMs: seconds * 1000 })
    }
  }

  private addCall(message: ChatGptPayloadMessage, recipient: string): void {
    this.pendingTool = null
    if (SILENT_TOOL.test(recipient)) return
    if (WEB_TOOL.test(recipient)) {
      const { queries, opened } = readWebCall(bodyText(message))
      if (queries.length || !opened.length) {
        this.pendingTool = { kind: 'search', ...(queries.length ? { queries } : {}) }
        this.steps.push(this.pendingTool)
      }
      const pages = opened.flatMap(id => {
        const known = this.catalog.get(id)
        if (known) return [known]
        const url = sanitizeReferenceUrl(id)
        return url
          ? [
              {
                type: 'web' as const,
                title: new URL(url).hostname,
                url,
                private: isPrivateReferenceUrl(url)
              }
            ]
          : []
      })
      if (pages.length) this.steps.push({ kind: 'open', results: dedupeMessageReferences(pages) })
      return
    }
    const code = CODE_TOOL.test(recipient) ? bodyText(message).trim() : ''
    this.pendingTool = {
      kind: 'tool',
      title: CODE_TOOL.test(recipient) ? 'Python' : recipient.replace(/[._]+/g, ' '),
      ...(code ? { text: code } : {})
    }
    this.steps.push(this.pendingTool)
  }

  private addResult(message: ChatGptPayloadMessage): void {
    const results = searchResults(message.metadata)
    const pending = this.pendingTool
    if (results.length) {
      if (pending?.kind === 'search')
        pending.results = dedupeMessageReferences([...(pending.results || []), ...results])
      else this.steps.push({ kind: 'search', results })
      return
    }
    if (
      pending?.kind === 'tool' &&
      pending.text &&
      message.content?.content_type === 'execution_output'
    ) {
      const output = bodyText(message).trim()
      if (output) pending.output = pending.output ? `${pending.output}\n${output}` : output
    }
  }
}
