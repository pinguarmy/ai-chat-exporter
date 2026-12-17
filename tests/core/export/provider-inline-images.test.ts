// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { strFromU8, unzipSync } from 'fflate'
import { buildArchive } from '../../../src/core/export-archive'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import { conversationToHtml } from '../../../src/core/export-html'
import { prepareShareCopy } from '../../../src/core/share-copy'
import { conversationWithoutDownloadedBytes } from '../../../src/core/export-image-assets'
import {
  hasPendingAssets,
  markPendingAssetsFailed,
  resolveConversationAssets,
  type AssetFetcher
} from '../../../src/core/asset-resolution'
import { embedInlineImageAttachments, providerImageMarker } from '../../../src/core/inline-media'
import type { Attachment, Conversation, ExportOptions } from '../../../src/core/types'
import '../../helpers/i18n-catalogs'

// Synthetic conversations, URLs and bytes (not provider captures).
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 7, 7]
const PNG_URL = `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`
const GROK_URL = 'https://assets.grok.com/users/u-synthetic/generated/g1/image.jpg'
const GEMINI_URL = 'https://lh3.googleusercontent.com/gg/SyntheticSignedToken_abc123'
const MARKER = providerImageMarker('gemini-0')

const grokImage = (): Attachment => ({
  type: 'image',
  url: GROK_URL,
  name: 'A fox',
  assetRef: { provider: 'grok', url: GROK_URL },
  inlineKey: GROK_URL
})
const geminiImage = (): Attachment => ({
  type: 'image',
  url: '',
  name: 'A cat',
  assetRef: { provider: 'gemini', url: GEMINI_URL },
  inlineKey: MARKER
})

const conversation = (platform: 'grok' | 'gemini'): Conversation => ({
  id: 'c',
  title: 'Synthetic images',
  url: platform === 'grok' ? 'https://grok.com/c/c' : 'https://gemini.google.com/app/c',
  platform,
  messages: [
    { id: 'u', role: 'user', content: 'Draw', timestamp: 1 },
    {
      id: 'a',
      role: 'assistant',
      content:
        platform === 'grok'
          ? `Before\n\n![A fox](${GROK_URL})\n\nAfter`
          : `Before\n\n![A cat](${MARKER})\n\nAfter`,
      timestamp: 2,
      attachments: [platform === 'grok' ? grokImage() : geminiImage()]
    }
  ]
})

const options: ExportOptions = {
  format: 'markdown',
  includeMetadata: false,
  includeImages: true,
  includeCodeBlocks: true
}

const resolveAll: AssetFetcher = async () => ({ status: 'resolved', dataUrl: PNG_URL })
const failAll: AssetFetcher = async () => ({ status: 'failed', reason: 'network' })

describe('inline image positions keyed by inlineKey', () => {
  it('shows the current URL at the keyed position and nothing for an image without one', () => {
    const withUrl = embedInlineImageAttachments(`x ![Alt](${MARKER}) y`, [
      { ...geminiImage(), url: PNG_URL }
    ])
    expect(withUrl.content).toBe(`x ![Alt](${PNG_URL}) y`)
    expect(withUrl.usedImageUrls.has(PNG_URL)).toBe(true)

    const without = embedInlineImageAttachments(`x ![Alt](${MARKER}) y`, [geminiImage()])
    expect(without.content).toBe('x  y')
  })

  it('removes unmatched internal markers but keeps ordinary Markdown images', () => {
    const result = embedInlineImageAttachments(
      `![a](${MARKER}) ![b](https://images.example/b.png)`,
      []
    )
    expect(result.content).toBe(' ![b](https://images.example/b.png)')
  })

  it('leaves a Grok remote image where it is while it has no bytes', () => {
    const result = embedInlineImageAttachments(`![A fox](${GROK_URL})`, [grokImage()])
    expect(result.content).toBe(`![A fox](${GROK_URL})`)
    expect(result.usedImageUrls.has(GROK_URL)).toBe(true)
  })
})

describe('Grok image bytes (synthetic)', () => {
  it('resolves the remote image once and keeps it inline in the PDF HTML', async () => {
    const source = conversation('grok')
    expect(hasPendingAssets(source)).toBe(true)
    expect(hasPendingAssets(source, ref => ref.provider === 'gemini')).toBe(false)
    const { conversation: rendered, summary } = await resolveConversationAssets(source, resolveAll)
    expect(summary.embedded).toBe(1)
    expect(rendered.messages[1].attachments?.[0]).toMatchObject({
      url: PNG_URL,
      assetStatus: 'embedded'
    })
    const html = conversationToHtml(rendered, { ...options, format: 'pdf' })
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const images = [...doc.querySelectorAll('img')].map(img => img.getAttribute('src'))
    expect(images).toEqual([PNG_URL])
    expect(html.indexOf('Before')).toBeLessThan(html.indexOf(PNG_URL))
    expect(html.indexOf(PNG_URL)).toBeLessThan(html.indexOf('After'))
    expect(html).not.toContain('assets.grok.com')
  })

  it('degrades to the remote link when the download fails', async () => {
    const source = conversation('grok')
    const { conversation: rendered, summary } = await resolveConversationAssets(source, failAll)
    expect(summary.failed).toBe(1)
    expect(rendered.messages[1].attachments?.[0]).toEqual(grokImage())
    expect(markPendingAssetsFailed(source).messages[1].attachments?.[0]).toEqual(grokImage())
    const html = conversationToHtml(rendered, { ...options, format: 'pdf' })
    expect(html).toContain(`src="${GROK_URL}"`)
  })

  it('writes the ZIP asset at the inline position and keeps standalone Markdown remote', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const { conversation: rendered } = await resolveConversationAssets(
      conversation('grok'),
      resolveAll
    )
    const archive = await buildArchive(rendered, { ...options, archiveBundle: true }, 'test', 0)
    const files = unzipSync(archive.bytes)
    const markdown = strFromU8(files['conversation.md'])
    expect(markdown).toContain('Before\n\n![A fox](assets/image-1.png)\n\nAfter')
    expect(markdown.match(/assets\/image-1\.png/g)).toHaveLength(1)
    expect([...files['assets/image-1.png']]).toEqual(PNG)

    const standalone = conversationToMarkdown(rendered, options)
    expect(standalone).toContain(`![A fox](${GROK_URL})`)
    expect(standalone).not.toContain('data:')
    expect(conversationWithoutDownloadedBytes(rendered).messages[1].attachments?.[0]).toEqual(
      grokImage()
    )
  })
})

describe('Gemini image bytes (synthetic)', () => {
  it('prints a placeholder in standalone Markdown and never the image URL or marker', () => {
    const markdown = conversationToMarkdown(conversation('gemini'), options)
    expect(markdown).toContain('A cat (included in PDF and ZIP exports)')
    expect(markdown).not.toContain('googleusercontent')
    expect(markdown).not.toContain('provider-image:')
  })

  it('embeds bytes inline in PDF HTML and ZIP without the image URL anywhere', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const { conversation: rendered } = await resolveConversationAssets(
      conversation('gemini'),
      resolveAll
    )
    const html = conversationToHtml(rendered, { ...options, format: 'pdf' })
    expect(html.indexOf('Before')).toBeLessThan(html.indexOf(PNG_URL))
    expect(html.indexOf(PNG_URL)).toBeLessThan(html.indexOf('After'))
    const archive = await buildArchive(rendered, { ...options, archiveBundle: true }, 'test', 0)
    const files = unzipSync(archive.bytes)
    expect(strFromU8(files['conversation.md'])).toContain('Before\n\n![A cat](assets/image-1.png)')
    for (const text of [html, ...Object.values(files).map(data => strFromU8(data, true))]) {
      expect(text).not.toContain('googleusercontent')
      expect(text).not.toContain('SyntheticSignedToken')
      expect(text).not.toContain('provider-image:')
    }
  })

  it('explains a failed download in the PDF and leaves no marker', async () => {
    const { conversation: rendered } = await resolveConversationAssets(
      conversation('gemini'),
      failAll
    )
    const html = conversationToHtml(rendered, { ...options, format: 'pdf' })
    expect(html).toContain('A cat (image could not be downloaded)')
    expect(html).not.toContain('provider-image:')
    expect(html).not.toContain('googleusercontent')
  })

  it('share copies drop the reference, the position key and every URL', () => {
    for (const platform of ['gemini', 'grok'] as const) {
      const share = prepareShareCopy(conversation(platform))
      const text = JSON.stringify(share.messages.flatMap(message => message.attachments || []))
      expect(text).not.toContain('assetRef')
      expect(text).not.toContain('inlineKey')
      expect(text).not.toContain('googleusercontent')
      const markdown = conversationToMarkdown(share, options)
      expect(markdown).not.toContain('googleusercontent')
      expect(markdown).not.toContain('provider-image:')
    }
  })
})
