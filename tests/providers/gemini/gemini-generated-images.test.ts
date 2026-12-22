import { describe, expect, it } from 'vitest'
import gemini from '../../fixtures/providers/gemini/2026-08-24-normal.json'
import {
  extractGeminiMessagesFromDetailPayload,
  parseGeminiRpcPayload
} from '../../../src/providers/gemini/batchexecute'
import { extractGeminiGeneratedImages } from '../../../src/providers/gemini/images'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import type { Conversation } from '../../../src/core/types'

// Synthetic payloads (source: synthetic). The positions follow a reverse-engineered
// open-source client, not a capture of ours: candidate[12][7][0][i] holds one
// generated image, its URL at [0][3][3] and its alt text at [0][3][2].
const IMG_A = 'https://lh3.googleusercontent.com/gg/SyntheticTokenA'
const IMG_B = 'https://lh3.google.com/rd-gg/SyntheticTokenB=s512'
const placeholder = (n: number) => `http://googleusercontent.com/image_generation_content/${n}`
const generated = (url: unknown, alt: unknown = 'A synthetic picture') => [
  [null, null, null, [null, null, alt, url]]
]
const candidate = (text: string, images: unknown[] | null) => {
  const value: unknown[] = ['rc_synthetic', [text]]
  value[12] = images ? [null, [], null, null, null, null, null, [images]] : null
  return value
}

describe('Gemini generated images (synthetic payloads)', () => {
  it('places valid images at their text markers, in order', () => {
    const result = extractGeminiGeneratedImages(
      candidate('', [generated(IMG_A, 'Cat'), generated(IMG_B, 'Dog')]),
      `Here:\n\n${placeholder(0)}\n\nand ${placeholder(1)} done`
    )
    expect(result.attachments).toEqual([
      {
        type: 'image',
        url: '',
        name: 'Cat',
        assetRef: { provider: 'gemini', url: IMG_A },
        inlineKey: 'provider-image:gemini-0'
      },
      {
        type: 'image',
        url: '',
        name: 'Dog',
        assetRef: { provider: 'gemini', url: IMG_B },
        inlineKey: 'provider-image:gemini-1'
      }
    ])
    expect(result.content).toBe(
      'Here:\n\n![Cat](provider-image:gemini-0)\n\nand \n\n![Dog](provider-image:gemini-1)\n\n done'
    )
  })

  it('reads a marker that also names a size', () => {
    const result = extractGeminiGeneratedImages(
      candidate('', [generated(IMG_A, 'Cat')]),
      `${placeholder(0)}_1170`
    )
    expect(result.content).toBe('![Cat](provider-image:gemini-0)')
  })

  it('yields nothing for values that are not exactly Gemini image URLs', () => {
    const invalid = [
      'https://example.invalid/gg/x',
      'http://lh3.googleusercontent.com/gg/x',
      'https://lh3.googleusercontent.com/a/profile-photo',
      'javascript:alert(1)',
      42,
      null,
      ['nested']
    ]
    const result = extractGeminiGeneratedImages(
      candidate(
        '',
        invalid.map(url => generated(url))
      ),
      invalid.map((_, index) => placeholder(index)).join(' ')
    )
    expect(result.attachments).toEqual([])
    expect(result.content).toBe('')
  })

  it('strips markers without a valid image and never leaves the fake URL', () => {
    const result = extractGeminiGeneratedImages(
      candidate('', [generated('https://evil.example/x'), generated(IMG_A)]),
      `a ${placeholder(0)} b [link](${placeholder(5)}) c ${placeholder(1)} ${placeholder(1)}`
    )
    expect(result.attachments).toHaveLength(1)
    expect(result.content).not.toContain('googleusercontent.com/image_generation_content')
    expect(result.content.match(/provider-image:gemini-1/g)).toHaveLength(1)
  })

  it('keeps an image without a marker as a trailing attachment and a safe name', () => {
    const result = extractGeminiGeneratedImages(
      candidate('', [generated(IMG_A, 'https://lh3.googleusercontent.com/gg/leak')]),
      'No marker here'
    )
    expect(result.content).toBe('No marker here')
    expect(result.attachments[0]).toMatchObject({ name: 'Generated image' })
    expect(result.attachments[0].inlineKey).toBeUndefined()
  })

  it('leaves text and attachments alone when the candidate has no rich content', () => {
    for (const value of [candidate('', null), null, 'x', [], candidate('', [])]) {
      const result = extractGeminiGeneratedImages(value, 'Plain **Markdown**')
      expect(result).toEqual({ content: 'Plain **Markdown**', attachments: [] })
    }
  })

  it('reads images from a detail payload and keeps the image URL out of Markdown', () => {
    const payload = [
      [
        [
          ['c_synthetic', 'r_1'],
          null,
          [['Draw a cat']],
          [[candidate(`Here you go\n\n${placeholder(0)}`, [generated(IMG_A, 'Cat')])]],
          [100, 0]
        ]
      ]
    ]
    const messages = extractGeminiMessagesFromDetailPayload(payload)
    expect(messages.map(message => message.role)).toEqual(['user', 'assistant'])
    expect(messages[1].attachments).toHaveLength(1)
    const markdown = conversationToMarkdown(
      {
        id: 'c',
        title: 'Synthetic',
        url: 'https://gemini.google.com/app/synthetic',
        platform: 'gemini',
        messages
      } as Conversation,
      { format: 'markdown', includeImages: true, includeMetadata: false, includeCodeBlocks: true }
    )
    expect(markdown).toContain('Here you go')
    expect(markdown).toContain('Cat (included in PDF and ZIP exports)')
    expect(markdown).not.toContain('SyntheticToken')
    expect(markdown).not.toContain('image_generation_content')
    expect(markdown).not.toContain('provider-image:')
  })
})

describe('Gemini real sanitized capture', () => {
  it('has the rich content block with an empty generated-image slot and yields no images', () => {
    const payload = parseGeminiRpcPayload(
      gemini.payload.details[0] as string,
      'hNvQHb'
    ) as unknown[]
    type Nested = unknown[][][][][][]
    const firstCandidate = (payload as Nested)[0][0][3][0][0] as unknown as unknown[][]
    expect(Array.isArray(firstCandidate[12])).toBe(true)
    expect(firstCandidate[12][7]).toEqual([])
    const messages = extractGeminiMessagesFromDetailPayload(payload)
    expect(messages.length).toBeGreaterThan(0)
    expect(messages.some(message => message.attachments?.length)).toBe(false)
  })
})
