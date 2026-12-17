/**
 * Static SVG output for `<svg>` components of ChatGPT Intelligent UI markup.
 *
 * Every expression is evaluated once with the exported state, and the result
 * is a self-contained, single-line SVG document: `xmlns` added, React-style
 * camelCase presentation attributes converted to SVG names, only allowlisted
 * elements and attributes kept, event handlers, classes and style objects
 * dropped, text and attribute values escaped. NaN/Infinity anywhere fail the
 * render. Downstream it is a normal ```svg diagram fence (`svg-diagram.ts`),
 * sanitized again before display.
 */
import { DilError, type Env, type Evaluator, type Value } from './dil-expression'
import type { ElementNode, MarkupNode } from './dil-markup'
import { MAX_SVG_DIAGRAM_BYTES, SVG_NS, byteLength } from './svg-diagram'

export interface SvgContext {
  ev: Evaluator
  /** Expand `{#if}`/`{#each}` and interpolations into atoms in scope. */
  expand(children: MarkupNode[], env: Env): SvgAtom[]
  attr(node: ElementNode, name: string, env: Env): Value
}

export type SvgAtom =
  { t: 'raw'; s: string } | { t: 'val'; s: string } | { t: 'el'; node: ElementNode; env: Env }

const ELEMENTS = new Set([
  'svg',
  'g',
  'line',
  'rect',
  'circle',
  'ellipse',
  'path',
  'polygon',
  'polyline',
  'text',
  'tspan',
  'title',
  'desc',
  'defs',
  'linearGradient',
  'radialGradient',
  'stop',
  'marker',
  'clipPath',
  'mask',
  'pattern'
])
const TEXT_ELEMENTS = new Set(['text', 'tspan', 'title', 'desc'])

/** SVG attributes whose real names are camelCase. */
const CAMEL_ATTRIBUTES = new Set([
  'viewBox',
  'preserveAspectRatio',
  'gradientUnits',
  'gradientTransform',
  'patternUnits',
  'patternContentUnits',
  'patternTransform',
  'markerUnits',
  'markerWidth',
  'markerHeight',
  'refX',
  'refY',
  'clipPathUnits',
  'maskUnits',
  'maskContentUnits',
  'pathLength',
  'textLength',
  'lengthAdjust',
  'spreadMethod',
  'startOffset'
])

const ATTRIBUTES = new Set([
  ...CAMEL_ATTRIBUTES,
  'id',
  'x',
  'y',
  'x1',
  'y1',
  'x2',
  'y2',
  'cx',
  'cy',
  'r',
  'rx',
  'ry',
  'fx',
  'fy',
  'dx',
  'dy',
  'width',
  'height',
  'd',
  'points',
  'transform',
  'offset',
  'orient',
  'rotate',
  'fill',
  'fill-opacity',
  'fill-rule',
  'stroke',
  'stroke-width',
  'stroke-opacity',
  'stroke-dasharray',
  'stroke-dashoffset',
  'stroke-linecap',
  'stroke-linejoin',
  'stroke-miterlimit',
  'opacity',
  'color',
  'stop-color',
  'stop-opacity',
  'font-size',
  'font-family',
  'font-weight',
  'font-style',
  'font-variant',
  'text-anchor',
  'text-decoration',
  'dominant-baseline',
  'alignment-baseline',
  'baseline-shift',
  'letter-spacing',
  'word-spacing',
  'visibility',
  'display',
  'vector-effect',
  'shape-rendering',
  'paint-order',
  'clip-path',
  'clip-rule',
  'mask',
  'marker-start',
  'marker-mid',
  'marker-end'
])

const MAX_ELEMENTS = 20_000

function attributeName(name: string): string {
  if (CAMEL_ATTRIBUTES.has(name)) return name
  return name.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`)
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/`/g, '&#96;')
}

function cleanText(value: string): string {
  // Control characters are not allowed in XML 1.0.
  // eslint-disable-next-line no-control-regex
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

function attributeValue(value: Value, name: string): string | null {
  let text: string
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new DilError('Non-finite SVG number')
    text = String(value)
  } else if (typeof value === 'string') text = value
  else return null
  if (/(?:NaN|Infinity)(?![a-z])/.test(text)) throw new DilError('Non-finite SVG number')
  text = cleanText(text).replace(/\s+/g, ' ')
  // References may point only into the same document.
  if (/url\s*\(/i.test(text) && !/^url\(#[\w-]+\)$/.test(text.trim())) return null
  if (name === 'id' && !/^[A-Za-z][\w-]*$/.test(text)) return null
  return text
}

/** A unitless or px size, as SVG width/height accept for an intrinsic size. */
function isAbsoluteLength(value: string): boolean {
  return /^\d+(?:\.\d+)?(?:px)?$/.test(value.trim())
}

/** Render one `<svg>` component to a single-line SVG document. */
export function renderDilSvg(root: ElementNode, env: Env, ctx: SvgContext): string {
  let count = 0
  const element = (node: ElementNode, scope: Env, isRoot: boolean): string => {
    if (++count > MAX_ELEMENTS) throw new DilError('SVG too large')
    if (!ELEMENTS.has(node.name) || (!isRoot && node.name === 'svg')) return ''
    const attrs = new Map<string, string>()
    for (const [rawName, raw] of node.attrs) {
      if (raw.k === 'handler' || raw.k === 'bool' || /^on/i.test(rawName)) continue
      if (['className', 'class', 'style', 'key', 'ref', 'xmlns'].includes(rawName)) continue
      const name = attributeName(rawName)
      if (!ATTRIBUTES.has(name)) continue
      const value = attributeValue(ctx.attr(node, rawName, scope), name)
      if (value !== null) attrs.set(name, value)
    }
    if (isRoot) {
      const viewBox = attrs
        .get('viewBox')
        ?.trim()
        .split(/[\s,]+/)
      for (const key of ['width', 'height'] as const) {
        const value = attrs.get(key)
        if (value !== undefined && !isAbsoluteLength(value)) attrs.delete(key)
      }
      // `width="100%"` has no intrinsic size in an <img>; use the viewBox size.
      if (viewBox?.length === 4 && viewBox.every(part => Number.isFinite(Number(part)))) {
        if (!attrs.has('width') && !attrs.has('height')) {
          attrs.set('width', viewBox[2])
          attrs.set('height', viewBox[3])
        }
      }
    }
    let inner = ''
    const isText = TEXT_ELEMENTS.has(node.name)
    let text = ''
    const flushText = () => {
      if (!isText) {
        text = ''
        return
      }
      inner += escapeXml(cleanText(text))
      text = ''
    }
    for (const atom of ctx.expand(node.children, scope)) {
      if (atom.t === 'el') {
        flushText()
        inner += element(atom.node, atom.env, false)
      } else text += atom.s
      if (inner.length > MAX_SVG_DIAGRAM_BYTES) throw new DilError('SVG too large')
    }
    flushText()
    if (isText) inner = inner.replace(/\s+/g, ' ').trim()
    const attributeText = [
      ...(isRoot ? [`xmlns="${SVG_NS}"`] : []),
      ...[...attrs].map(([name, value]) => `${name}="${escapeXml(value)}"`)
    ].join(' ')
    const open = `<${node.name}${attributeText ? ` ${attributeText}` : ''}`
    return inner ? `${open}>${inner}</${node.name}>` : `${open}/>`
  }
  const svg = element(root, env, true)
  if (byteLength(svg) > MAX_SVG_DIAGRAM_BYTES) throw new DilError('SVG too large')
  return svg
}
