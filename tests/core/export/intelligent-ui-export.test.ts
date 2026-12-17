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
import { resolveConversationAssets } from '../../../src/core/asset-resolution'
import { chatGptWebImageAttachments } from '../../../src/providers/chatgpt-rich-content'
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

  describe('with the web images registered as attachments', () => {
    const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]
    const pngUrl = (extra: number) =>
      `data:image/png;base64,${Buffer.from([...PNG, extra]).toString('base64')}`
    const attachments = chatGptWebImageAttachments(markdown, metadata)
    const withImages: Conversation = {
      ...conversation,
      messages: [{ ...conversation.messages[0], attachments }]
    }

    it('registers each images.openai.com image once, keyed to its Markdown position', () => {
      expect(attachments).toHaveLength(3)
      expect(attachments[0]).toEqual({
        type: 'image',
        url: THUMB,
        name: 'Soft coil spring',
        assetRef: { provider: 'chatgpt', kind: 'web-image', url: THUMB },
        inlineKey: THUMB
      })
      // Only images this reply's metadata resolved; never arbitrary Markdown images.
      expect(
        chatGptWebImageAttachments('![x](https://images.openai.com/other.jpg)', metadata)
      ).toEqual([])
      expect(chatGptWebImageAttachments(markdown, {})).toEqual([])
    })

    it('embeds downloaded bytes in place, at the framed width, in PDF HTML and the ZIP', async () => {
      const { conversation: resolved, summary } = await resolveConversationAssets(
        withImages,
        // Distinct bytes per image, as real pictures have.
        async ref => ({ status: 'resolved', dataUrl: pngUrl(String(Object.values(ref)).length) })
      )
      expect(summary.embedded).toBe(3)
      const html = conversationToHtml(resolved, options)
      const doc = new DOMParser().parseFromString(html, 'text/html')
      const images = Array.from(doc.querySelectorAll('table.layout-grid img.markdown-image'))
      const sources = images.map(image => image.getAttribute('src'))
      expect(new Set(sources).size).toBe(3)
      expect(sources.every(src => src?.startsWith('data:image/png;base64,'))).toBe(true)
      expect(images.map(image => image.getAttribute('style'))).toEqual([
        'max-width:min(100%,340px)',
        'max-width:min(100%,340px)',
        'max-width:min(100%,152px)'
      ])
      expect(html).not.toContain('images.openai.com')
      // Not repeated as loose attachments after the message.
      expect(doc.querySelectorAll('img[src^="data:image/png"]')).toHaveLength(3)

      vi.stubGlobal('crypto', webcrypto)
      const archive = await buildArchive(
        resolved,
        { ...options, format: 'markdown' },
        'test',
        1000,
        { sanitizeSvg }
      )
      vi.unstubAllGlobals()
      const files = unzipSync(archive.bytes)
      const md = strFromU8(files['conversation.md'])
      const manifest = JSON.parse(strFromU8(files['manifest.json']))
      expect(manifest.assets_coverage.images_embedded).toBe(3)
      expect(manifest.assets_coverage.images_download_failed).toBe(0)
      expect(md).not.toContain('images.openai.com')
      expect(md).not.toContain('data:image/png')
      expect(md).not.toContain('ace-max-width')
      expect(Object.keys(files).filter(name => /\.png$/.test(name))).toHaveLength(3)
    })

    it('says so, without a frame or a remote request, when the download fails', async () => {
      const { conversation: failed, summary } = await resolveConversationAssets(
        withImages,
        async () => ({ status: 'failed', reason: 'permission_denied' })
      )
      expect(summary.failed).toBe(3)
      const html = conversationToHtml(failed, options)
      expect(html).not.toContain('images.openai.com')
      expect(html).toContain('image could not be downloaded')
      // The text of the cards is still there.
      expect(html).toContain('Soft spring (A)')
    })

    it('keeps plain Markdown exports linking the remote image', () => {
      const md = conversationToMarkdown(withImages, { ...options, format: 'markdown' })
      expect(md).toContain(`![Soft coil spring](${THUMB})`)
      expect(md.match(/SYNTHETIC-soft-thumb/g)).toHaveLength(1)
    })
  })
})
