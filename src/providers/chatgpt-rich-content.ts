import {
  createDilImageResolver,
  dilImageTable,
  dilWebImageUrls,
  markdownImage
} from '../core/dil-images'
import { renderDilMarkdown } from '../core/dil-render'
import { splitImageWidthHint } from '../core/inline-media'
import { readPath } from '../core/provider-payload'
import { hasUnrenderableChatGptUi } from '../core/static-chatgpt-ui'
import type { Attachment, InteractiveReply, MessageReference } from '../core/types'

/**
 * Choose the text of one ChatGPT message before reference normalization.
 *
 * Intelligent UI replies can carry component markup in `content.parts` that only
 * ChatGPT's frontend renders, together with a plain Markdown rendering of the same
 * reply in `metadata.model_dil_v2.fallbackMarkdown` (shape reverse-engineered from
 * one real reply, not documented). For assistant messages with `model_dil_v2`
 * metadata whose parts text contains component markup the strict layout renderer
 * cannot render (`hasUnrenderableChatGptUi`):
 *
 * 1. the markup is rendered statically to Markdown (`renderDilMarkdown`): charts,
 *    computed values, control positions and images are kept;
 * 2. when that is not possible, the lossy `fallbackMarkdown` is used (with its
 *    `image_group` markers resolved to the same images, or dropped);
 * 3. otherwise the parts text is kept.
 *
 * The fallback also replaces empty parts text. Ordinary Markdown and fully
 * renderable layout markup keep the parts text byte for byte.
 */
export function selectChatGptMessage(
  partsText: string,
  metadata: unknown,
  role: string | undefined
): { text: string; interactive?: InteractiveReply } {
  if (role !== 'assistant') return { text: partsText }
  const intelligentUi = readPath(metadata, 'model_dil_v2')
  const hasIntelligentUi = Boolean(intelligentUi) && typeof intelligentUi === 'object'
  const hasMarkup =
    Boolean(partsText.trim()) &&
    (hasUnrenderableChatGptUi(partsText) || (hasIntelligentUi && hasInlineDilMarkup(partsText)))
  if (hasMarkup && hasIntelligentUi) {
    const rendered = renderDilMarkdown(partsText, metadata)
    if (rendered !== null)
      return {
        text: rendered,
        interactive: {
          kind: 'chatgpt-dil',
          source: partsText,
          state: savedState(metadata),
          images: dilImageTable(metadata)
        }
      }
  }
  const fallback = readPath(metadata, 'model_dil_v2', 'fallbackMarkdown')
  if (typeof fallback !== 'string' || !fallback.trim()) return { text: partsText }
  if (!partsText.trim() || hasMarkup)
    return { text: resolveImageGroupMarkers(fallback, metadata).trim() }
  return { text: partsText }
}

/** The text alone; see `selectChatGptMessage`. */
export function selectChatGptMessageText(
  partsText: string,
  metadata: unknown,
  role: string | undefined
): string {
  return selectChatGptMessage(partsText, metadata, role).text
}

/**
 * Component markup in the middle of a line, such as `<badge …>` in a table cell
 * or a trailing `<Cite …/>`. Code is ignored. Only meaningful for replies that
 * carry Intelligent UI metadata: elsewhere such text is ordinary prose.
 */
function hasInlineDilMarkup(text: string): boolean {
  const prose = text.replace(/(`{3,}|~{3,})[\s\S]*?\1|`[^`\n]*`/g, '')
  return (
    /<(?:Cite|AsyncImage|badge|icon|favicon|text|math|caption|label|button)\s[^<>]*=/.test(prose) ||
    /\{(?:@body|#if|#each)\s/.test(prose)
  )
}

/** Plain control values the reply was left with (`view_state.root`). */
function savedState(metadata: unknown): InteractiveReply['state'] {
  const root = readPath(metadata, 'view_state', 'root')
  if (!root || typeof root !== 'object' || Array.isArray(root)) return undefined
  const entries = Object.entries(root).filter(
    (entry): entry is [string, string | number | boolean] =>
      ['string', 'number', 'boolean'].includes(typeof entry[1])
  )
  return entries.length ? Object.fromEntries(entries) : undefined
}

/** Where each source id cited in an Intelligent UI reply sits in its references. */
export function dilCitationIndexes(
  source: string,
  references: MessageReference[] | undefined,
  catalog: ReadonlyMap<string, MessageReference>
): Record<string, number> {
  const indexes: Record<string, number> = {}
  for (const [id] of source.matchAll(/\bturn[\w-]+/g)) {
    const known = catalog.get(id)
    if (!known) continue
    const index = (references || []).findIndex(
      reference => reference.title === known.title && reference.url === known.url
    )
    if (index >= 0) indexes[id] = index
  }
  return indexes
}

const IMAGE_GROUP_MARKER = /\uE200image_group\uE202([^\uE200-\uE202]*)\uE201/g

/**
 * The fallback text marks image carousels as `image_group` markers whose JSON
 * body lists search queries. Without a matching content reference they cannot
 * be cited, so replace each with the images the Intelligent UI resolved for
 * those queries, or remove it.
 */
function resolveImageGroupMarkers(text: string, metadata: unknown): string {
  if (!text.includes('\uE200image_group')) return text
  const references = readPath(metadata, 'content_references')
  const referenced = new Set(
    (Array.isArray(references) ? references : [])
      .map(reference => readPath(reference, 'matched_text'))
      .filter((value): value is string => typeof value === 'string' && value !== '')
  )
  const images = createDilImageResolver(metadata)
  // Placeholder for removed markers; only when the text cannot contain it already.
  const DROPPED = text.includes('\u0000') ? '' : '\u0000'
  const resolved = text.replace(IMAGE_GROUP_MARKER, (marker, body: string, offset: number) => {
    if (referenced.has(marker)) return marker
    let queries: unknown
    try {
      queries = readPath(JSON.parse(body), 'query')
    } catch {
      return DROPPED
    }
    const list = (Array.isArray(queries) ? queries : [queries])
      .filter((query): query is string => typeof query === 'string')
      .slice(0, 10)
    const markdown = list.flatMap(query => {
      const image = images.forQuery(query)
      return image ? [markdownImage(image)] : []
    })
    if (!markdown.length) return DROPPED
    // Images are blocks: add only the blank lines that are missing around them.
    const before = text.slice(Math.max(0, offset - 2), offset)
    const after = text.slice(offset + marker.length, offset + marker.length + 2)
    const lead = offset === 0 || before === '\n\n' ? '' : before.endsWith('\n') ? '\n' : '\n\n'
    const trail =
      after === '\n\n' || offset + marker.length === text.length
        ? ''
        : after.startsWith('\n')
          ? '\n'
          : '\n\n'
    return `${lead}${markdown.join('\n\n')}${trail}`
  })
  // A removed marker that stood alone between blank lines takes one with it.
  if (!DROPPED) return resolved
  return resolved.split(`\n\n${DROPPED}\n\n`).join('\n\n').split(DROPPED).join('')
}

const MARKDOWN_IMAGE = /!\[([^\]]*)\]\(([^)\s]+)\)/g

/**
 * Image attachments for the Intelligent UI web-search images shown in a
 * message's final text: Markdown images whose URL (width hint aside) is one of
 * the images.openai.com images this reply's metadata resolved. Each keeps its
 * remote URL (Markdown exports link it) and is keyed to its Markdown position
 * so PDF/ZIP exports can swap in downloaded bytes there. One attachment per URL.
 */
export function chatGptWebImageAttachments(content: string, metadata: unknown): Attachment[] {
  if (!content.includes('images.openai.com')) return []
  const known = dilWebImageUrls(metadata)
  if (!known.size) return []
  const images = new Map<string, Attachment>()
  for (const [, alt, rawUrl] of content.matchAll(MARKDOWN_IMAGE)) {
    const url = splitImageWidthHint(rawUrl).url
    if (!known.has(url) || images.has(url)) continue
    images.set(url, {
      type: 'image',
      url,
      name: alt.trim() || 'Image',
      assetRef: { provider: 'chatgpt', kind: 'web-image', url },
      inlineKey: url
    })
  }
  return [...images.values()]
}
