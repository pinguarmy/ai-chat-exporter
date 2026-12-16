// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { strFromU8, unzipSync } from 'fflate'
import { buildArchive, diagnoseExport } from '../../../src/core/export-archive'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import { conversationToHtml } from '../../../src/core/export-html'
import { prepareShareCopy } from '../../../src/core/share-copy'
import {
  conversationWithoutDownloadedBytes,
  extractArchiveImageAssets
} from '../../../src/core/export-image-assets'
import type { Attachment, Conversation, ExportOptions } from '../../../src/core/types'
import '../../helpers/i18n-catalogs'

// Synthetic conversation and bytes (not provider captures).
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2]
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 3, 4]
const dataUrl = (mime: string, bytes: number[]) =>
  `data:${mime};base64,${Buffer.from(bytes).toString('base64')}`
const ref = (fileId: string) => ({ provider: 'chatgpt' as const, fileId, conversationId: 'c' })

const embedded = (fileId: string, url: string): Attachment => ({
  type: 'image',
  url,
  name: 'Image',
  assetRef: ref(fileId),
  assetStatus: 'embedded'
})
const failed: Attachment = {
  type: 'image',
  url: '',
  name: 'Chart',
  assetRef: ref('file_failed'),
  assetStatus: 'failed'
}
const pending: Attachment = { type: 'image', url: '', name: 'Photo', assetRef: ref('file_pend') }

const resolved: Conversation = {
  id: 'c',
  title: 'Synthetic images',
  url: 'https://chatgpt.com/c/c',
  platform: 'chatgpt',
  messages: [
    { id: 'u', role: 'user', content: 'Draw', timestamp: 1 },
    {
      id: 'a',
      role: 'assistant',
      content: 'Done',
      timestamp: 2,
      attachments: [
        embedded('file_one', dataUrl('image/png', PNG)),
        embedded('file_two', dataUrl('image/jpeg', JPEG)),
        embedded('file_one', dataUrl('image/png', PNG)),
        failed,
        { type: 'image', url: 'https://images.example/remote.png', name: 'Remote' }
      ]
    }
  ]
}
const options: ExportOptions = {
  format: 'markdown',
  includeMetadata: false,
  includeImages: true,
  includeCodeBlocks: true
}

describe('downloaded images in exports', () => {
  it('writes ZIP assets in transcript order and links them from conversation.md', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const archive = await buildArchive(resolved, { ...options, archiveBundle: true }, 'test', 0)
    const files = unzipSync(archive.bytes)
    expect([...files['assets/image-1.png']]).toEqual(PNG)
    expect([...files['assets/image-2.jpg']]).toEqual(JPEG)
    expect(files['assets/image-3.png']).toBeUndefined()
    const markdown = strFromU8(files['conversation.md'])
    expect(markdown.indexOf('](assets/image-1.png)')).toBeLessThan(
      markdown.indexOf('](assets/image-2.jpg)')
    )
    expect(markdown).toContain('Chart (image could not be downloaded)')
    expect(markdown).not.toContain('data:')
    const manifest = JSON.parse(strFromU8(files['manifest.json']))
    expect(manifest.assets_coverage).toEqual({
      images_included: true,
      images_embedded: 2,
      images_unresolved: 1,
      images_download_failed: 1,
      external_attachments_not_downloaded: 1,
      inline_artifacts: 'text-only'
    })
    const hashed = manifest.files.map((file: { path: string }) => file.path)
    expect(hashed).toEqual(expect.arrayContaining(['assets/image-1.png', 'assets/image-2.jpg']))
    expect(manifest.diagnostics).toEqual(
      expect.arrayContaining([
        { code: 'external_assets_not_embedded', count: 1 },
        { code: 'images_not_embedded', count: 1 }
      ])
    )
    for (const [, data] of Object.entries(files)) {
      const text = strFromU8(data, true)
      expect(text).not.toContain('file_one')
      expect(text).not.toContain('file_failed')
    }
  })

  it('writes no image files for share copies or with images turned off', async () => {
    vi.stubGlobal('crypto', webcrypto)
    for (const variant of [{ safeShare: true }, { includeImages: false }]) {
      const archive = await buildArchive(resolved, { ...options, ...variant }, 'test', 0)
      const files = unzipSync(archive.bytes)
      expect(Object.keys(files).some(name => name.startsWith('assets/image-'))).toBe(false)
      expect(strFromU8(files['conversation.md'])).not.toContain('data:')
    }
  })

  it('reports bytes that do not match their declared type as not downloaded', () => {
    const forged = extractArchiveImageAssets({
      ...resolved,
      messages: [
        {
          id: 'a',
          role: 'assistant',
          content: '',
          attachments: [embedded('file_x', dataUrl('image/png', JPEG))]
        }
      ]
    })
    expect(forged.files).toEqual({})
    expect(forged.conversation.messages[0].attachments?.[0]).toMatchObject({
      url: '',
      assetStatus: 'failed'
    })
  })

  it('renders downloaded images in the PDF/preview HTML figure path', () => {
    const doc = new DOMParser().parseFromString(conversationToHtml(resolved, options), 'text/html')
    const figures = doc.querySelectorAll('figure.image[data-pdf-block="image"] img')
    expect(figures.length).toBeGreaterThanOrEqual(2)
    expect(figures[0].getAttribute('src')).toMatch(/^data:image\/png;base64,/)
    expect(doc.body.textContent).toContain('Chart (image could not be downloaded)')
    expect(doc.body.innerHTML).not.toContain('file_one')
  })

  it('never embeds bytes in standalone Markdown and explains every placeholder', () => {
    const markdown = conversationToMarkdown(
      {
        ...resolved,
        messages: [
          ...resolved.messages,
          { id: 'b', role: 'assistant', content: 'More', attachments: [pending] }
        ]
      },
      options
    )
    expect(markdown).not.toContain('data:')
    expect(markdown).toContain('Image (included in PDF and ZIP exports)')
    expect(markdown).toContain('Photo (included in PDF and ZIP exports)')
    expect(markdown).toContain('Chart (image could not be downloaded)')
    expect(markdown).toContain('![Remote](https://images.example/remote.png)')
    expect(markdown).not.toContain('file_')
  })

  it('translates the placeholders', () => {
    const markdown = conversationToMarkdown(resolved, { ...options, locale: 'de' })
    expect(markdown).toContain('Bild konnte nicht heruntergeladen werden')
  })

  it('share copies drop references, statuses and bytes', () => {
    const share = prepareShareCopy(resolved)
    const text = JSON.stringify(share)
    expect(text).not.toContain('file_')
    expect(text).not.toContain('data:')
    expect(text).not.toContain('assetStatus')
  })

  it('counts images without a URL in the diagnostics', () => {
    expect(diagnoseExport(resolved)).toEqual(
      expect.arrayContaining([{ code: 'images_not_embedded', count: 1 }])
    )
  })

  it('removes downloaded bytes before a hand-off', () => {
    const stripped = conversationWithoutDownloadedBytes(resolved)
    expect(JSON.stringify(stripped)).not.toContain('data:')
    expect(stripped.messages[1].attachments?.[0]).toMatchObject({
      url: '',
      assetRef: ref('file_one')
    })
    expect(conversationWithoutDownloadedBytes(stripped)).toBe(stripped)
  })
})
