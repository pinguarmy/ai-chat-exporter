/**
 * SVG diagrams in assistant Markdown.
 *
 * Providers (ChatGPT in particular) answer "draw a diagram" with SVG *text*:
 * either a fenced ```svg block or bare `<svg …>…</svg>` markup in the prose.
 * Their own UI shows a picture; our exporters showed escaped markup. This
 * module is the single place that
 *
 *  - detects diagram blocks (`isDiagramFence`, `fenceBareSvgBlocks`),
 *  - links archive diagram files (`linkDiagramAssets`);
 *
 * `svg-sanitize.ts` sanitizes untrusted SVG (`sanitizeSvg`) and turns the
 * result into a `data:image/svg+xml` URL (`svgDataUrl`).
 *
 * Rendering always goes through `<img src="data:…">`: an SVG loaded as an
 * image never runs script and never fetches external resources, so the
 * sanitizer is defense in depth rather than the only barrier. A data: URL
 * (not blob:) keeps canvas rasterization untainted for PDF export.
 *
 * Detection and fencing are pure string work and live here, so the background
 * worker can import this module without a DOM library. Sanitization lives in
 * `svg-sanitize.ts` (DOMPurify) and is used by extension pages only; where no
 * sanitizer is available callers keep the SVG as source. Unsanitized SVG is
 * never rendered or written as an `.svg` file.
 *
 * Pre-rendered diagrams (seam for a later Mermaid renderer): a caller that
 * renders a fence to SVG ahead of time passes a `RenderedDiagrams` map keyed by
 * `diagramFenceKey(lang, code)`; the HTML renderer then shows that SVG through
 * the same sanitize → figure path instead of the code listing.
 */
/** Larger SVG text is left as source: it is not a diagram worth inlining. */
export const MAX_SVG_DIAGRAM_BYTES = 512 * 1024

/**
 * SVG markup rendered ahead of time for specific fences, keyed by
 * `diagramFenceKey(lang, code)`. Values are untrusted SVG; they are sanitized
 * like any other diagram before use.
 */
export type RenderedDiagrams = ReadonlyMap<string, string>

export const SVG_NS = 'http://www.w3.org/2000/svg'
const FENCE_LINE = /^[ \t]*(`{3,}|~{3,})([^\r\n]*?)[ \t]*\r?$/
/** XML declaration, comments and doctype allowed before the root element. */
const PROLOGUE =
  /^(?:<\?xml[^>]*\?>\s*)?(?:<!--[\s\S]*?-->\s*)*(?:<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>\s*)?(?:<!--[\s\S]*?-->\s*)*/i
const SVG_OPEN = /^<svg(?=[\s/>])/i
/** Key of a fence in a `RenderedDiagrams` map. */
export function diagramFenceKey(lang: string, code: string): string {
  return `${lang.trim().toLowerCase()}\n${code.trim()}`
}

export function byteLength(value: string): number {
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
export function stripPrologue(source: string): string {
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
