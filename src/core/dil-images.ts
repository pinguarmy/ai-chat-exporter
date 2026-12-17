/**
 * Resolved images of ChatGPT Intelligent UI replies.
 *
 * Reverse-engineered from one real reply: `AsyncImage` components (and the
 * `image_group` markers of the plain-text fallback) are resolved by ChatGPT's
 * server into `metadata.model_dil_v2.appData.opGenui.componentResults[<id>]`
 * with `componentName: "AsyncImage"`, `status: "resolved"` and
 * `state.images[]` (`url` = source page, `content_url`, `thumbnail_url`,
 * `title`, `image_search_query`). `metadata.genui_components[]` lists the
 * `async_image` components in document order (`component_resolution_id`,
 * `start_index`).
 *
 * Images become ordinary remote Markdown images (`![title](https-url)`), like
 * images that providers already put in message Markdown. The thumbnail is
 * preferred: it is what ChatGPT shows inline and is smaller to load.
 */
import { readPath } from './provider-payload'
import { withImageWidthHint } from './inline-media'

type JsonRecord = Record<string, unknown>
const isRecord = (value: unknown): value is JsonRecord =>
  Boolean(value && typeof value === 'object' && !Array.isArray(value))

export interface DilImage {
  title: string
  url: string
}

export interface DilImageResolver {
  /** Image for an `AsyncImage` tag: by search query, else by document position. */
  forComponent(query: string, index: number | undefined): DilImage | null
  /** Image for one query of an `image_group` marker. */
  forQuery(query: string): DilImage | null
}

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096) return null
  try {
    const url = new URL(value.trim())
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null
  } catch {
    return null
  }
}

function toImage(image: JsonRecord, fallbackTitle: string): DilImage | null {
  const url = httpsUrl(image.thumbnail_url) ?? httpsUrl(image.content_url)
  if (!url) return null
  const title =
    (typeof image.title === 'string' ? image.title : '')
      .replace(/[\r\n[\]]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200) || fallbackTitle
  return { title, url }
}

export function createDilImageResolver(metadata: unknown): DilImageResolver {
  const results = readPath(metadata, 'model_dil_v2', 'appData', 'opGenui', 'componentResults')
  const byId = new Map<string, JsonRecord[]>()
  if (isRecord(results)) {
    for (const [id, result] of Object.entries(results)) {
      if (!isRecord(result) || result.componentName !== 'AsyncImage') continue
      if (result.status !== 'resolved') continue
      const images = readPath(result, 'state', 'images')
      if (Array.isArray(images)) byId.set(id, images.filter(isRecord).slice(0, 20))
    }
  }
  const components = readPath(metadata, 'genui_components')
  const order = (Array.isArray(components) ? components : [])
    .filter(isRecord)
    .filter(item => item.type === 'async_image' && typeof item.component_resolution_id === 'string')
    .map((item, i) => ({
      id: item.component_resolution_id as string,
      start: typeof item.start_index === 'number' ? item.start_index : Infinity,
      i
    }))
    .sort((a, b) => a.start - b.start || a.i - b.i)
    .map(item => item.id)

  const byQuery = (query: string): DilImage | null => {
    const wanted = query.trim()
    if (!wanted) return null
    for (const images of byId.values()) {
      const match = images.find(image => image.image_search_query === wanted)
      const resolved = match && toImage(match, wanted)
      if (resolved) return resolved
    }
    return null
  }

  return {
    forQuery: byQuery,
    forComponent(query, index) {
      const found = byQuery(query)
      if (found || index === undefined) return found
      const images = byId.get(order[index] ?? '') ?? []
      for (const image of images) {
        const resolved = toImage(image, query.trim() || 'Image')
        if (resolved) return resolved
      }
      return null
    }
  }
}

/** One image as a Markdown image, with the URL escaped like other inline images. */
export function markdownImage(image: DilImage, maxWidth?: number): string {
  const url = image.url.replace(/\)/g, '%29').replace(/\s/g, '%20')
  return `![${image.title}](${maxWidth ? withImageWidthHint(url, maxWidth) : url})`
}
