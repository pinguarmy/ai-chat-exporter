// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { strFromU8, unzipSync } from 'fflate'
import {
  conversationToHtml,
  formatHtmlContent,
  generateArtifactsHtml
} from '../../../src/core/export-html'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import { buildArchive, sha256 } from '../../../src/core/export-archive'
import { preparePreviewMessage } from '../../../src/core/preview-message'
import { diagramFenceKey } from '../../../src/core/svg-diagram'
import { sanitizeSvg } from '../../../src/core/svg-sanitize'
import { artifactFileExtension } from '../../../src/core/artifact-files'
import type { Conversation, ExportOptions } from '../../../src/core/types'

const BOX =
  '<svg viewBox="0 0 320 120"><rect x="10" y="10" width="100" height="50" fill="#36c"/></svg>'
const BARE = `Here is the diagram:\n${BOX.replace('><rect', '>\n  <rect').replace('></svg>', '>\n</svg>')}\nDone.`
const FENCED = `Diagram:\n\`\`\`svg\n${BOX}\n\`\`\`\nDone.`

const options: ExportOptions = {
  format: 'pdf',
  includeMetadata: false,
  includeImages: true,
  includeCodeBlocks: true
}

function conversation(content: string, extra: Partial<Conversation> = {}): Conversation {
  return {
    id: 'c',
    platform: 'chatgpt',
    title: 'Diagrams',
    url: 'https://chatgpt.com/c/1',
    messages: [{ id: 'a', role: 'assistant', content, timestamp: 0 }],
    ...extra
  }
}

function figures(html: string): HTMLImageElement[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return Array.from(doc.querySelectorAll<HTMLImageElement>('figure.image.diagram img'))
}

describe('diagrams in PDF/preview HTML', () => {
  it('renders bare svg as a sanitized data: image figure, not escaped paragraphs', () => {
    const html = conversationToHtml(conversation(BARE), options)
    const images = figures(html)
    expect(images).toHaveLength(1)
    expect(images[0].getAttribute('src')).toMatch(/^data:image\/svg\+xml;base64,/)
    expect(images[0].getAttribute('alt')).toBe('Diagram')
    expect(images[0].closest('figure')!.getAttribute('data-pdf-block')).toBe('image')
    expect(html).not.toContain('&lt;svg')
    expect(html).not.toContain('<pre data-language="svg">')
  })

  it('renders a fenced svg as a figure without a duplicate code listing', () => {
    const html = formatHtmlContent(FENCED)
    expect(figures(html)).toHaveLength(1)
    expect(html).not.toContain('<pre')
    expect(html).toContain('Diagram:')
    expect(html).toContain('Done.')
  })

  it('keeps diagrams when code blocks are excluded, because diagrams are images', () => {
    const html = conversationToHtml(conversation(`${FENCED}\n\`\`\`js\nx()\n\`\`\``), {
      ...options,
      includeCodeBlocks: false
    })
    expect(figures(html)).toHaveLength(1)
    expect(html).not.toContain('x()')
  })

  it('falls back to a code block when images are excluded', () => {
    const bare = conversationToHtml(conversation(BARE), { ...options, includeImages: false })
    expect(figures(bare)).toHaveLength(0)
    expect(bare).toContain('<pre data-language="svg"><code>&lt;svg viewBox')
    const fenced = conversationToHtml(conversation(FENCED), { ...options, includeImages: false })
    expect(fenced).toContain('<pre data-language="svg">')
    const neither = conversationToHtml(conversation(BARE), {
      ...options,
      includeImages: false,
      includeCodeBlocks: false
    })
    expect(neither).not.toContain('svg')
    expect(neither).toContain('Done.')
  })

  it('shows the source as code when sanitization leaves nothing drawable', () => {
    const html = formatHtmlContent('```svg\n<svg><script>alert(1)</script></svg>\n```')
    expect(figures(html)).toHaveLength(0)
    expect(html).toContain('<pre data-language="svg"><code>&lt;svg&gt;&lt;script&gt;')
  })

  it('never passes active content into the data URL', () => {
    const html = formatHtmlContent(
      '<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script><rect width="1" height="1"/></svg>'
    )
    const src = figures(html)[0].getAttribute('src')!
    const svg = atob(src.split(',')[1])
    expect(svg).not.toMatch(/alert|onload|script/)
  })

  it('renders pre-rendered SVG for other fences through the same figure path', () => {
    const code = 'graph TD; A-->B'
    const renderedDiagrams = new Map([[diagramFenceKey('mermaid', code), BOX]])
    const content = `\`\`\`mermaid\n${code}\n\`\`\``
    expect(figures(formatHtmlContent(content, false, { renderedDiagrams }))).toHaveLength(1)
    expect(formatHtmlContent(content)).toContain('<pre data-language="mermaid">')
    const html = conversationToHtml(
      conversation(content),
      { ...options, includeCodeBlocks: false },
      { renderedDiagrams }
    )
    expect(figures(html)).toHaveLength(1)
  })

  it('renders diagrams in the preview with the same toggle semantics', () => {
    const message = conversation(BARE).messages[0]
    const prepared = preparePreviewMessage(message, {
      platform: 'chatgpt',
      includeImages: true,
      includeCodeBlocks: false
    })
    expect(figures(prepared.contentHtml)).toHaveLength(1)
    const noImages = preparePreviewMessage(message, { includeImages: false })
    expect(figures(noImages.contentHtml)).toHaveLength(0)
    expect(noImages.contentHtml).toContain('<pre data-language="svg">')
  })
})

describe('svg artifacts', () => {
  const artifactConversation = conversation('See artifact.', {
    platform: 'claude',
    artifacts: [
      { type: 'image', title: 'Logo', content: BOX, mimeType: 'image/svg+xml' },
      { type: 'code', title: 'Script', content: 'print(1)', language: 'python' }
    ]
  })

  it('renders an svg artifact as a figure followed by its code listing', () => {
    const html = generateArtifactsHtml(artifactConversation, { ...options, exportArtifacts: true })
    expect(figures(html)).toHaveLength(1)
    expect(html.indexOf('<figure')).toBeLessThan(html.indexOf('<pre'))
    expect(html).toContain('&lt;svg viewBox')
    const noImages = generateArtifactsHtml(artifactConversation, {
      ...options,
      includeImages: false,
      exportArtifacts: true
    })
    expect(figures(noImages)).toHaveLength(0)
  })

  it('maps artifacts to real file extensions', () => {
    expect(artifactFileExtension({ type: 'image', mimeType: 'image/svg+xml' })).toBe('svg')
    expect(artifactFileExtension({ type: 'code', language: 'svg' })).toBe('svg')
    expect(artifactFileExtension({ type: 'html' })).toBe('html')
    expect(artifactFileExtension({ type: 'document', mimeType: 'text/markdown' })).toBe('md')
    expect(artifactFileExtension({ type: 'code', mimeType: 'application/vnd.ant.mermaid' })).toBe(
      'mmd'
    )
    expect(artifactFileExtension({ type: 'code', language: 'Python' })).toBe('py')
    expect(artifactFileExtension({ type: 'code', language: 'typescript' })).toBe('ts')
    expect(artifactFileExtension({ type: 'code', language: 'brainfuck' })).toBe('txt')
    expect(artifactFileExtension({ type: 'document' })).toBe('txt')
  })
})

describe('diagrams in Markdown and archives', () => {
  const markdownOptions: ExportOptions = { ...options, format: 'markdown' }

  it('wraps bare svg in a fence and leaves fenced svg untouched', () => {
    const bare = conversationToMarkdown(conversation(BARE), markdownOptions)
    expect(bare).toContain('Here is the diagram:\n```svg\n<svg viewBox="0 0 320 120">')
    expect(bare).toContain('</svg>\n```\nDone.')
    const fenced = conversationToMarkdown(conversation(FENCED), markdownOptions)
    expect(fenced).toContain(FENCED)
    const noCode = conversationToMarkdown(conversation(FENCED), {
      ...markdownOptions,
      includeCodeBlocks: false
    })
    expect(noCode).toContain(FENCED)
  })

  it('writes sanitized diagram files, links them, and hashes them in the manifest', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const evil = '<svg viewBox="0 0 10 10" onload="alert(1)"><rect width="5" height="5"/></svg>'
    const archive = await buildArchive(
      conversation(`${BARE}\n\n\`\`\`svg\n${evil}\n\`\`\``, {
        artifacts: [
          { type: 'image', title: 'Logo', content: BOX, mimeType: 'image/svg+xml' },
          { type: 'code', title: 'Script', content: 'print(1)', language: 'python' },
          { type: 'image', title: 'Broken', content: '<svg>', mimeType: 'image/svg+xml' }
        ]
      }),
      { ...markdownOptions, exportArtifacts: true },
      'test',
      1000,
      { sanitizeSvg }
    )
    const files = unzipSync(archive.bytes)
    const markdown = strFromU8(files['conversation.md'])
    expect(markdown).toContain(
      '![Diagram](assets/diagram-1.svg)\n\n```svg\n<svg viewBox="0 0 320 120">'
    )
    expect(markdown).toContain('![Diagram](assets/diagram-2.svg)\n\n```svg\n' + evil)
    const first = strFromU8(files['assets/diagram-1.svg'])
    expect(first).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    expect(strFromU8(files['assets/diagram-2.svg'])).not.toContain('onload')
    expect(files['assets/1-Logo.svg']).toBeDefined()
    expect(strFromU8(files['assets/1-Logo.svg'])).toContain('xmlns=')
    expect(files['assets/2-Script.py']).toBeDefined()
    expect(strFromU8(files['assets/3-Broken.txt'])).toBe('<svg>')
    for (const path of ['assets/diagram-1.svg', 'assets/diagram-2.svg', 'assets/1-Logo.svg']) {
      const entry = archive.manifest.files.find(file => file.path === path)!
      expect(entry.sha256).toBe(await sha256(files[path]))
    }
  })
})
