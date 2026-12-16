/**
 * Mermaid diagrams in rendered exports (PDF and the preview page).
 *
 * Providers deliver Mermaid as plain text: a ```mermaid fence in a message, or
 * a Claude artifact with `language: 'mermaid'`. This module finds those sources
 * and turns them into a `RenderedDiagrams` map (see svg-diagram.ts) through an
 * injected renderer, so the HTML renderer shows them as sanitized SVG pictures.
 *
 * Everything here is pure string work plus bounded, sequential orchestration;
 * the renderer that needs a DOM with layout and loads the Mermaid library lives
 * in mermaid-render.ts and is only imported when a source was found. Markdown
 * export never uses this: Markdown viewers render mermaid fences themselves.
 *
 * Failure is always "keep the source": a fence whose rendering fails, times
 * out or is over the limits is absent from the map and stays a code listing.
 */
import { collectInlineArtifacts } from './export-assets'
import { stripProviderArtifacts } from './dom-utils'
import { splitFencedCode } from './markdown-fence'
import { renderCitationContent } from './message-references'
import { prepareShareCopy } from './share-copy'
import { diagramFenceKey, type RenderedDiagrams } from './svg-diagram'
import type { Conversation, ConversationArtifact, ExportOptions } from './types'

/** Larger sources stay code (Mermaid's own default `maxTextSize` is 50 000). */
export const MAX_MERMAID_SOURCE_LENGTH = 20_000
/** At most this many distinct diagrams are rendered per conversation. */
export const MAX_MERMAID_DIAGRAMS_PER_CONVERSATION = 24
/** Per-diagram time budget; a slower diagram stays a code listing. */
export const MERMAID_RENDER_TIMEOUT_MS = 8_000

export const MERMAID_ARTIFACT_MIME_TYPE = 'application/vnd.ant.mermaid'

/** One diagram to render, with the key the HTML renderer will look up. */
export interface MermaidSource {
  key: string
  code: string
}

/** Renders one Mermaid source to SVG text; rejects on any failure. */
export type MermaidRenderer = (code: string, signal?: AbortSignal) => Promise<string>

/** Fence language (first word of the info string, as export-html reads it). */
function fenceLanguage(info: string): string {
  return /^\w*/.exec(info.trim())?.[0] ?? ''
}

export function isMermaidFence(info: string): boolean {
  return fenceLanguage(info).toLowerCase() === 'mermaid'
}

export function isMermaidArtifact(
  artifact: Pick<ConversationArtifact, 'language' | 'mimeType'>
): boolean {
  return (
    /^mermaid$/i.test(artifact.language || '') ||
    (artifact.mimeType || '').toLowerCase().startsWith(MERMAID_ARTIFACT_MIME_TYPE)
  )
}

/** Mermaid sources of a message body, in order (fence language kept as written). */
export function collectMermaidFences(content: string): MermaidSource[] {
  if (!/mermaid/i.test(content)) return []
  const sources: MermaidSource[] = []
  for (const part of splitFencedCode(content)) {
    if (part.type !== 'code' || !isMermaidFence(part.info)) continue
    sources.push({ key: diagramFenceKey(fenceLanguage(part.info), part.code), code: part.code })
  }
  return sources
}

/**
 * Mermaid sources the HTML export of `conversation` would show, deduplicated
 * by key and limited in size and number. Returns [] when diagrams are off
 * (`includeImages: false`), so callers never load the renderer in that case.
 * The conversation is read exactly as conversationToHtml reads it (share
 * redaction, citation rendering), so the keys match its fences.
 */
export function collectMermaidSources(
  conversation: Conversation,
  options: ExportOptions
): MermaidSource[] {
  if (options.includeImages === false) return []
  const source = options.safeShare
    ? prepareShareCopy(conversation, options.referenceExportMode)
    : conversation
  const candidates: MermaidSource[] = []
  for (const message of source.messages) {
    candidates.push(
      ...collectMermaidFences(
        stripProviderArtifacts(renderCitationContent(message, options.referenceExportMode))
      )
    )
  }
  if (options.exportArtifacts) {
    for (const artifact of collectInlineArtifacts(source, options)) {
      if (artifact.content && isMermaidArtifact(artifact))
        candidates.push({
          key: diagramFenceKey('mermaid', artifact.content),
          code: artifact.content
        })
    }
  }
  const seen = new Set<string>()
  const sources: MermaidSource[] = []
  for (const candidate of candidates) {
    if (seen.has(candidate.key)) continue
    seen.add(candidate.key)
    const code = candidate.code.trim()
    if (!code || code.length > MAX_MERMAID_SOURCE_LENGTH) continue
    sources.push({ key: candidate.key, code })
    if (sources.length >= MAX_MERMAID_DIAGRAMS_PER_CONVERSATION) break
  }
  return sources
}

function withTimeout<T>(work: Promise<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Mermaid render timed out')), timeoutMs)
    work.then(
      value => {
        clearTimeout(timer)
        resolve(value)
      },
      error => {
        clearTimeout(timer)
        reject(error)
      }
    )
  })
}

/**
 * Render sources one at a time. A failure, timeout or empty result leaves that
 * key out of the map; this never rejects except on cancellation (`signal`).
 */
export async function renderMermaidSources(
  sources: readonly MermaidSource[],
  render: MermaidRenderer,
  options: { signal?: AbortSignal; timeoutMs?: number } = {}
): Promise<Map<string, string>> {
  const rendered = new Map<string, string>()
  for (const source of sources) {
    if (options.signal?.aborted) break
    try {
      const svg = await withTimeout(
        render(source.code, options.signal),
        options.timeoutMs ?? MERMAID_RENDER_TIMEOUT_MS
      )
      if (typeof svg === 'string' && /<svg[\s>]/i.test(svg)) rendered.set(source.key, svg)
    } catch {
      // Keep the code listing. The source is user content, so it is not logged.
    }
  }
  return rendered
}

/**
 * Pre-render every Mermaid diagram `conversation` shows with `options`, or
 * return undefined when there is none. `loadRenderer` is only called when a
 * source exists, so a conversation without Mermaid never loads the library;
 * a renderer that cannot be loaded leaves every diagram as code.
 */
export async function prerenderMermaidDiagrams(
  conversation: Conversation,
  options: ExportOptions,
  loadRenderer: () => Promise<MermaidRenderer>,
  signal?: AbortSignal
): Promise<RenderedDiagrams | undefined> {
  const sources = collectMermaidSources(conversation, options)
  if (sources.length === 0) return undefined
  let render: MermaidRenderer
  try {
    render = await loadRenderer()
  } catch {
    return undefined
  }
  const rendered = await renderMermaidSources(sources, render, { signal })
  return rendered.size ? rendered : undefined
}
