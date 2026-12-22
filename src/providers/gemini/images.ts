/**
 * Gemini generated images in the conversation-detail RPC.
 *
 * Positions follow an open-source reverse-engineered client and are NOT
 * documented by Google, who reorder these arrays without notice. Per response
 * candidate: rich content `[12]`, generated images `[12][7][0][i]`, with the
 * image URL at `[0][3][3]` and its alt text at `[0][3][2]`. Our sanitized real
 * capture has the `[12]` block with an empty `[12][7]`, so only the container
 * is confirmed. Every value is therefore validated strictly; anything that
 * does not look exactly like a Gemini image URL yields nothing.
 *
 * The text marks each image with a fake URL
 * `http://googleusercontent.com/image_generation_content/N` (or `N_1170`). Matched markers
 * become an internal position marker (see core/inline-media); unmatched ones
 * are removed. The image URL itself needs the user's Google cookies, so it is
 * kept only as an in-memory `assetRef` and never written into an export.
 */
import type { Attachment } from '../../core/types'
import { providerImageMarker } from '../../core/inline-media'

const IMAGE_HOSTS: Record<string, RegExp> = {
  // Redirects to its own /rd-gg/ (seen 2026-12) or to lh3.google.com (seen 2026-08).
  'lh3.googleusercontent.com': /^\/(?:rd-)?gg(?:-dl)?\/[A-Za-z0-9_-]/,
  'lh3.google.com': /^\/(?:rd-gg|rd-gg-dl)\/[A-Za-z0-9_-]/
}

/** Host-permission match patterns needed to read the image bytes. */
export const GEMINI_IMAGE_ORIGINS = [
  'https://lh3.googleusercontent.com/*',
  'https://lh3.google.com/*'
]

const MAX_URL_LENGTH = 4096
const MAX_IMAGES = 16
const IMAGE_SIZE_SUFFIX = '=s1024-rj'

/** True for an https Gemini generated-image URL on one of the two image hosts. */
export function isGeminiImageUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > MAX_URL_LENGTH || /\s/.test(value)) return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  const path = IMAGE_HOSTS[url.hostname]
  return (
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    !url.password &&
    Boolean(path?.test(url.pathname))
  )
}

/** The URL to download: the size option replaced by a bounded 1024 px rendition. */
export function geminiImageDownloadUrl(value: string): string | null {
  if (!isGeminiImageUrl(value)) return null
  const url = new URL(value)
  url.pathname = url.pathname.replace(/=[A-Za-z0-9_-]*$/, '') + IMAGE_SIZE_SUFFIX
  url.search = ''
  url.hash = ''
  return url.href
}

function pick(value: unknown, ...path: number[]): unknown {
  let current = value
  for (const index of path) {
    if (!Array.isArray(current)) return undefined
    current = current[index]
  }
  return current
}

function imageName(value: unknown): string {
  if (typeof value !== 'string') return 'Generated image'
  const name = value
    .replace(/[[\]]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  // Real replies carry a file name here ("watermarked_img_….jpg"), not a description.
  const usable =
    name &&
    name.length <= 200 &&
    !/^https?:/i.test(name) &&
    !/^\S+\.(?:png|jpe?g|webp|gif)$/i.test(name)
  return usable ? name : 'Generated image'
}

const PLACEHOLDER = String.raw`https?://googleusercontent\.com/image_generation_content/(\d+)(?:_\d+)*`
const PLACEHOLDER_FORMS = new RegExp(
  String.raw`!?\[([^\]\n]*)\]\(\s*${PLACEHOLDER}\s*\)|${PLACEHOLDER}`,
  'g'
)

export interface GeminiCandidateImages {
  content: string
  attachments: Attachment[]
}

/**
 * Generated images of one response candidate, placed at their text markers.
 * `content` is the candidate's Markdown after provider-artifact stripping.
 */
export function extractGeminiGeneratedImages(
  candidate: unknown,
  content: string
): GeminiCandidateImages {
  const list = pick(candidate, 12, 7, 0)
  const images: (Attachment | null)[] = []
  if (Array.isArray(list)) {
    for (const entry of list.slice(0, MAX_IMAGES)) {
      const url = pick(entry, 0, 3, 3)
      images.push(
        isGeminiImageUrl(url)
          ? {
              type: 'image',
              url: '',
              name: imageName(pick(entry, 0, 3, 2)),
              assetRef: { provider: 'gemini', url }
            }
          : null
      )
    }
  }

  const placed = new Set<number>()
  const text = content.replace(
    PLACEHOLDER_FORMS,
    (
      match: string,
      alt: string | undefined,
      linked: string | undefined,
      bare: string | undefined,
      offset: number
    ) => {
      const index = Number(linked ?? bare)
      const image = images[index]
      if (!image || placed.has(index)) return ''
      placed.add(index)
      // The text's own description says more than the attachment's.
      if (alt?.trim() && image.name === 'Generated image') image.name = imageName(alt)
      image.inlineKey = providerImageMarker(`gemini-${index}`)
      const markdown = `![${image.name}](${image.inlineKey})`
      const ownLine =
        (offset === 0 || content[offset - 1] === '\n') &&
        (offset + match.length === content.length || content[offset + match.length] === '\n')
      return ownLine ? markdown : `\n\n${markdown}\n\n`
    }
  )

  return {
    content: text === content ? content : text.trim(),
    attachments: images.filter((image): image is Attachment => image !== null)
  }
}
