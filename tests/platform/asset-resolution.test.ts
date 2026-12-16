// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { unzipSync, strFromU8 } from 'fflate'
import type { Conversation, ExportOptions } from '../../src/core/types'

// Synthetic conversation and bytes (not provider captures).
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]
const PNG_URL = `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`

const sendBackgroundMessage = vi.fn(async (_message: unknown) => ({ data: 'ok' }))
vi.mock('../../src/platform/background-messages', () => ({
  sendBackgroundMessage: (message: unknown) => sendBackgroundMessage(message)
}))
vi.mock('../../src/platform/download-completion', () => ({
  downloadAndWait: vi.fn(async () => 1),
  resolveDownloadedFilename: vi.fn(async (_id: number, name: string) => name)
}))

type Tab = { id: number; url: string; active?: boolean }
let tabs: Tab[] = []
const sendMessage = vi.fn(async (_tabId: number, _message: unknown): Promise<unknown> => undefined)

beforeEach(() => {
  tabs = []
  sendMessage.mockReset()
  sendBackgroundMessage.mockClear()
  vi.stubGlobal('chrome', {
    tabs: {
      query: vi.fn(async () => tabs),
      sendMessage: (tabId: number, message: unknown) => sendMessage(tabId, message)
    },
    runtime: { getManifest: () => ({ version: '9.9.9' }) },
    downloads: {}
  })
})

const conversation = (): Conversation => ({
  id: 'conv-1',
  title: 'Synthetic images',
  url: 'https://chatgpt.com/c/conv-1',
  platform: 'chatgpt',
  source: 'api',
  sourceCompleteness: 'verified',
  verification: {
    provider: 'chatgpt',
    source: 'api',
    transcript: { verified: true, method: 'active-branch-root-chain', reasons: [] }
  } as unknown as Conversation['verification'],
  messages: [
    { id: 'u', role: 'user', content: 'Draw a cat', timestamp: 1 },
    {
      id: 'a',
      role: 'assistant',
      content: 'Here it is',
      timestamp: 2,
      attachments: [
        {
          type: 'image',
          url: '',
          name: 'Image',
          assetRef: { provider: 'chatgpt', fileId: 'file_secret123', conversationId: 'conv-1' }
        }
      ]
    }
  ]
})

const options = (overrides: Partial<ExportOptions> = {}): ExportOptions =>
  ({
    format: 'markdown',
    archiveBundle: true,
    includeImages: true,
    includeCodeBlocks: true,
    includeMetadata: false,
    safeShare: false,
    ...overrides
  }) as ExportOptions

describe('export-time image download through a provider tab', () => {
  it('asks the tab showing the conversation first and skips tabs without a parser', async () => {
    const { createProviderTabAssetFetcher } = await import('../../src/platform/asset-resolution')
    tabs = [
      { id: 1, url: 'https://chatgpt.com/', active: true },
      { id: 2, url: 'https://chatgpt.com/c/conv-1' },
      { id: 3, url: 'https://chatgpt.com/c/other' }
    ]
    sendMessage.mockImplementation(async tabId => {
      if (tabId === 2) throw new Error('Receiving end does not exist')
      return { data: { status: 'resolved', dataUrl: PNG_URL } }
    })
    const fetcher = createProviderTabAssetFetcher('conv-1')
    const ref = { provider: 'chatgpt' as const, fileId: 'file_a', conversationId: 'conv-1' }
    expect(await fetcher(ref)).toEqual({ status: 'resolved', dataUrl: PNG_URL })
    expect(sendMessage.mock.calls.map(call => call[0])).toEqual([2, 1])
    expect(sendMessage.mock.calls[1][1]).toEqual({ type: 'RESOLVE_ASSET', data: { ref } })
    await fetcher(ref)
    expect(sendMessage.mock.calls.map(call => call[0])).toEqual([2, 1, 1])
  })

  it('asks a grok.com tab for Grok images and keeps the remote link when none answers', async () => {
    const { createProviderTabAssetFetcher, prepareExportAssets } =
      await import('../../src/platform/asset-resolution')
    const url = 'https://assets.grok.com/users/u/generated/x.jpg'
    const ref = { provider: 'grok' as const, url }
    tabs = [{ id: 7, url: 'https://grok.com/c/g1' }]
    sendMessage.mockResolvedValue({ data: { status: 'resolved', dataUrl: PNG_URL } })
    expect(await createProviderTabAssetFetcher('g1')(ref)).toEqual({
      status: 'resolved',
      dataUrl: PNG_URL
    })
    expect(vi.mocked(chrome.tabs.query)).toHaveBeenCalledWith({
      url: ['https://grok.com/*', 'https://www.grok.com/*']
    })
    expect(sendMessage).toHaveBeenCalledWith(7, { type: 'RESOLVE_ASSET', data: { ref } })

    tabs = []
    const image = { type: 'image' as const, url, name: 'Fox', assetRef: ref, inlineKey: url }
    const prepared = await prepareExportAssets(
      {
        ...conversation(),
        platform: 'grok',
        messages: [{ id: 'a', role: 'assistant', content: 'x', attachments: [image] }]
      },
      options({ format: 'pdf' })
    )
    expect(prepared.messages[0].attachments?.[0]).toEqual(image)
  })

  it('degrades to placeholders when no provider tab is open', async () => {
    const { prepareExportAssets } = await import('../../src/platform/asset-resolution')
    const prepared = await prepareExportAssets(conversation(), options({ format: 'pdf' }))
    expect(prepared.messages[1].attachments?.[0]).toMatchObject({ url: '', assetStatus: 'failed' })
  })

  it('leaves standalone Markdown and share copies alone', async () => {
    const { prepareExportAssets } = await import('../../src/platform/asset-resolution')
    tabs = [{ id: 1, url: 'https://chatgpt.com/c/conv-1' }]
    const source = conversation()
    expect(await prepareExportAssets(source, options({ archiveBundle: false }))).toBe(source)
    expect(await prepareExportAssets(source, options({ safeShare: true }))).toBe(source)
    expect(sendMessage).not.toHaveBeenCalled()
  })

  it('embeds the image in a ZIP while history receives no bytes or references', async () => {
    const { exportConversationFile } = await import('../../src/platform/export-download')
    tabs = [{ id: 1, url: 'https://chatgpt.com/c/conv-1' }]
    sendMessage.mockResolvedValue({ data: { status: 'resolved', dataUrl: PNG_URL } })
    const blobs: Blob[] = []
    URL.createObjectURL = vi.fn((blob: Blob) => {
      blobs.push(blob)
      return 'blob:test'
    })
    URL.revokeObjectURL = vi.fn()
    const source = conversation()
    await exportConversationFile(source, options())
    const zip = unzipSync(new Uint8Array(await blobs[0].arrayBuffer()))
    expect([...zip['assets/image-1.png']]).toEqual(PNG)
    const markdown = strFromU8(zip['conversation.md'])
    expect(markdown).toContain('](assets/image-1.png)')
    for (const [name, data] of Object.entries(zip)) {
      const text = name.endsWith('.gz') ? '' : strFromU8(data)
      expect(text).not.toContain('file_secret123')
      expect(text).not.toContain('data:image')
    }
    const history = JSON.stringify(sendBackgroundMessage.mock.calls)
    expect(history).not.toContain('data:image')
    // The original conversation object is never mutated.
    expect(source.messages[1].attachments?.[0].url).toBe('')
  })
})
