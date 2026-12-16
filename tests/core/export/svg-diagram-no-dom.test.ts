import { describe, expect, it, vi } from 'vitest'
import { webcrypto } from 'node:crypto'
import { strFromU8, unzipSync } from 'fflate'
import { buildArchive } from '../../../src/core/export-archive'
import { canSanitizeSvg, sanitizeSvg } from '../../../src/core/svg-sanitize'

// The background service worker builds archives without a DOM.
describe('svg diagrams without a DOM', () => {
  const BOX = '<svg viewBox="0 0 320 120"><rect width="100" height="50"/></svg>'

  it('cannot sanitize and does not throw', () => {
    expect(canSanitizeSvg()).toBe(false)
    expect(sanitizeSvg(BOX)).toBeNull()
  })

  it('keeps fences only and writes no unsanitized .svg file', async () => {
    vi.stubGlobal('crypto', webcrypto)
    const archive = await buildArchive(
      {
        id: 'c',
        platform: 'claude',
        title: 'Worker',
        url: 'https://claude.ai/chat/1',
        messages: [{ id: 'a', role: 'assistant', content: `Chart:\n${BOX}`, timestamp: 0 }],
        artifacts: [{ type: 'image', title: 'Logo', content: BOX, mimeType: 'image/svg+xml' }]
      },
      {
        format: 'markdown',
        includeMetadata: false,
        includeImages: true,
        includeCodeBlocks: true,
        exportArtifacts: true
      },
      'test',
      1000,
      { sanitizeSvg }
    )
    const files = unzipSync(archive.bytes)
    expect(Object.keys(files).filter(path => path.endsWith('.svg'))).toEqual([])
    expect(strFromU8(files['assets/1-Logo.txt'])).toBe(BOX)
    const markdown = strFromU8(files['conversation.md'])
    expect(markdown).toContain(`Chart:\n\`\`\`svg\n${BOX}\n\`\`\``)
    expect(markdown).not.toContain('![Diagram]')
  })
  it('writes no diagram file when the caller supplies no sanitizer', async () => {
    vi.stubGlobal('crypto', webcrypto)
    // The background worker calls buildArchive without a sanitizer.
    const archive = await buildArchive(
      {
        id: 'c',
        platform: 'chatgpt',
        title: 'Worker',
        url: 'https://chatgpt.com/c/1',
        messages: [{ id: 'a', role: 'assistant', content: `Chart:\n${BOX}`, timestamp: 0 }]
      },
      { format: 'markdown', includeMetadata: false, includeImages: true, includeCodeBlocks: true },
      'test',
      1000
    )
    const files = unzipSync(archive.bytes)
    expect(Object.keys(files).filter(path => path.endsWith('.svg'))).toEqual([])
    expect(strFromU8(files['conversation.md'])).toContain('```svg')
  })
})
