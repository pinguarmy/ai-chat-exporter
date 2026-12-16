// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { conversationToHtml, generateArtifactsHtml } from '../../../src/core/export-html'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import { preparePreviewMessage } from '../../../src/core/preview-message'
import {
  MAX_MERMAID_DIAGRAMS_PER_CONVERSATION,
  MAX_MERMAID_SOURCE_LENGTH,
  collectMermaidFences,
  collectMermaidSources,
  isMermaidArtifact,
  prerenderMermaidDiagrams,
  renderMermaidSources,
  type MermaidRenderer
} from '../../../src/core/mermaid-diagram'
import { diagramFenceKey } from '../../../src/core/svg-diagram'
import type { Conversation, ExportOptions } from '../../../src/core/types'

const FLOW = 'flowchart TD\n  A[Start] --> B[Done]'
const FENCED = `Here is the flow:\n\n\`\`\`mermaid\n${FLOW}\n\`\`\`\n\nThat is all.`
/** What a renderer returns: plain SVG text with a drawable shape and a label. */
const RENDERED_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100"><rect width="80" height="40"/><text x="10" y="20">Start</text></svg>'

const options: ExportOptions = {
  format: 'pdf',
  includeMetadata: false,
  includeImages: true,
  includeCodeBlocks: true,
  exportArtifacts: true
}

function conversation(content: string, extra: Partial<Conversation> = {}): Conversation {
  return {
    id: 'c',
    platform: 'chatgpt',
    title: 'Mermaid',
    url: 'https://chatgpt.com/c/1',
    messages: [
      { id: 'u', role: 'user', content: 'Draw it', timestamp: 0 },
      { id: 'a', role: 'assistant', content, timestamp: 0 }
    ],
    ...extra
  }
}

function figures(html: string): HTMLImageElement[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return Array.from(doc.querySelectorAll<HTMLImageElement>('figure.image.diagram img'))
}

const okRenderer: MermaidRenderer = async () => RENDERED_SVG

describe('collecting mermaid sources', () => {
  it('finds mermaid fences with their HTML lookup keys and ignores other fences', () => {
    const content = [
      FENCED,
      '~~~Mermaid\nsequenceDiagram\n  A->>B: hi\n~~~',
      '```js\nconst mermaid = 1\n```',
      '```mermaidx\nnot a diagram\n```'
    ].join('\n\n')
    const sources = collectMermaidFences(content)
    expect(sources.map(source => source.code)).toEqual([FLOW, 'sequenceDiagram\n  A->>B: hi'])
    expect(sources[0].key).toBe(diagramFenceKey('mermaid', FLOW))
    expect(sources[1].key).toBe(diagramFenceKey('Mermaid', 'sequenceDiagram\n  A->>B: hi'))
    expect(collectMermaidFences('no diagrams here')).toEqual([])
  })

  it('returns nothing when images are off', () => {
    expect(collectMermaidSources(conversation(FENCED), options)).toHaveLength(1)
    expect(
      collectMermaidSources(conversation(FENCED), { ...options, includeImages: false })
    ).toEqual([])
  })

  it('deduplicates identical diagrams and enforces the size and count limits', () => {
    const huge = `flowchart TD\n${'  A --> B\n'.repeat(MAX_MERMAID_SOURCE_LENGTH / 10 + 1)}`
    const many = Array.from(
      { length: MAX_MERMAID_DIAGRAMS_PER_CONVERSATION + 5 },
      (_, index) => `\`\`\`mermaid\nflowchart TD\n  N${index} --> M\n\`\`\``
    ).join('\n\n')
    const sources = collectMermaidSources(
      conversation(`${FENCED}\n\n${FENCED}\n\n\`\`\`mermaid\n${huge}\n\`\`\`\n\n${many}`),
      options
    )
    expect(sources).toHaveLength(MAX_MERMAID_DIAGRAMS_PER_CONVERSATION)
    expect(sources[0].code).toBe(FLOW)
    expect(sources.some(source => source.code.length > MAX_MERMAID_SOURCE_LENGTH)).toBe(false)
    expect(new Set(sources.map(source => source.key)).size).toBe(sources.length)
  })

  it('includes Claude mermaid artifacts only when artifacts are exported', () => {
    const conv = conversation('See the artifact.', {
      platform: 'claude',
      artifacts: [
        { type: 'code', title: 'Flow', content: FLOW, language: 'mermaid' },
        {
          type: 'code',
          title: 'Seq',
          content: 'sequenceDiagram\n  A->>B: hi',
          mimeType: 'application/vnd.ant.mermaid'
        },
        { type: 'code', title: 'Code', content: 'print(1)', language: 'python' }
      ]
    })
    expect(collectMermaidSources(conv, options).map(source => source.key)).toEqual([
      diagramFenceKey('mermaid', FLOW),
      diagramFenceKey('mermaid', 'sequenceDiagram\n  A->>B: hi')
    ])
    expect(collectMermaidSources(conv, { ...options, exportArtifacts: false })).toEqual([])
    expect(isMermaidArtifact({ language: 'Mermaid' })).toBe(true)
    expect(isMermaidArtifact({ mimeType: 'application/vnd.ant.mermaid' })).toBe(true)
    expect(isMermaidArtifact({ language: 'python' })).toBe(false)
  })
})

describe('rendering mermaid sources', () => {
  const sources = [
    { key: 'one', code: 'flowchart TD\n  A --> B' },
    { key: 'two', code: 'not mermaid' },
    { key: 'three', code: 'flowchart TD\n  C --> D' }
  ]

  it('renders sequentially and leaves failed diagrams out of the map', async () => {
    let active = 0
    let maxActive = 0
    const render: MermaidRenderer = async code => {
      active++
      maxActive = Math.max(maxActive, active)
      await new Promise(resolve => setTimeout(resolve, 5))
      active--
      if (code === 'not mermaid') throw new Error('Parse error')
      return RENDERED_SVG
    }
    const rendered = await renderMermaidSources(sources, render)
    expect([...rendered.keys()]).toEqual(['one', 'three'])
    expect(maxActive).toBe(1)
  })

  it('treats a slow render as failed and continues with the next diagram', async () => {
    const render: MermaidRenderer = code =>
      code.includes('A --> B')
        ? new Promise(resolve => setTimeout(() => resolve(RENDERED_SVG), 200))
        : Promise.resolve(RENDERED_SVG)
    const rendered = await renderMermaidSources(sources, render, { timeoutMs: 20 })
    expect([...rendered.keys()]).toEqual(['two', 'three'])
  })

  it('ignores results that are not SVG and stops when cancelled', async () => {
    const notSvg = await renderMermaidSources(sources, async () => 'Syntax error in text')
    expect(notSvg.size).toBe(0)
    const controller = new AbortController()
    const render = vi.fn(async () => {
      controller.abort()
      return RENDERED_SVG
    })
    const cancelled = await renderMermaidSources(sources, render, { signal: controller.signal })
    expect(render).toHaveBeenCalledTimes(1)
    expect(cancelled.size).toBe(1)
  })

  it('never loads the renderer for a conversation without mermaid', async () => {
    const load = vi.fn(async () => okRenderer)
    expect(await prerenderMermaidDiagrams(conversation('Just text'), options, load)).toBeUndefined()
    expect(
      await prerenderMermaidDiagrams(
        conversation(FENCED),
        { ...options, includeImages: false },
        load
      )
    ).toBeUndefined()
    expect(load).not.toHaveBeenCalled()
  })

  it('keeps every diagram as code when the renderer cannot be loaded', async () => {
    const rendered = await prerenderMermaidDiagrams(conversation(FENCED), options, async () => {
      throw new Error('chunk load failed')
    })
    expect(rendered).toBeUndefined()
  })
})

describe('mermaid diagrams in PDF/preview HTML', () => {
  async function rendered(conv: Conversation, opts: ExportOptions = options) {
    return prerenderMermaidDiagrams(conv, opts, async () => okRenderer)
  }

  it('shows a rendered fence as a sanitized figure instead of a code listing', async () => {
    const conv = conversation(FENCED)
    const html = conversationToHtml(conv, options, { renderedDiagrams: await rendered(conv) })
    const images = figures(html)
    expect(images).toHaveLength(1)
    expect(images[0].getAttribute('src')).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(html).not.toContain('data-language="mermaid"')
  })

  it('keeps a fence that failed to render as a readable code listing', async () => {
    const conv = conversation(FENCED)
    const failed = await prerenderMermaidDiagrams(conv, options, async () => async () => {
      throw new Error('Parse error')
    })
    const html = conversationToHtml(conv, options, { renderedDiagrams: failed })
    expect(figures(html)).toHaveLength(0)
    expect(html).toContain('<pre data-language="mermaid"><code>flowchart TD')
  })

  it('keeps the code listing with images off even if a map is passed', async () => {
    const conv = conversation(FENCED)
    const map = new Map([[diagramFenceKey('mermaid', FLOW), RENDERED_SVG]])
    const html = conversationToHtml(
      conv,
      { ...options, includeImages: false },
      { renderedDiagrams: map }
    )
    expect(figures(html)).toHaveLength(0)
    expect(html).toContain('data-language="mermaid"')
  })

  it('keeps rendered diagrams when code blocks are off', async () => {
    const conv = conversation(FENCED)
    const opts = { ...options, includeCodeBlocks: false }
    const html = conversationToHtml(conv, opts, { renderedDiagrams: await rendered(conv, opts) })
    expect(figures(html)).toHaveLength(1)
  })

  it('falls back to code when the rendered SVG does not survive sanitization', () => {
    const map = new Map([
      [diagramFenceKey('mermaid', FLOW), '<svg><script>alert(1)</script></svg>']
    ])
    const html = conversationToHtml(conversation(FENCED), options, { renderedDiagrams: map })
    expect(figures(html)).toHaveLength(0)
    expect(html).toContain('data-language="mermaid"')
  })

  it('matches keys of share-redacted conversations', async () => {
    const conv = conversation(FENCED)
    const opts = { ...options, safeShare: true }
    const html = conversationToHtml(conv, opts, { renderedDiagrams: await rendered(conv, opts) })
    expect(figures(html)).toHaveLength(1)
  })

  it('shows a picture above the source of a Claude mermaid artifact', async () => {
    const conv = conversation('See the artifact.', {
      platform: 'claude',
      artifacts: [{ type: 'code', title: 'Flow', content: FLOW, language: 'mermaid' }]
    })
    const html = generateArtifactsHtml(conv, options, { renderedDiagrams: await rendered(conv) })
    expect(figures(html)).toHaveLength(1)
    expect(html.indexOf('<figure')).toBeLessThan(html.indexOf('<pre data-language="mermaid"'))
    expect(figures(generateArtifactsHtml(conv, options))).toHaveLength(0)
    expect(
      figures(
        generateArtifactsHtml(
          conv,
          { ...options, includeImages: false },
          { renderedDiagrams: await rendered(conv) }
        )
      )
    ).toHaveLength(0)
  })

  it('renders the preview message through the same map', async () => {
    const conv = conversation(FENCED)
    const map = await rendered(conv)
    const prepared = preparePreviewMessage(conv.messages[1], {
      platform: 'chatgpt',
      includeImages: true,
      renderedDiagrams: map
    })
    expect(figures(prepared.contentHtml)).toHaveLength(1)
    const plain = preparePreviewMessage(conv.messages[1], { platform: 'chatgpt' })
    expect(plain.contentHtml).toContain('data-language="mermaid"')
  })

  it('leaves Markdown export untouched', () => {
    const markdown = conversationToMarkdown(conversation(FENCED), {
      ...options,
      format: 'markdown'
    })
    expect(markdown).toContain(`\`\`\`mermaid\n${FLOW}\n\`\`\``)
    expect(markdown).not.toContain('![Diagram]')
  })
})
