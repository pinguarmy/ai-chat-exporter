/**
 * Mermaid → SVG in an extension page (PDF export and the preview tab).
 *
 * The Mermaid library is large, so it is never imported statically: the first
 * call to `loadMermaidRenderer()` loads it as its own chunk, later calls reuse
 * the same module (bulk PDF runs render many conversations in one popup).
 * Callers reach this module only after mermaid-diagram.ts found a source.
 *
 * Mermaid measures text, so it needs a real DOM with layout. Each diagram is
 * laid out in its own hidden, off-screen host that is removed afterwards, so
 * repeated exports do not accumulate nodes. The SVG text returned here is
 * untrusted like any provider SVG and is sanitized by svg-diagram.ts before it
 * is shown.
 */
import type { MermaidConfig } from 'mermaid'
import type { MermaidRenderer } from './mermaid-diagram'
import { MAX_MERMAID_SOURCE_LENGTH } from './mermaid-diagram'

type MermaidApi = (typeof import('mermaid'))['default']

/**
 * Fixed rendering settings. Labels must be SVG `<text>`: HTML labels become
 * `<foreignObject>`, which the SVG sanitizer removes and canvas rasterization
 * cannot paint. `secure` keeps diagram directives from changing them.
 */
export const MERMAID_CONFIG: MermaidConfig = {
  startOnLoad: false,
  securityLevel: 'strict',
  theme: 'neutral',
  htmlLabels: false,
  flowchart: { htmlLabels: false },
  deterministicIds: true,
  deterministicIDSeed: 'ai-chat-exporter',
  suppressErrorRendering: true,
  maxTextSize: MAX_MERMAID_SOURCE_LENGTH,
  maxEdges: 500,
  logLevel: 'fatal',
  secure: [
    'secure',
    'securityLevel',
    'startOnLoad',
    'maxTextSize',
    'maxEdges',
    'suppressErrorRendering',
    'htmlLabels',
    'theme',
    'themeCSS',
    'deterministicIds',
    'deterministicIDSeed'
  ]
}

const SVG_NS = 'http://www.w3.org/2000/svg'

let mermaidModule: Promise<MermaidApi> | null = null
let renderCount = 0

function loadMermaid(): Promise<MermaidApi> {
  if (!mermaidModule) {
    mermaidModule = import('mermaid').then(module => {
      const mermaid = module.default
      mermaid.initialize(MERMAID_CONFIG)
      return mermaid
    })
    // A failed chunk load may succeed later (for example after an update).
    mermaidModule.catch(() => {
      mermaidModule = null
    })
  }
  return mermaidModule
}

/**
 * Replace `<foreignObject>` labels that a diagram type still produced (or a
 * directive re-enabled) with plain SVG `<text>` at the same place, so their
 * words survive sanitization. Returns the serialized SVG.
 */
export function foreignObjectLabelsToText(svgSource: string): string {
  if (!/<foreignObject/i.test(svgSource)) return svgSource
  const doc = new DOMParser().parseFromString(svgSource, 'image/svg+xml')
  if (doc.getElementsByTagName('parsererror').length) return svgSource
  for (const foreign of Array.from(doc.getElementsByTagNameNS(SVG_NS, 'foreignObject'))) {
    const text = (foreign.textContent || '').replace(/\s+/g, ' ').trim()
    const width = Number(foreign.getAttribute('width')) || 0
    const height = Number(foreign.getAttribute('height')) || 0
    const x = Number(foreign.getAttribute('x')) || 0
    const y = Number(foreign.getAttribute('y')) || 0
    if (!text) {
      foreign.remove()
      continue
    }
    const label = doc.createElementNS(SVG_NS, 'text')
    label.setAttribute('x', String(x + width / 2))
    label.setAttribute('y', String(y + height / 2))
    label.setAttribute('text-anchor', 'middle')
    label.setAttribute('dominant-baseline', 'central')
    label.textContent = text
    foreign.replaceWith(label)
  }
  return new XMLSerializer().serializeToString(doc.documentElement)
}

async function renderOne(mermaid: MermaidApi, code: string): Promise<string> {
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  // Laid out (getBBox needs it) but invisible and outside the viewport.
  host.style.cssText =
    'position:absolute;left:-20000px;top:0;width:1200px;visibility:hidden;pointer-events:none;contain:layout style'
  document.body.appendChild(host)
  try {
    const { svg } = await mermaid.render(`ace-mermaid-${++renderCount}`, code, host)
    return foreignObjectLabelsToText(svg)
  } finally {
    host.remove()
  }
}

/** Load Mermaid once and return a renderer for mermaid-diagram.ts. */
export async function loadMermaidRenderer(): Promise<MermaidRenderer> {
  const mermaid = await loadMermaid()
  return code => renderOne(mermaid, code)
}
