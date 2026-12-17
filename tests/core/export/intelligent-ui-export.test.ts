// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { webcrypto } from 'node:crypto'
import { strFromU8, unzipSync } from 'fflate'
import { describe, expect, it, vi } from 'vitest'
import { renderDilMarkdown } from '../../../src/core/dil-render'
import { conversationToHtml } from '../../../src/core/export-html'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import { buildArchive } from '../../../src/core/export-archive'
import { prepareShareCopy } from '../../../src/core/share-copy'
import { sanitizeSvg } from '../../../src/core/svg-sanitize'
import type { Conversation, ExportOptions } from '../../../src/core/types'

// SYNTHETIC fixture: same constructs as one real Intelligent UI reply, invented content.
const FIXTURE = join(process.cwd(), 'tests/fixtures/chatgpt-intelligent-ui')
const parts = readFileSync(join(FIXTURE, 'synthetic-spring-parts.txt'), 'utf8')
const metadata: unknown = JSON.parse(
  readFileSync(join(FIXTURE, 'synthetic-spring-metadata.json'), 'utf8')
)
const markdown = renderDilMarkdown(parts, metadata)!
const THUMB = 'https://images.openai.com/static-rsc-4/SYNTHETIC-soft-thumb?purpose=inline'

const conversation: Conversation = {
  id: 'c',
  platform: 'chatgpt',
  title: 'Springs',
  url: 'https://chatgpt.com/c/1',
  messages: [{ id: 'a', role: 'assistant', content: markdown, timestamp: 0 }]
}
const options: ExportOptions = {
  format: 'pdf',
  includeMetadata: false,
  includeImages: true,
  includeCodeBlocks: true
}

function decodeSvg(src: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(src.split(',')[1]), c => c.charCodeAt(0)))
}

describe('rendered Intelligent UI replies downstream', () => {
  it('becomes diagram figures, remote images and math in PDF/preview HTML', () => {
    const html = conversationToHtml(conversation, options)
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const diagrams = Array.from(doc.querySelectorAll('figure.image.diagram img'))
    expect(diagrams).toHaveLength(4)
    expect(html).toContain('<figure class="image diagram"')
    expect(html).not.toContain('&lt;svg')
    // The sanitizer keeps the computed geometry and labels.
    const energy = decodeSvg(diagrams[3].getAttribute('src')!)
    expect(energy.match(/<path /g)).toHaveLength(4)
    expect(energy).toContain('Chosen point')
    const spring = decodeSvg(diagrams[0].getAttribute('src')!)
    expect(spring).toContain('stroke-dasharray="4 4"')
    expect(spring).toContain('>4.8<')
    const images = Array.from(doc.querySelectorAll('table.layout-grid img.markdown-image'))
    expect(images.map(image => image.getAttribute('src'))).toContain(THUMB)
    // The width hint becomes a max-width and never reaches the image URL.
    const thumb = images.find(image => image.getAttribute('src') === THUMB)!
    expect(thumb.getAttribute('style')).toBe('max-width:min(100%,340px)')
    expect(html).not.toContain('ace-max-width')
    expect(html).not.toContain('Slider</')
  })

  it('keeps the fences and remote image links in Markdown', () => {
    const md = conversationToMarkdown(conversation, { ...options, format: 'markdown' })
    expect(md).toContain(`![Soft coil spring](${THUMB})`)
    expect(md).not.toContain('ace-max-width')
    expect(md.match(/^```svg$/gm)).toHaveLength(4)
    const noImages = conversationToMarkdown(conversation, {
      ...options,
      format: 'markdown',
      includeImages: false
    })
    expect(noImages).not.toContain(THUMB)
  })

  it('keeps remote images as links in the ZIP and stores diagrams as files', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const archive = await buildArchive(
      conversation,
      { ...options, format: 'markdown' },
      'test',
      1000,
      { sanitizeSvg }
    )
    const files = unzipSync(archive.bytes)
    const md = strFromU8(files['conversation.md'])
    expect(md).toContain(`![Soft coil spring](${THUMB})`)
    expect(md).not.toContain('ace-max-width')
    expect(md).toContain('![Diagram](assets/diagram-1.svg)')
    expect(Object.keys(files).filter(name => /^assets\/diagram-\d\.svg$/.test(name))).toHaveLength(
      4
    )
    vi.unstubAllGlobals()
  })

  it('keeps the rendered text and image links in share copies', () => {
    const shared = prepareShareCopy(conversation)
    expect(shared.messages[0].content).toContain(`![Soft coil spring](${THUMB}#ace-max-width=340)`)
    expect(shared.messages[0].content).toContain('Stretch **5 cm** · *slider 1–10*')
  })
})
