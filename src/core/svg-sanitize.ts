/**
 * Sanitization of untrusted SVG diagrams (DOMPurify). Extension pages only:
 * keep this module out of the background worker and content scripts, which
 * import the pure detection helpers from `svg-diagram.ts` instead.
 */
import DOMPurify from 'dompurify'
import {
  MAX_SVG_DIAGRAM_BYTES,
  SVG_NS,
  byteLength,
  isSvgDocument,
  stripPrologue
} from './svg-diagram'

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
