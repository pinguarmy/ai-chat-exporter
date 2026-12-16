/**
 * SVG diagrams in assistant Markdown.
 *
 * Providers (ChatGPT in particular) answer "draw a diagram" with SVG *text*:
 * either a fenced ```svg block or bare `<svg …>…</svg>` markup in the prose.
 * Their own UI shows a picture; our exporters showed escaped markup. This
 * module is the single place that
 *
 *  - detects diagram blocks (`isDiagramFence`, `fenceBareSvgBlocks`),
 *  - sanitizes untrusted SVG (`sanitizeSvg`), and
 *  - turns the result into a `data:image/svg+xml` URL (`svgDataUrl`).
 *
 * Rendering always goes through `<img src="data:…">`: an SVG loaded as an
 * image never runs script and never fetches external resources, so the
 * sanitizer is defense in depth rather than the only barrier. A data: URL
 * (not blob:) keeps canvas rasterization untainted for PDF export.
 *
 * Detection and fencing are pure string work. Sanitization needs a DOM
 * (DOMPurify); without one — the background service worker — it returns null
 * and callers keep the SVG as source. Unsanitized SVG is never rendered or
 * written as an `.svg` file.
 *
 * Pre-rendered diagrams (seam for a later Mermaid renderer): a caller that
 * renders a fence to SVG ahead of time passes a `RenderedDiagrams` map keyed by
 * `diagramFenceKey(lang, code)`; the HTML renderer then shows that SVG through
 * the same sanitize → figure path instead of the code listing.
 */
import DOMPurify from 'dompurify'

/** Larger SVG text is left as source: it is not a diagram worth inlining. */
export const MAX_SVG_DIAGRAM_BYTES = 512 * 1024

/**
 * SVG markup rendered ahead of time for specific fences, keyed by
 * `diagramFenceKey(lang, code)`. Values are untrusted SVG; they are sanitized
 * like any other diagram before use.
 */
export type RenderedDiagrams = ReadonlyMap<string, string>

const SVG_NS = 'http://www.w3.org/2000/svg'
const FENCE_LINE = /^[ \t]*(`{3,}|~{3,})([^\r\n]*?)[ \t]*\r?$/
/** XML declaration, comments and doctype allowed before the root element. */
const PROLOGUE =
  /^(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>\s*)?(?:<!--[\s\S]*?-->\s*)*/i
const SVG_OPEN = /^<svg(?=[\s/>])/i
const DRAWABLE = new Set([
  'path',
  'rect',
  'circle',
  'ellipse',
  'line',
  'polyline',
  'polygon',
  'text',
  'textpath',
  'tspan',
  'image',
  'use'
])

/** Key of a fence in a `RenderedDiagrams` map. */
export function diagramFenceKey(lang: string, code: string): string {
  return `${lang.trim().toLowerCase()}\n${code.trim()}`
}

function byteLength(value: string): number {
  return new TextEncoder().encode(value).length
}

/**
 * End index (exclusive) of the `<svg …>` element starting at `start`, counting
 * nested `<svg>` elements and skipping comments/CDATA. -1 when unclosed.
 */
export function findSvgElementEnd(text: string, start: number): number {
  const tags = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<(\/?)svg(?=[\s/>])[^>]*>/gi
  tags.lastIndex = start
  let depth = 0
  let match: RegExpExecArray | null
  while ((match = tags.exec(text)) !== null) {
    if (match[0].startsWith('<!')) continue
    if (match[1]) depth--
    else if (!match[0].endsWith('/>')) depth++
    if (depth <= 0) return depth === 0 ? match.index + match[0].length : -1
  }
  return -1
}

/** Strip an XML declaration, doctype and leading comments. */
function stripPrologue(source: string): string {
  return source.replace(PROLOGUE, '')
}

/** Whether trimmed `source` is exactly one `<svg>…</svg>` root (after a prologue). */
export function isSvgDocument(source: string): boolean {
  const body = stripPrologue(String(source || '').trim())
  if (!SVG_OPEN.test(body)) return false
  return findSvgElementEnd(body, 0) === body.length
}

/**
 * Whether a fence holds a diagram: info `svg`, or `xml`/`html`/no info whose
 * body is a single SVG root. Size is checked at render time, not here, so an
 * oversized diagram still counts as one (it renders as source).
 */
export function isDiagramFence(info: string, code: string): boolean {
  const lang = (/^[^\s{]*/.exec(info.trim())?.[0] ?? '').toLowerCase()
  if (!['svg', 'xml', 'html', ''].includes(lang)) return false
  return isSvgDocument(code)
}

/** Predicate for fences that render as images (detected SVG or pre-rendered). */
export function diagramFenceMatcher(
  rendered?: RenderedDiagrams
): (info: string, code: string) => boolean {
  return (info, code) => {
    if (isDiagramFence(info, code)) return true
    if (!rendered?.size) return false
    const lang = /^[^\s{]*/.exec(info.trim())?.[0] ?? ''
    return rendered.has(diagramFenceKey(lang, code))
  }
}

function fenceFor(content: string): string {
  const longestRun = Math.max(...Array.from(content.matchAll(/`+/g), match => match[0].length), 2)
  return '`'.repeat(Math.max(3, longestRun + 1))
}

/** Wrap bare SVG blocks in one prose region (no fences inside). */
function fenceBareSvgInText(text: string): string {
  if (!/<svg/i.test(text)) return text
  // Same-length mask of inline code spans, so `<svg>` in backticks is ignored.
  const masked = text.replace(/(`+)(?:(?!\n[ \t]*\n)[\s\S])*?[^`]\1(?!`)/g, span =>
    span.replace(/[^\n]/g, ' ')
  )
  const starts = /^([ \t]*)((?:<\?xml[^>\n]*\?>\s*)?(?:<!DOCTYPE[^>\n]*>\s*)?)<svg(?=[\s/>])/gim
  let output = ''
  let cursor = 0
  // Each unclosed `<svg` scans to the end of the text; bound that work so a
  // message full of stray tags stays linear-ish.
  let unclosed = 0
  let match: RegExpExecArray | null
  while ((match = starts.exec(masked)) !== null) {
    if (match.index < cursor) continue
    const svgStart = match.index + match[0].length - 4
    const end = findSvgElementEnd(masked, svgStart)
    if (end < 0) {
      if (++unclosed >= 16) break
      continue
    }
    const lineEnd = masked.indexOf('\n', end)
    const stop = lineEnd < 0 ? masked.length : lineEnd
    // Only block-level markup: nothing but whitespace may follow `</svg>`.
    if (masked.slice(end, stop).trim()) continue
    const indent = match[1]
    const block = text.slice(match.index + indent.length, end)
    const fence = fenceFor(block)
    output += text.slice(cursor, match.index)
    output += `${indent}${fence}svg\n${block}\n${indent}${fence}`
    cursor = stop
    starts.lastIndex = stop
  }
  return output + text.slice(cursor)
}

/**
 * Wrap bare block-level `<svg>…</svg>` markup in prose in a ```svg fence, so
 * every later stage sees one diagram representation. Fenced code, inline code
 * and unclosed tags are left untouched; all other text is kept byte for byte.
 */
export function fenceBareSvgBlocks(content: string): string {
  if (!/<svg/i.test(content)) return content
  const out: string[] = []
  let prose: string[] = []
  let opening = ''
  const flush = () => {
    if (prose.length) out.push(fenceBareSvgInText(prose.join('\n')))
    prose = []
  }
  for (const line of content.split('\n')) {
    const fence = FENCE_LINE.exec(line)
    if (opening) {
      out.push(line)
      if (
        fence &&
        fence[1][0] === opening[0] &&
        fence[1].length >= opening.length &&
        fence[2] === ''
      )
        opening = ''
    } else if (fence && (fence[1][0] === '~' || !fence[2].includes('`'))) {
      flush()
      out.push(line)
      opening = fence[1]
    } else {
      prose.push(line)
    }
  }
  flush()
  return out.join('\n')
}

/**
 * Store a diagram as a file and return its relative path, or null to keep the
 * fence only (for example when there is no DOM to sanitize with).
 */
export type DiagramAssetWriter = (svgSource: string) => string | null

/**
 * Put a relative image link (`![Diagram](assets/diagram-1.svg)`) right before
 * each diagram fence whose SVG `writeAsset` stored. The fences themselves stay
 * untouched, so the source remains readable and editable.
 */
export function linkDiagramAssets(content: string, writeAsset: DiagramAssetWriter): string {
  if (!/<svg/i.test(content)) return content
  const out: string[] = []
  let opening = ''
  let info = ''
  let block: string[] = []
  for (const line of content.split('\n')) {
    const fence = FENCE_LINE.exec(line)
    if (opening) {
      block.push(line)
      if (
        fence &&
        fence[1][0] === opening[0] &&
        fence[1].length >= opening.length &&
        fence[2] === ''
      ) {
        const code = block.slice(1, -1).join('\n')
        const path = isDiagramFence(info, code) ? writeAsset(code) : null
        if (path) {
          const indent = /^[ \t]*/.exec(block[0])![0]
          out.push(`${indent}![Diagram](${path})`, '')
        }
        out.push(...block)
        opening = ''
        block = []
      }
    } else if (fence && (fence[1][0] === '~' || !fence[2].includes('`'))) {
      opening = fence[1]
      info = fence[2].trim()
      block = [line]
    } else {
      out.push(line)
    }
  }
  out.push(...block)
  return out.join('\n')
}

let purify: ReturnType<typeof DOMPurify> | null = null

/** Whether this realm can sanitize SVG (a DOM with a parser and serializer). */
export function canSanitizeSvg(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof document !== 'undefined' &&
    typeof XMLSerializer !== 'undefined'
  )
}

/** Replace `url(...)` targets other than `#fragment`, and drop `@import`. */
function cleanCss(value: string): string {
  return value
    .replace(/@import[^;]*;?/gi, '')
    .replace(/url\(\s*(['"]?)([\s\S]*?)\1\s*\)/gi, (whole, _quote, target: string) =>
      target.trim().startsWith('#') ? whole : 'none'
    )
    .replace(/\\/g, '')
}

const RASTER_DATA_URL = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i

/**
 * A private DOMPurify instance: the hooks below are global to the instance
 * they are registered on, and must not change how previews are sanitized.
 */
function getPurify(): ReturnType<typeof DOMPurify> {
  if (purify) return purify
  const instance = DOMPurify(window)

  instance.addHook('uponSanitizeElement', (node, data) => {
    const element = node as Element
    const tag = data.tagName
    // Animations could swap an href to something we would never allow.
    if (
      /^(?:set|animate|animatemotion|animatetransform|animatecolor)$/.test(tag) &&
      typeof element.getAttribute === 'function' &&
      /href/i.test(element.getAttribute('attributeName') || '')
    )
      element.parentNode?.removeChild(element)
  })

  instance.addHook('afterSanitizeAttributes', node => {
    const element = node as Element
    if (typeof element.getAttribute !== 'function' || !element.attributes) return
    const tag = element.localName?.toLowerCase()
    for (const name of ['href', 'xlink:href']) {
      const value = element.getAttribute(name)
      if (value === null) continue
      const trimmed = value.trim()
      if (tag === 'image' || tag === 'feimage') {
        if (!RASTER_DATA_URL.test(trimmed) && !trimmed.startsWith('#'))
          element.removeAttribute(name)
      } else if (!trimmed.startsWith('#')) {
        element.removeAttribute(name)
      }
    }
    // SVG 2 `href` needs no xlink namespace declaration in the serialized file.
    const legacy = element.getAttribute('xlink:href')
    if (legacy !== null) {
      element.removeAttribute('xlink:href')
      if (!element.hasAttribute('href')) element.setAttribute('href', legacy)
    }
    if ((tag === 'image' || tag === 'feimage') && !element.hasAttribute('href'))
      element.parentNode?.removeChild(element)
    for (const attribute of Array.from(element.attributes)) {
      if (/url\(|@import|\\/i.test(attribute.value)) {
        const cleaned = cleanCss(attribute.value)
        if (cleaned !== attribute.value) element.setAttribute(attribute.name, cleaned)
      }
    }
  })

  instance.addHook('afterSanitizeElements', node => {
    const element = node as Element
    if (element.nodeType === 1 && element.localName?.toLowerCase() === 'style') {
      element.textContent = cleanCss(element.textContent || '')
    }
  })

  purify = instance
  return instance
}

function parseLength(value: string | null): number | null {
  const match = /^\s*(\d*\.?\d+)\s*(px)?\s*$/i.exec(value || '')
  if (!match) return null
  const number = Number(match[1])
  return number > 0 && Number.isFinite(number) ? number : null
}

function trimNumber(value: number): string {
  return String(Math.round(value * 1000) / 1000)
}

/**
 * Give the root a usable intrinsic size inside `<img>`: width/height from the
 * viewBox, or a viewBox from width/height. Without both an `<img>` falls back
 * to 300×150 and scales unpredictably.
 */
function ensureIntrinsicSize(svg: Element): void {
  const box = (svg.getAttribute('viewBox') || '')
    .trim()
    .split(/[\s,]+/)
    .map(Number)
  const validBox = box.length === 4 && box.every(Number.isFinite) && box[2] > 0 && box[3] > 0
  let width = parseLength(svg.getAttribute('width'))
  let height = parseLength(svg.getAttribute('height'))
  // Percentages, ems and other relative units cannot size an image.
  if (
    svg.hasAttribute('width') &&
    width === null &&
    !/\d\s*(?:pt|pc|mm|cm|in)\s*$/i.test(svg.getAttribute('width')!)
  )
    svg.removeAttribute('width')
  if (
    svg.hasAttribute('height') &&
    height === null &&
    !/\d\s*(?:pt|pc|mm|cm|in)\s*$/i.test(svg.getAttribute('height')!)
  )
    svg.removeAttribute('height')
  if (validBox) {
    const [, , boxWidth, boxHeight] = box
    if (!svg.hasAttribute('width') && !svg.hasAttribute('height')) {
      width = boxWidth
      height = boxHeight
    } else if (!svg.hasAttribute('height') && width !== null) {
      height = (width * boxHeight) / boxWidth
    } else if (!svg.hasAttribute('width') && height !== null) {
      width = (height * boxWidth) / boxHeight
    }
  } else if (width !== null && height !== null) {
    svg.setAttribute('viewBox', `0 0 ${trimNumber(width)} ${trimNumber(height)}`)
  }
  if (!svg.hasAttribute('width')) svg.setAttribute('width', trimNumber(width ?? 300))
  if (!svg.hasAttribute('height')) svg.setAttribute('height', trimNumber(height ?? 150))
}

/**
 * Sanitize untrusted SVG text. Returns standalone SVG XML (with `xmlns` and an
 * intrinsic size), or null when the input is not a single SVG root, exceeds
 * `MAX_SVG_DIAGRAM_BYTES`, nothing drawable survives, or there is no DOM.
 * Never throws.
 */
export function sanitizeSvg(source: string): string | null {
  try {
    if (!canSanitizeSvg()) return null
    const text = String(source || '').trim()
    if (!text || byteLength(text) > MAX_SVG_DIAGRAM_BYTES || !isSvgDocument(text)) return null
    const fragment = getPurify().sanitize(stripPrologue(text), {
      USE_PROFILES: { svg: true, svgFilters: true },
      ADD_TAGS: ['use'],
      FORBID_TAGS: ['script', 'foreignobject', 'foreignObject', 'a', 'set', 'iframe'],
      ADD_FORBID_CONTENTS: ['foreignobject', 'foreignObject', 'script'],
      RETURN_DOM_FRAGMENT: true
    }) as DocumentFragment
    const svg = Array.from(fragment.childNodes).find(
      (node): node is Element =>
        node.nodeType === 1 &&
        (node as Element).localName === 'svg' &&
        (node as Element).namespaceURI === SVG_NS
    )
    if (!svg) return null
    const drawable = Array.from(svg.getElementsByTagName('*')).some(element =>
      DRAWABLE.has(element.localName.toLowerCase())
    )
    if (!drawable) return null
    ensureIntrinsicSize(svg)
    let xml = new XMLSerializer().serializeToString(svg)
    if (!/^<svg[^>]*\sxmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(xml))
      xml = xml.replace(/^<svg/, `<svg xmlns="${SVG_NS}"`)
    return xml
  } catch {
    return null
  }
}

/** UTF-8 safe base64 `data:image/svg+xml` URL for already sanitized SVG. */
export function svgDataUrl(svg: string): string {
  const bytes = new TextEncoder().encode(svg)
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return `data:image/svg+xml;base64,${btoa(binary)}`
}

/** Sanitize and convert in one step; null when the SVG cannot be shown safely. */
export function svgDiagramDataUrl(source: string): string | null {
  const svg = sanitizeSvg(source)
  return svg ? svgDataUrl(svg) : null
}
