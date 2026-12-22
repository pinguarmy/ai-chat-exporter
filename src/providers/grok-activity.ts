/**
 * Thinking and search steps of one Grok response (`steps[]`), from captured
 * payloads: each step has `text`, `tags`, `toolUsageCards` with a `webSearch`,
 * `openPage`/`browsePage` or `bash` call, and `toolUsageResults` that may arrive
 * in a later step. A `header` step only names what follows; the text of a
 * `tool_usage_card` step repeats its card as XML. Other tool cards add only
 * their name.
 */
import type { ActivityStep, MessageReference } from '../core/types'
import { isJsonRecord, type JsonRecord } from '../core/provider-payload'
import { stripProviderArtifacts } from '../core/dom-utils'
import {
  dedupeMessageReferences,
  isPrivateReferenceUrl,
  normalizeReferenceTitle,
  sanitizeReferenceUrl
} from '../core/message-references'

const nonEmpty = (value: unknown): string =>
  typeof value === 'string' && value.trim() ? value.trim() : ''
const records = (value: unknown): JsonRecord[] =>
  Array.isArray(value) ? value.filter(isJsonRecord) : []

function page(rawUrl: unknown, title?: unknown): MessageReference | null {
  const url = sanitizeReferenceUrl(rawUrl)
  if (!url) return null
  return {
    type: 'web',
    title: normalizeReferenceTitle(title, '') || new URL(url).hostname,
    url,
    private: isPrivateReferenceUrl(url)
  }
}

function args(card: JsonRecord, tool: string): JsonRecord | null {
  const call = card[tool]
  if (!isJsonRecord(call)) return null
  return isJsonRecord(call.args) ? call.args : {}
}

/** Plumbing the user is not shown as a step. */
const SILENT_CARDS = new Set(['initTerminalSession'])

/** Tool calls written out as markup inside a step's text. */
const TOOL_MARKUP = /<xai:tool_usage_card\b[\s\S]*?(?:<\/xai:tool_usage_card>|$)/g

function toolStep(card: JsonRecord, results: MessageReference[]): ActivityStep | null {
  const search = args(card, 'webSearch')
  if (search) {
    const query = nonEmpty(search.query)
    if (!query && !results.length) return null
    return {
      kind: 'search',
      ...(query ? { queries: [query] } : {}),
      ...(results.length ? { results } : {})
    }
  }
  const browse = args(card, 'openPage') ?? args(card, 'browsePage')
  if (browse) {
    const target = page(browse.url)
    return target ? { kind: 'open', results: [target] } : null
  }
  const command = nonEmpty(args(card, 'bash')?.command)
  if (command) return { kind: 'tool', title: 'Bash', text: command }
  const name = Object.keys(card).find(key => isJsonRecord(card[key]))
  if (!name || SILENT_CARDS.has(name)) return null
  return { kind: 'tool', title: name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() }
}

export function extractGrokActivity(response: JsonRecord): ActivityStep[] | undefined {
  const activity: ActivityStep[] = []
  const steps = records(response.steps)
  // Results can be reported by a later step than the call they belong to.
  const resultsByCard = new Map<unknown, MessageReference[]>()
  for (const result of steps.flatMap(step => records(step.toolUsageResults))) {
    const found = isJsonRecord(result.webSearchResults) ? result.webSearchResults.results : null
    const pages = records(found)
      .map(item => page(item.url, item.title))
      .filter((item): item is MessageReference => item !== null)
    const id = result.toolUsageCardId
    resultsByCard.set(id, dedupeMessageReferences([...(resultsByCard.get(id) ?? []), ...pages]))
  }
  const seenCards = new Set<unknown>()
  for (const step of steps) {
    const text = (Array.isArray(step.text) ? step.text : [step.text])
      .map(part => stripProviderArtifacts(nonEmpty(part).replace(TOOL_MARKUP, '')).trim())
      .filter(Boolean)
      .join('\n\n')
    const header = Array.isArray(step.tags) && step.tags.includes('header')
    if (text) activity.push(header ? { kind: 'thinking', title: text } : { kind: 'thinking', text })
    for (const card of records(step.toolUsageCards)) {
      const id = card.toolUsageCardId
      if (id !== undefined && seenCards.has(id)) continue
      seenCards.add(id)
      const tool = toolStep(card, resultsByCard.get(id) ?? [])
      if (tool) activity.push(tool)
    }
  }
  const started = Date.parse(nonEmpty(response.thinkingStartTime))
  const ended = Date.parse(nonEmpty(response.thinkingEndTime))
  const first = activity.find(step => step.kind === 'thinking')
  if (first && ended > started) first.durationMs = ended - started
  return activity.length ? activity : undefined
}
