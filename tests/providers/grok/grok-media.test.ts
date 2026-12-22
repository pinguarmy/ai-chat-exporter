// @vitest-environment jsdom
// SYNTHETIC test data. The Grok media fields used here (`cardAttachmentsJson`
// render_generated_image cards, `imageAttachments`, `fileAttachmentsMetadata`,
// non-empty `generatedImageUrls`) come from reverse-engineered descriptions in
// other open-source exporters. Our captured real fixture only has an empty
// `generatedImageUrls`; none of this is live-tested.
import { describe, expect, it, vi } from 'vitest'
import { fetchGrokConversationDetail } from '../../../src/providers/grok-api'
import { extractGrokResponseMedia, normalizeGrokAssetUrl } from '../../../src/providers/grok-media'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import type { ExportOptions } from '../../../src/core/types'

type GrokFetch = (
  url: string,
  init?: RequestInit
) => Promise<{ ok: boolean; json: () => Promise<unknown> }>

const card = (id: string, imageUrl: string, imageTitle = 'A fox') =>
  JSON.stringify({
    id,
    type: 'render_generated_image',
    image_chunk: { imageUrl, imageTitle },
    prompt: 'synthetic prompt'
  })

const renderTag = (id: string) =>
  `<grok:render card_id="${id}" type="render_generated_image"><argument name="size">LARGE</argument></grok:render>`

function detailFetch(responses: Record<string, unknown>[]) {
  return vi
    .fn<GrokFetch>()
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({ conversation: { conversationId: 'c1', title: 'Synthetic' } })
    })
    .mockResolvedValueOnce({
      ok: true,
      json: async () => ({
        responseNodes: responses.map(response => ({ responseId: response.responseId }))
      })
    })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ responses }) })
}

describe('normalizeGrokAssetUrl (synthetic)', () => {
  it('resolves relative paths on assets.grok.com and keeps credential-free https URLs', () => {
    expect(normalizeGrokAssetUrl('users/u/generated/g/image.jpg')).toBe(
      'https://assets.grok.com/users/u/generated/g/image.jpg'
    )
    expect(normalizeGrokAssetUrl('/users/u/image.jpg')).toBe(
      'https://assets.grok.com/users/u/image.jpg'
    )
    // A protocol-relative path never leaves assets.grok.com.
    expect(normalizeGrokAssetUrl('//evil.example/a.png')).toBe(
      'https://assets.grok.com/evil.example/a.png'
    )
    expect(normalizeGrokAssetUrl('https://cdn.example.com/a.png')).toBe(
      'https://cdn.example.com/a.png'
    )
  })

  it('drops non-https, credentialed, script, data and malformed values', () => {
    for (const value of [
      'http://assets.grok.com/a.png',
      'https://user:pass@assets.grok.com/a.png',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'a b.png',
      '',
      42,
      null
    ]) {
      expect(normalizeGrokAssetUrl(value)).toBeNull()
    }
  })
})

describe('extractGrokResponseMedia (synthetic)', () => {
  it('places a referenced card image at its render tag and keeps it as one attachment', () => {
    const media = extractGrokResponseMedia(
      {
        cardAttachmentsJson: [card('k1', 'users/u/generated/one.jpg')],
        generatedImageUrls: ['users/u/generated/one.jpg']
      },
      `Before ${renderTag('k1')} after`,
      'assistant'
    )
    expect(media.content).toBe(
      'Before  after\n\n![A fox](https://assets.grok.com/users/u/generated/one.jpg)\n'
    )
    expect(media.attachments).toEqual([
      {
        type: 'image',
        url: 'https://assets.grok.com/users/u/generated/one.jpg',
        name: 'A fox',
        assetRef: { provider: 'grok', url: 'https://assets.grok.com/users/u/generated/one.jpg' },
        inlineKey: 'https://assets.grok.com/users/u/generated/one.jpg'
      }
    ])
    expect(media.imageCount).toBe(1)
  })

  it('leaves unknown-card tags for stripping and keeps unplaced images trailing', () => {
    const media = extractGrokResponseMedia(
      {
        cardAttachmentsJson: [card('k1', 'one.jpg'), 'not json', JSON.stringify({ type: 'x' })],
        generatedImageUrls: ['two.jpg', 'http://insecure.example/x.jpg'],
        imageAttachments: ['three.jpg', { url: 'https://cdn.example.com/four.png' }]
      },
      `Text ${renderTag('unknown')}`,
      'assistant'
    )
    expect(media.content).toBe(`Text ${renderTag('unknown')}`)
    expect(media.attachments.map(attachment => attachment.url)).toEqual([
      'https://assets.grok.com/one.jpg',
      'https://assets.grok.com/two.jpg',
      'https://assets.grok.com/three.jpg',
      'https://cdn.example.com/four.png'
    ])
    // Only assets.grok.com images can have their bytes embedded.
    expect(media.attachments.map(attachment => Boolean(attachment.assetRef))).toEqual([
      true,
      true,
      true,
      false
    ])
  })

  it('turns uploaded files into name-only uploaded file attachments', () => {
    const media = extractGrokResponseMedia(
      {
        fileAttachmentsMetadata: [
          {
            fileMetadataId: 'f1',
            fileName: 'notes.pdf',
            fileMimeType: 'application/pdf',
            fileUri: 'users/u/f1/content'
          },
          { fileMetadataId: 'f2' }
        ],
        imageAttachments: ['users/u/upload.png']
      },
      'See file',
      'user'
    )
    expect(media.attachments).toEqual([
      {
        type: 'image',
        url: 'https://assets.grok.com/users/u/upload.png',
        name: 'Image',
        uploaded: true,
        assetRef: { provider: 'grok', url: 'https://assets.grok.com/users/u/upload.png' },
        inlineKey: 'https://assets.grok.com/users/u/upload.png'
      },
      { type: 'file', name: 'notes.pdf', url: '', uploaded: true }
    ])
  })
})

// Shapes seen in a real DeepSearch reply; the values are synthetic.
describe('Grok citations and generated files', () => {
  const cite = (id: string) =>
    `<grok:render card_id="${id}" card_type="citation_card" type="render_inline_citation"><argument name="citation_id">1</argument></grok:render>`
  const citeCard = (id: string, url: string) =>
    JSON.stringify({ id, type: 'render_inline_citation', cardType: 'citation_card', url, kind: 1 })

  it('numbers inline citations and keeps a sentence whole around its picture', async () => {
    const conversation = await fetchGrokConversationDetail(
      'c1',
      detailFetch([
        {
          responseId: 'a',
          sender: 'ASSISTANT',
          message: `Tea is green.${cite('c1')} Again.${cite('c2')}${cite('c1')}\n\nBars show ${renderTag('k1')}prices.\n\nEnd.${cite('nope')}`,
          cardAttachmentsJson: [
            citeCard('c1', 'https://a.example/tea'),
            citeCard('c2', 'https://b.example/'),
            card('k1', 'users/u/generated/g/image.png', '')
          ],
          webSearchResults: [
            { url: 'https://z.example/', title: 'Only searched' },
            { url: 'https://a.example/tea', title: 'Tea' }
          ],
          fileAttachmentsMetadata: [
            { fileName: 'image.png', fileUri: 'users/u/generated/g/image.png' }
          ]
        }
      ])
    )
    const reply = conversation!.messages[0]
    expect(reply.content).toBe(
      'Tea is green. Again.\n\nBars show prices.\n\n![Generated image](https://assets.grok.com/users/u/generated/g/image.png)\n\nEnd.'
    )
    expect(reply.references?.map(reference => reference.title)).toEqual(['Tea', 'b.example'])
    expect(reply.citationSpans).toEqual([
      { start: 13, end: 13, referenceIndexes: [0] },
      { start: 20, end: 20, referenceIndexes: [1, 0] }
    ])
    // The generated picture is not listed a second time as a file.
    expect(reply.attachments).toHaveLength(1)
  })
})

describe('Grok API detail with images (synthetic)', () => {
  it('exports an image-only response as a real, verified response', async () => {
    const conversation = await fetchGrokConversationDetail(
      'c1',
      detailFetch([
        { responseId: 'u', sender: 'human', message: 'Draw a fox' },
        {
          responseId: 'a',
          sender: 'ASSISTANT',
          message: renderTag('k1'),
          cardAttachmentsJson: [card('k1', 'users/u/generated/fox.jpg')]
        },
        { responseId: 'u2', sender: 'human', message: 'Another' },
        {
          responseId: 'a2',
          sender: 'ASSISTANT',
          message: '',
          generatedImageUrls: ['users/u/generated/fox2.jpg']
        }
      ])
    )
    expect(conversation?.verification?.transcript.verified).toBe(true)
    expect(conversation?.sourceCompleteness).toBe('verified')
    expect(conversation?.messages.map(message => message.id)).toEqual(['u', 'a', 'u2', 'a2'])
    expect(conversation?.messages[1].content).toBe(
      '![A fox](https://assets.grok.com/users/u/generated/fox.jpg)'
    )
    expect(conversation?.messages[3]).toMatchObject({
      content: '',
      attachments: [{ type: 'image', url: 'https://assets.grok.com/users/u/generated/fox2.jpg' }]
    })

    const options: ExportOptions = {
      format: 'markdown',
      includeMetadata: false,
      includeCodeBlocks: true,
      includeImages: true
    }
    const markdown = conversationToMarkdown(conversation!, options)
    // The inline image is not repeated as a trailing attachment.
    expect(markdown.split('generated/fox.jpg').length - 1).toBe(1)
    expect(markdown).toContain('generated/fox2.jpg')
  })

  it('still counts a response with neither text nor images as missing', async () => {
    const conversation = await fetchGrokConversationDetail(
      'c1',
      detailFetch([
        { responseId: 'u', sender: 'human', message: 'Draw' },
        {
          responseId: 'a',
          sender: 'ASSISTANT',
          message: renderTag('k-missing'),
          generatedImageUrls: ['javascript:alert(1)'],
          fileAttachmentsMetadata: [{ fileName: 'x.txt' }]
        }
      ])
    )
    expect(conversation).toMatchObject({
      sourceCompleteness: 'unverified',
      verification: { transcript: { verified: false, reasons: ['missing_response_bodies'] } }
    })
    expect(conversation?.messages.map(message => message.id)).toEqual(['u'])
  })
})
