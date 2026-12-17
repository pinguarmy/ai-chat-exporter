import type { Attachment } from './types'

/**
 * Keep rendered images at their original transcript position whenever a
 * provider gives us an inline handle (for example ChatGPT's
 * `iturn…image…`) or the DOM parser has already emitted Markdown image
 * syntax. Attachments without a source position still fall back to the end of
 * the message instead of being silently discarded.
 */

interface InlineImageContent {
  content: string
  /** Canonical image URLs already represented in `content`. */
  usedImageUrls: Set<string>
}

const PROVIDER_IMAGE_HANDLE = /\b(?:i?turn\d+image\d+)\b/gi
const MARKDOWN_IMAGE = /!\[[^\]]*\]\(([^)]+)\)/g
const MARKDOWN_IMAGE_PARTS = /!\[([^\]]*)\]\(([^)]+)\)/g

/**
 * Scheme of the internal position markers parsers put in message content for
 * images whose URL must never be exported (see `Attachment.inlineKey`). A
 * marker without a matching image is removed, never printed.
 */
export const PROVIDER_IMAGE_MARKER_SCHEME = 'provider-image:'

/** An internal position marker for one image of a message (`id` is message-local). */
export function providerImageMarker(id: string): string {
  return `${PROVIDER_IMAGE_MARKER_SCHEME}${id.replace(/[^A-Za-z0-9_-]/g, '_')}`
}

function imageUrlKey(value: string): string {
  return String(value || '')
    .trim()
    .replace(/\)/g, '%29')
    .replace(/\s/g, '%20')
}

function imageAlt(value: string | undefined): string {
  return (
    String(value || 'Image')
      .replace(/[\r\n[\]]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim() || 'Image'
  )
}

function markdownImage(attachment: Attachment): string {
  return `![${imageAlt(attachment.name)}](${imageUrlKey(attachment.url)})`
}

/**
 * Replace provider-internal inline image handles with the concrete image URL
 * extracted from the rendered DOM. The order of attachments is the DOM order,
 * which is the only ordering signal those APIs expose for these handles.
 */
export function embedInlineImageAttachments(
  content: string,
  attachments: Attachment[] | undefined
): InlineImageContent {
  const images = (attachments || []).filter(
    attachment => attachment.type === 'image' && Boolean(attachment.url?.trim())
  )
  const usedImageUrls = new Set<string>()
  const referenced = new Set<string>()

  // Images whose position is a Markdown image keyed by `inlineKey`: show the
  // image's current URL there (remote, downloaded bytes or archive path), or
  // nothing when it has none (the exporter notes it after the message). A
  // display-width hint on the Markdown image is not part of the key and stays
  // on the replacement URL.
  const keyed = new Map<string, Attachment>()
  for (const attachment of attachments || []) {
    if (attachment.type !== 'image' || !attachment.inlineKey) continue
    const key = imageUrlKey(attachment.inlineKey)
    if (!keyed.has(key)) keyed.set(key, attachment)
  }
  content = String(content || '').replace(MARKDOWN_IMAGE_PARTS, (markdown, alt: string, url) => {
    const hinted = splitImageWidthHint(imageUrlKey(url))
    const key = hinted.url
    const image = keyed.get(key)
    if (!image) return key.startsWith(PROVIDER_IMAGE_MARKER_SCHEME) ? '' : markdown
    if (!image.url?.trim()) return ''
    const replacement = imageUrlKey(image.url)
    return `![${alt}](${hinted.maxWidth ? withImageWidthHint(replacement, hinted.maxWidth) : replacement})`
  })

  for (const match of content.matchAll(MARKDOWN_IMAGE)) {
    referenced.add(splitImageWidthHint(imageUrlKey(match[1])).url)
  }

  for (const image of images) {
    if (referenced.has(imageUrlKey(image.url))) usedImageUrls.add(imageUrlKey(image.url))
  }

  let nextImageIndex = 0
  const nextUnrepresentedImage = (): Attachment | undefined => {
    while (nextImageIndex < images.length) {
      const image = images[nextImageIndex++]
      const key = imageUrlKey(image.url)
      if (!usedImageUrls.has(key)) return image
    }
    return undefined
  }

  const resolved = String(content || '').replace(PROVIDER_IMAGE_HANDLE, () => {
    const image = nextUnrepresentedImage()
    if (!image) return ''
    usedImageUrls.add(imageUrlKey(image.url))
    return `\n\n${markdownImage(image)}\n\n`
  })

  return { content: resolved, usedImageUrls }
}

/** Return whether an image attachment was already emitted inline. */
export function isInlineImageAttachment(
  attachment: Attachment,
  usedImageUrls: Set<string>
): boolean {
  return attachment.type === 'image' && usedImageUrls.has(imageUrlKey(attachment.url))
}

/**
 * Display-width hint for a Markdown image: `![alt](https://host/a.jpg#ace-max-width=160)`.
 * A URL fragment is never sent to the server, so the hint cannot change what
 * is fetched. The HTML/PDF renderer turns it into a `max-width` and Markdown
 * exports strip it. Used for small illustrative images (ChatGPT Intelligent UI).
 */
const IMAGE_WIDTH_HINT = /#ace-max-width=(\d{2,3})$/

/** Add the hint, unless the URL already has a fragment or the width is out of range. */
export function withImageWidthHint(url: string, maxWidth: number): string {
  const width = Math.round(maxWidth)
  if (!Number.isFinite(width) || width < 48 || width > 680 || url.includes('#')) return url
  return `${url}#ace-max-width=${width}`
}

/** Split a hinted image URL into the real URL and the width in CSS pixels. */
export function splitImageWidthHint(url: string): { url: string; maxWidth?: number } {
  const match = IMAGE_WIDTH_HINT.exec(url)
  if (!match) return { url }
  return { url: url.slice(0, match.index), maxWidth: Number(match[1]) }
}

/** Remove width hints from every Markdown image in a text. */
export function stripImageWidthHints(content: string): string {
  return String(content || '').replace(/(!\[[^\]]*\]\([^)\s]*?)#ace-max-width=\d{2,3}(?=\))/g, '$1')
}

/** Respect the image toggle for provider Markdown that already contains media. */
export function removeInlineMarkdownImages(content: string): string {
  return String(content || '')
    .replace(/(?:^|\n)\s*!\[[^\]]*\]\([^)]+\)\s*(?=\n|$)/g, '\n')
    .replace(/!\[[^\]]*\]\([^)]+\)/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Drop fenced code blocks while keeping inline `code` spans. Fences for which
 * `keep(info, code)` is true stay verbatim (diagrams follow the image toggle,
 * not the code toggle).
 */
export function removeInlineMarkdownCodeBlocks(
  content: string,
  keep?: (info: string, code: string) => boolean
): string {
  const kept: string[] = []
  let opening = ''
  let info = ''
  let block: string[] = []
  for (const line of content.split('\n')) {
    const fence = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)\r?$/.exec(line)
    if (opening) {
      block.push(line)
      if (
        fence &&
        fence[1][0] === opening[0] &&
        fence[1].length >= opening.length &&
        /^[ \t]*$/.test(fence[2])
      ) {
        opening = ''
        if (keep?.(info, block.slice(1, -1).join('\n'))) kept.push(...block)
        block = []
      }
    } else if (fence && (fence[1][0] === '~' || !fence[2].includes('`'))) {
      opening = fence[1]
      info = fence[2].trim()
      block = [line]
    } else {
      kept.push(line)
    }
  }
  return kept.join('\n')
}
