import type { ChatMessage, MessageReference, ReferenceExportMode } from './types'

const PRIVATE_REFERENCE_HOSTS = [
  'mail.google.com',
  'drive.google.com',
  'docs.google.com',
  'calendar.google.com',
  'onedrive.live.com',
  'sharepoint.com'
]

/** Keep only portable HTTP(S) links and remove URL credentials. */
export function sanitizeReferenceUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  try {
    const parsed = new URL(value.trim())
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return undefined
    parsed.username = ''
    parsed.password = ''
    parsed.hostname = parsed.hostname.replace(/\.+$/, '')
    return parsed.href
  } catch {
    return undefined
  }
}

/** Account-scoped connector URLs can disclose private thread/document IDs. */
export function isPrivateReferenceUrl(value: string): boolean {
  try {
    const hostname = new URL(value).hostname.toLowerCase().replace(/\.+$/, '')
    return PRIVATE_REFERENCE_HOSTS.some(host => hostname === host || hostname.endsWith(`.${host}`))
  } catch {
    return true
  }
}

export function normalizeReferenceTitle(value: unknown, fallback = 'Source'): string {
  if (typeof value !== 'string') return fallback
  const normalized = value
    // eslint-disable-next-line no-control-regex -- normalizes control characters in provider titles on purpose
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200)
  return normalized || fallback
}

export function dedupeMessageReferences(references: MessageReference[]): MessageReference[] {
  const seen = new Set<string>()
  return references.filter(reference => {
    const key = `${reference.type}\u0000${reference.title}\u0000${reference.url || ''}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export interface RenderedMessageReference {
  title: string
  url?: string
}

/** Apply one privacy policy consistently across Markdown, PDF and Preview. */
export function renderableMessageReferences(
  references: MessageReference[] | undefined,
  mode: ReferenceExportMode = 'titles'
): RenderedMessageReference[] {
  if (mode === 'off' || !references?.length) return []
  return dedupeMessageReferences(references)
    .filter(reference => reference.type !== 'memory')
    .map(reference => {
      const title = normalizeReferenceTitle(reference.title, '')
      const url = sanitizeReferenceUrl(reference.url)
      const allowUrl = Boolean(
        url &&
        (mode === 'all-links' ||
          (mode === 'safe-links' && reference.private === false && !isPrivateReferenceUrl(url)))
      )
      return allowUrl ? { title: title || new URL(url!).hostname, url } : { title }
    })
    .filter(reference => Boolean(reference.title))
}

/** Apply the same citation privacy policy to artifact and attachment URLs. */
export function renderableExportUrl(
  name: string,
  url: string | undefined,
  mode: ReferenceExportMode = 'titles',
  options: { private?: boolean } = {}
): RenderedMessageReference | null {
  if (mode === 'off' || !url) return null
  const [rendered] = renderableMessageReferences(
    [
      {
        type: options.private === false ? 'web' : 'unknown',
        title: name || url,
        url,
        private: options.private
      }
    ],
    mode
  )
  return rendered ?? null
}

/**
 * Whether the Sources list is numbered: only when the text cites it by number.
 * A share copy has its citations already written, so it keeps an empty array.
 */
export function hasNumberedSources(message: Pick<ChatMessage, 'citationSpans'>): boolean {
  return message.citationSpans !== undefined
}

/** A message or an artifact that may carry citations. */
export type CitedText = Pick<ChatMessage, 'content' | 'references' | 'citationSpans'>

/**
 * Looks up the number (and allowed address) of `references[index]` in the
 * message's Sources list; null when the list leaves it out.
 */
export function referenceNumbers(
  references: MessageReference[] | undefined,
  mode: ReferenceExportMode = 'titles'
): (index: number) => { number: number; url?: string } | null {
  const key = (reference: RenderedMessageReference) =>
    `${reference.title}\u0000${reference.url || ''}`
  const numbers = new Map<string, number>()
  renderableMessageReferences(references, mode).forEach((reference, i) => {
    if (!numbers.has(key(reference))) numbers.set(key(reference), i + 1)
  })
  return index => {
    const reference = references?.[index]
    const [rendered] = reference ? renderableMessageReferences([reference], mode) : []
    const number = rendered && numbers.get(key(rendered))
    return number ? { number, ...(rendered.url ? { url: rendered.url } : {}) } : null
  }
}

/**
 * Apply citation policy before other text transformations, while offsets are
 * valid. A citation becomes `[n]`, the number of its source in the message's
 * Sources list (`renderableMessageReferences`), linked when links are allowed.
 */
export function renderCitationContent(
  message: CitedText,
  mode: ReferenceExportMode = 'titles',
  // HTML draws every number the same way; Markdown without a link shows `[1]`.
  { forHtml = false }: { forHtml?: boolean } = {}
): string {
  let content = message.content
  const spans = message.citationSpans || []
  if (!spans.length) return content
  const cite = referenceNumbers(message.references, mode)
  const label = (span: (typeof spans)[number]) => {
    const seen = new Set<number>()
    return span.referenceIndexes
      .map(i => {
        const reference = cite(i)
        if (!reference || seen.has(reference.number)) return ''
        const { number } = reference
        seen.add(number)
        return reference.url
          ? `[\\[${number}\\]](${reference.url.replace(/[()\s]/g, c => (c === '(' ? '%28' : c === ')' ? '%29' : '%20'))})`
          : forHtml
            ? `[\\[${number}\\]](cite:${number})`
            : `[${number}]`
      })
      .join('')
  }
  for (const span of [...spans].sort((a, b) => b.start - a.start)) {
    if (span.start < 0 || span.end > content.length || span.end < span.start) continue
    content = content.slice(0, span.start) + label(span) + content.slice(span.end)
  }
  return content
}
