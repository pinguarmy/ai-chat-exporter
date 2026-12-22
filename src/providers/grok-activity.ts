/**
 * Thinking and search steps of one Grok response (`steps[]`), from captured
 * payloads: each step has `text`, `tags`, `toolUsageCards` with a `webSearch`
 * or `browsePage` call, and matching `toolUsageResults`. Other tool cards add
 * only their name.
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
  const browse = args(card, 'browsePage')
  if (browse) {
    const target = page(browse.url)
    return target ? { kind: 'open', results: [target] } : null
  }
  const name = Object.keys(card).find(key => isJsonRecord(card[key]))
  if (!name) return null
  return { kind: 'tool', title: name.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase() }
}

export function extractGrokActivity(response: JsonRecord): ActivityStep[] | undefined {
  const activity: ActivityStep[] = []
  for (const step of records(response.steps)) {
    const text = (Array.isArray(step.text) ? step.text : [step.text])
      .map(part => stripProviderArtifacts(nonEmpty(part)).trim())
      .filter(Boolean)
      .join('\n\n')
    if (text) activity.push({ kind: 'thinking', text })
    const resultsByCard = new Map<unknown, MessageReference[]>()
    for (const result of records(step.toolUsageResults)) {
      const found = isJsonRecord(result.webSearchResults) ? result.webSearchResults.results : null
      resultsByCard.set(
        result.toolUsageCardId,
        dedupeMessageReferences(
          records(found)
            .map(item => page(item.url, item.title))
            .filter((item): item is MessageReference => item !== null)
        )
      )
    }
    for (const card of records(step.toolUsageCards)) {
      const tool = toolStep(card, resultsByCard.get(card.toolUsageCardId) ?? [])
      if (tool) activity.push(tool)
    }
  }
  const started = Date.parse(nonEmpty(response.thinkingStartTime))
  const ended = Date.parse(nonEmpty(response.thinkingEndTime))
  const first = activity.find(step => step.kind === 'thinking')
  if (first && ended > started) first.durationMs = ended - started
  return activity.length ? activity : undefined
}
