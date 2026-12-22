import type { Attachment, ChatMessage } from '../core/types'
import { sanitizeReferenceUrl } from '../core/message-references'
import { isGrokAssetUrl } from './grok-asset-download'

type JsonRecord = Record<string, unknown>

const GROK_ASSET_ORIGIN = 'https://assets.grok.com/'
const GROK_ASSET_HOST = 'assets.grok.com'

/**
 * Grok media from one load-responses record. These fields are reported by
 * other exporters (not captured in our real fixture beyond an empty
 * `generatedImageUrls`), so every field is optional and type-checked.
 */
export interface GrokResponseMedia {
  /** Message text with known generated-image render tags replaced by Markdown images. */
  content: string
  /** Generated and attached images, each once, plus uploaded file names. */
  attachments: Attachment[]
  /** Number of image attachments (inline or trailing). */
  imageCount: number
}

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/**
 * Resolve a Grok image path to an absolute https URL. Relative paths resolve
 * against assets.grok.com and must stay on that host; absolute URLs must be
 * https without credentials. Anything else is dropped.
 */
export function normalizeGrokAssetUrl(value: unknown): string | null {
  const raw = nonEmptyString(value)
  if (!raw || /\s/.test(raw)) return null
  const absolute = /^[a-z][a-z0-9+.-]*:/i.test(raw)
  let url: URL
  try {
    url = absolute ? new URL(raw) : new URL(raw.replace(/^\/+/, ''), GROK_ASSET_ORIGIN)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || url.username || url.password) return null
  if (!absolute && url.hostname !== GROK_ASSET_HOST) return null
  return url.href
}

/** Same escaping the exporters use to match inline Markdown images to attachments. */
function markdownImage(url: string, name: string): string {
  const alt =
    name
      .replace(/[\r\n[\]]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Image'
  return `![${alt}](${url.replace(/\)/g, '%29').replace(/\s/g, '%20')})`
}

function parseCard(value: unknown): JsonRecord | null {
  if (isRecord(value)) return value
  if (typeof value !== 'string') return null
  try {
    const parsed: unknown = JSON.parse(value)
    return isRecord(parsed) ? parsed : null
  } catch {
    return null
  }
}

function arrayField(record: JsonRecord, key: string): unknown[] {
  const value = record[key]
  return Array.isArray(value) ? value : []
}

const RENDER_TAG = /<grok:render\b([^>]*)>[\s\S]*?<\/grok:render>|<grok:render\b([^>]*?)\/>/gi

function tagAttribute(attributes: string, name: string): string | null {
  const match = new RegExp(`\\b${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(attributes)
  return match ? (match[1] ?? match[2] ?? null) : null
}

/** Private-use characters that mark a citation until the text is final. */
const CITE_MARK = /\uE210(\d+)\uE211/g

/** Pages of the `render_inline_citation` cards, by card id. */
function citedPages(response: JsonRecord): Map<string, string> {
  const pages = new Map<string, string>()
  for (const entry of arrayField(response, 'cardAttachmentsJson')) {
    const card = parseCard(entry)
    const id = card && nonEmptyString(card.id)
    const url = card && sanitizeReferenceUrl(card.url)
    if (id && url && card.type === 'render_inline_citation') pages.set(id, url)
  }
  return pages
}

/**
 * Replace citation cards by markers, so that every other provider tag can be
 * stripped before the final positions are known (see `placeGrokCitations`).
 */
export function markGrokCitations(
  response: JsonRecord,
  message: string
): { text: string; urls: string[] } {
  const pages = citedPages(response)
  const urls: string[] = []
  if (!pages.size) return { text: message, urls }
  const text = message
    .replace(/[\uE210\uE211]/g, '')
    .replace(RENDER_TAG, (tag, inner: string | undefined, selfClosing: string | undefined) => {
      const attributes = inner ?? selfClosing ?? ''
      if (tagAttribute(attributes, 'type') !== 'render_inline_citation') return tag
      const url = pages.get(tagAttribute(attributes, 'card_id') || '')
      if (!url) return tag
      if (!urls.includes(url)) urls.push(url)
      return `\uE210${urls.indexOf(url)}\uE211`
    })
  return { text, urls }
}

/** Take the markers out again and return where each citation belongs. */
export function placeGrokCitations(text: string): {
  content: string
  spans: NonNullable<ChatMessage['citationSpans']>
} {
  const spans: NonNullable<ChatMessage['citationSpans']> = []
  let content = ''
  let last = 0
  for (const match of text.matchAll(CITE_MARK)) {
    content += text.slice(last, match.index)
    last = match.index + match[0].length
    const at = content.length
    const previous = spans.at(-1)
    const index = Number(match[1])
    if (previous?.start === at) {
      if (!previous.referenceIndexes.includes(index)) previous.referenceIndexes.push(index)
    } else spans.push({ start: at, end: at, referenceIndexes: [index] })
  }
  return { content: content + text.slice(last), spans }
}

/**
 * Collect Grok images and uploads for one response and place generated images
 * at their `<grok:render type="render_generated_image">` position. The caller
 * still strips the remaining provider tags.
 */
export function extractGrokResponseMedia(
  response: JsonRecord,
  message: string,
  role: ChatMessage['role']
): GrokResponseMedia {
  const images: Attachment[] = []
  const addImage = (rawUrl: unknown, name: string, uploaded: boolean): Attachment | null => {
    const url = normalizeGrokAssetUrl(rawUrl)
    if (!url) return null
    const existing = images.find(image => image.url === url)
    if (existing) return existing
    // On assets.grok.com the bytes can be embedded in PDF/ZIP exports; the
    // remote URL also keys the image's inline Markdown position.
    const image: Attachment = {
      type: 'image',
      url,
      name,
      ...(uploaded ? { uploaded } : {}),
      ...(isGrokAssetUrl(url)
        ? { assetRef: { provider: 'grok' as const, url }, inlineKey: url }
        : {})
    }
    images.push(image)
    return image
  }

  const cardImages = new Map<string, Attachment>()
  for (const entry of arrayField(response, 'cardAttachmentsJson')) {
    const card = parseCard(entry)
    if (!card || card.type !== 'render_generated_image') continue
    const chunk = isRecord(card.image_chunk)
      ? card.image_chunk
      : isRecord(card.imageChunk)
        ? card.imageChunk
        : null
    if (!chunk) continue
    const image = addImage(
      chunk.imageUrl ?? chunk.image_url,
      nonEmptyString(chunk.imageTitle) || 'Generated image',
      false
    )
    const id = nonEmptyString(card.id)
    if (image && id) cardImages.set(id, image)
  }
  for (const url of arrayField(response, 'generatedImageUrls')) {
    addImage(url, 'Generated image', false)
  }
  for (const entry of arrayField(response, 'imageAttachments')) {
    const url = isRecord(entry) ? (entry.url ?? entry.imageUrl ?? entry.uri) : entry
    const name = (isRecord(entry) && nonEmptyString(entry.name)) || 'Image'
    addImage(url, name, role === 'user')
  }

  // Grok puts the tag wherever its text stream was, often inside a sentence.
  // The picture goes after that line, so the sentence stays whole.
  const placed = new Set<string>()
  const placeInLine = (line: string): string => {
    const pictures: string[] = []
    const text = line.replace(
      RENDER_TAG,
      (tag, inner: string | undefined, selfClosing: string | undefined) => {
        const attributes = inner ?? selfClosing ?? ''
        if (tagAttribute(attributes, 'type') !== 'render_generated_image') return tag
        const image = cardImages.get(tagAttribute(attributes, 'card_id') || '')
        if (!image || placed.has(image.url)) return tag
        placed.add(image.url)
        pictures.push(markdownImage(image.url, image.name || 'Generated image'))
        return ''
      }
    )
    if (!pictures.length) return line
    return `${text.trim() ? `${text}\n\n` : ''}${pictures.join('\n\n')}\n`
  }
  const content = cardImages.size
    ? message
        .split(/(\n)/)
        .map(placeInLine)
        .join('')
        .replace(/\n{3,}/g, '\n\n')
    : message

  const files: Attachment[] = []
  for (const entry of arrayField(response, 'fileAttachmentsMetadata')) {
    if (!isRecord(entry)) continue
    const name = nonEmptyString(entry.fileName)
    // A generated image is listed again here, at the same path.
    const url = normalizeGrokAssetUrl(entry.fileUri)
    if (url && images.some(image => image.url === url)) continue
    // Name only: the provider file URI is a private handle.
    if (name)
      files.push({ type: 'file', name, url: '', ...(role === 'user' ? { uploaded: true } : {}) })
  }

  return { content, attachments: [...images, ...files], imageCount: images.length }
}
