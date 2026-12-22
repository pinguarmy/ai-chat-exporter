import type { ChatMessage, MessageReference } from '../core/types'
import {
  dedupeMessageReferences,
  isPrivateReferenceUrl,
  normalizeReferenceTitle,
  sanitizeReferenceUrl
} from '../core/message-references'
import { readPath } from '../core/provider-payload'
import { renderClientWidget, rewriteWritingDirectives, widgetAltText } from './chatgpt-widgets'

type RecordValue = Record<string, unknown>
const record = (value: unknown): value is RecordValue =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

// Reference types that only decorate the provider UI. When one resolves to no
// source, its marker is replaced by its alt text (or nothing), not reported.
const DISPLAY_ONLY_TYPES = new Set([
  'image_group',
  'image_v2',
  'sources_footnote',
  'nav_list',
  'alt_text'
])
const IMAGE_GROUP_MAX = 10
// Private-use delimiters ChatGPT wraps around UI markers.
const STRAY_MARKER_CHARACTERS = /[\uE200-\uE2FF]/g

/** Source pages of a web image carousel as link references; image files are never fetched. */
function imageGroupReferences(images: unknown): MessageReference[] {
  if (!Array.isArray(images)) return []
  return images
    .filter(record)
    .slice(0, IMAGE_GROUP_MAX)
    .flatMap(image => {
      const url = sanitizeReferenceUrl(image.url)
      if (!url || !url.startsWith('https:')) return []
      const title = normalizeReferenceTitle(image.title, '') || new URL(url).hostname
      return [{ type: 'web' as const, title, url, private: isPrivateReferenceUrl(url) }]
    })
}

/** Web results a reply may cite, keyed by ChatGPT's reference id (`turn3search1`). */
export type SearchResultCatalog = ReadonlyMap<string, MessageReference>

/**
 * Add the pages an Intelligent UI reply already resolved for its own `<Cite>`
 * tags (`componentResults[id].state.items[]`, each with `ref_id`, `url` and
 * `title`). Such a reply carries no `content_references` and no tool messages.
 */
function collectIntelligentUiSources(metadata: unknown, catalog: Map<string, MessageReference>) {
  const results = readPath(metadata, 'model_dil_v2', 'appData', 'opGenui', 'componentResults')
  if (!record(results)) return
  for (const result of Object.values(results)) {
    const items = readPath(result, 'state', 'items')
    for (const item of Array.isArray(items) ? items.filter(record) : []) {
      const id = item.ref_id
      const url = sanitizeReferenceUrl(item.url)
      if (!url || typeof id !== 'string' || !/^turn[\w-]{1,80}$/.test(id) || catalog.has(id))
        continue
      const source = normalizeReferenceTitle(item.source_label ?? item.source_name, '')
      catalog.set(id, {
        type: 'web',
        title: normalizeReferenceTitle(item.title, '') || new URL(url).hostname,
        url,
        private: isPrivateReferenceUrl(url),
        ...(source ? { source } : {})
      })
    }
  }
}

/** Add the web results of one message to a catalog. */
export function collectSearchResults(metadata: unknown, catalog: Map<string, MessageReference>) {
  collectIntelligentUiSources(metadata, catalog)
  if (!record(metadata) || !Array.isArray(metadata.search_result_groups)) return
  for (const group of metadata.search_result_groups.filter(record)) {
    if (!Array.isArray(group.entries)) continue
    for (const entry of group.entries.filter(record)) {
      const url = sanitizeReferenceUrl(entry.url)
      const ref = record(entry.ref_id) ? entry.ref_id : null
      if (!url || !ref || ref.turn_index === undefined || ref.ref_index === undefined) continue
      const source = normalizeReferenceTitle(entry.attribution, '')
      catalog.set(`turn${ref.turn_index}${ref.ref_type || 'search'}${ref.ref_index}`, {
        type: 'web',
        title: normalizeReferenceTitle(entry.title, '') || new URL(url).hostname,
        url,
        private: isPrivateReferenceUrl(url),
        ...(source ? { source } : {})
      })
    }
  }
}

/** Normalize nested provider sources before touching the private-use delimiters. */
export function normalizeChatGptReferences(
  text: string,
  values: unknown,
  catalog?: SearchResultCatalog
): Pick<ChatMessage, 'content' | 'references' | 'citationSpans' | 'referenceDiagnostics'> {
  const references: MessageReference[] = []
  const byId = new Map<string, MessageReference[]>()
  const byMarker = new Map<string, MessageReference[]>()
  const widgets = new Map<string, RecordValue>()
  const displayOnly = new Map<string, RecordValue>()
  const walk = (value: unknown, parent: RecordValue = {}, depth = 0): MessageReference[] => {
    if (depth > 12) return []
    if (Array.isArray(value)) return value.flatMap(child => walk(child, parent, depth + 1))
    if (!record(value)) return []
    const raw = { ...parent, ...value }
    const typeName = String(raw.type || '').toLowerCase()
    if (typeName === 'client_defined_widget') {
      if (typeof value.matched_text === 'string') widgets.set(value.matched_text, value)
      return []
    }
    if (
      raw.invalid === true ||
      /hidden|memory/.test(typeName) ||
      String(raw.matched_text || '').includes('memcite')
    )
      return []
    const children = ['items', 'sources', 'refs', 'references'].flatMap(key =>
      walk(
        value[key],
        { ...raw, title: undefined, name: undefined, url: undefined, cloud_doc_url: undefined },
        depth + 1
      )
    )
    const url = sanitizeReferenceUrl(raw.cloud_doc_url ?? raw.url)
    const title = normalizeReferenceTitle(raw.title ?? raw.name ?? raw.display_label, '')
    const found = [
      ...children,
      ...(/image/.test(typeName) ? imageGroupReferences(value.images) : [])
    ]
    if (title || url) {
      const type = /file/.test(typeName)
        ? 'file'
        : /web|source|citation/.test(typeName)
          ? 'web'
          : 'unknown'
      const connector = [raw.source, raw.api_tool_source, raw.plugin, raw.connector].some(
        v => typeof v === 'string' && /my_files|plugin|connector|files\//i.test(v)
      )
      found.push({
        type,
        title: title || (url ? new URL(url).hostname : ''),
        ...(url ? { url } : {}),
        private: !url || type === 'unknown' || connector || isPrivateReferenceUrl(url),
        ...(typeof raw.attribution === 'string'
          ? { source: normalizeReferenceTitle(raw.attribution, '') }
          : {})
      })
    }
    for (const key of ['ref_id', 'id', 'source_id'])
      if (typeof value[key] === 'string') byId.set(value[key] as string, found)
    if (record(value.ref_id)) {
      const ref = value.ref_id
      if (ref.turn_index !== undefined && ref.ref_index !== undefined)
        byId.set(`turn${ref.turn_index}${ref.ref_type || 'search'}${ref.ref_index}`, found)
    }
    if (typeof raw.matched_text === 'string') {
      byMarker.set(raw.matched_text, found)
      if (DISPLAY_ONLY_TYPES.has(typeName) || typeof raw.alt === 'string')
        displayOnly.set(raw.matched_text, raw)
    }
    return found
  }
  references.push(...dedupeMessageReferences(walk(values)))
  const citationSpans: NonNullable<ChatMessage['citationSpans']> = []
  const referenceDiagnostics: NonNullable<ChatMessage['referenceDiagnostics']> = []
  let content = ''
  // Widgets render as their own Markdown blocks between blank lines.
  const appendBlock = (block: string) => {
    // Trailing blanks never belong to a citation label, so spans stay valid.
    content = content.replace(/[ \t]+$/, '')
    content +=
      content === '' || content.endsWith('\n\n') ? '' : content.endsWith('\n') ? '\n' : '\n\n'
    content += `${block}\n\n`
  }
  // Do not rewrite code examples. Preserve fenced and inline code verbatim.
  const chunks = rewriteWritingDirectives(text)
    .trim()
    .split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/g)
  for (const chunk of chunks) {
    if (/^`|^~~~/.test(chunk)) {
      content += chunk
      continue
    }
    const cleanChunk = chunk.replace(/[\uE000-\uE1FF]+(?:filecite|memcite)[\uE000-\uF8FF\w-]*/g, '')
    let cursor = 0
    const markers = /\uE200([\s\S]*?)\uE201/g
    for (const match of cleanChunk.matchAll(markers)) {
      content += cleanChunk.slice(cursor, match.index).replace(STRAY_MARKER_CHARACTERS, '')
      cursor = match.index! + match[0].length
      const body = match[1]
      const widget = widgets.get(match[0])
      if (widget) {
        const rendered = renderClientWidget(widget)
        if (rendered.block && rendered.text) {
          appendBlock(rendered.text)
          cursor += cleanChunk.slice(cursor).match(/^[ \t]*/)![0].length
        } else content += rendered.text
        continue
      }
      if (/^(memcite|filecite)/.test(body) && !byMarker.has(match[0])) continue
      if (body.startsWith('entity')) {
        try {
          const entity = JSON.parse(body.slice('entity'.length).replace(/^\uE202/, ''))
          if (Array.isArray(entity) && typeof entity[1] === 'string') {
            content += entity[1]
            continue
          }
        } catch {
          /* not a JSON entity payload; fall through to turn-id parsing */
        }
      }
      const ids = body.match(/turn[\w-]+/g) || []
      const found = dedupeMessageReferences(
        byMarker.get(match[0]) ||
          ids.flatMap(id => byId.get(id) || (catalog?.has(id) ? [catalog.get(id)!] : []))
      )
      if (found.length) {
        // A source known only from the search results joins the Sources list
        // when the text first cites it.
        for (const ref of found)
          if (
            !references.some(
              item => item.type === ref.type && item.title === ref.title && item.url === ref.url
            )
          )
            references.push(ref)
        const indices = found
          .map(ref =>
            references.findIndex(
              item => item.type === ref.type && item.title === ref.title && item.url === ref.url
            )
          )
          .filter(i => i >= 0)
        const label = found.map(ref => `[${ref.title}]`).join(' ')
        const start = content.length
        content += label
        citationSpans.push({ start, end: content.length, referenceIndexes: indices })
      } else if (displayOnly.has(match[0])) {
        content += widgetAltText(displayOnly.get(match[0])!)
      } else if (body.startsWith('dilcite')) {
        // Intelligent UI lists several candidate sources per citation. Unknown
        // ones are counted, not printed between the sentences.
        referenceDiagnostics.push({ code: 'unresolved_provider_reference', marker: match[0] })
      } else {
        referenceDiagnostics.push({ code: 'unresolved_provider_reference', marker: match[0] })
        content += '[Unresolved reference]'
      }
    }
    content += cleanChunk.slice(cursor).replace(STRAY_MARKER_CHARACTERS, '')
  }
  // Removed or block-level markers can leave edge whitespace; callers trim the
  // content, so trim here and keep citation offsets pointing at the same text.
  const lead = content.length - content.trimStart().length
  content = content.trim()
  for (const span of citationSpans) {
    span.start -= lead
    span.end -= lead
  }
  return {
    content,
    references: references.length ? references : undefined,
    citationSpans: citationSpans.length ? citationSpans : undefined,
    referenceDiagnostics: referenceDiagnostics.length ? referenceDiagnostics : undefined
  }
}
