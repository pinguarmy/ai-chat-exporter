import { describe, expect, it, vi } from 'vitest'
import {
  ASSET_LIMITS,
  hasPendingAssets,
  markPendingAssetsFailed,
  resolveConversationAssets,
  shouldResolveExportAssets,
  type AssetFetcher
} from '../../../src/core/asset-resolution'
import type { Attachment, Conversation, ExportOptions } from '../../../src/core/types'

// Synthetic conversation and bytes (not provider captures).
const PNG_URL = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]).toString('base64')}`
const image = (fileId: string): Attachment => ({
  type: 'image',
  url: '',
  name: 'Image',
  assetRef: { provider: 'chatgpt', fileId, conversationId: 'c' }
})
const conversation = (attachments: Attachment[][]): Conversation => ({
  id: 'c',
  title: 'Synthetic',
  url: 'https://chatgpt.com/c/c',
  platform: 'chatgpt',
  messages: attachments.map((list, index) => ({
    id: `m${index}`,
    role: 'assistant',
    content: '',
    attachments: list
  }))
})

describe('export-time asset resolution', () => {
  it('runs only for PDF/ZIP with images on and never for share copies', () => {
    const base = { includeImages: true, safeShare: false } as ExportOptions
    expect(shouldResolveExportAssets({ ...base, format: 'pdf' })).toBe(true)
    expect(shouldResolveExportAssets({ ...base, format: 'markdown', archiveBundle: true })).toBe(
      true
    )
    expect(shouldResolveExportAssets({ ...base, format: 'markdown' })).toBe(false)
    expect(shouldResolveExportAssets({ ...base, format: 'pdf', includeImages: false })).toBe(false)
    expect(shouldResolveExportAssets({ ...base, format: 'pdf', safeShare: true })).toBe(false)
  })

  it('downloads each reference once and keeps the original untouched', async () => {
    const source = conversation([[image('file_a'), image('file_b')], [image('file_a')]])
    const fetcher = vi.fn<AssetFetcher>(async ref =>
      'fileId' in ref && ref.fileId === 'file_a'
        ? { status: 'resolved', dataUrl: PNG_URL }
        : { status: 'failed', reason: 'unavailable' }
    )
    const { conversation: resolved, summary } = await resolveConversationAssets(source, fetcher)
    expect(fetcher).toHaveBeenCalledTimes(2)
    expect(resolved.messages[0].attachments?.map(a => [a.url, a.assetStatus])).toEqual([
      [PNG_URL, 'embedded'],
      ['', 'failed']
    ])
    expect(resolved.messages[0].attachments?.[1].assetFailure).toBe('unavailable')
    expect(resolved.messages[1].attachments?.[0]).toMatchObject({
      url: PNG_URL,
      assetStatus: 'embedded'
    })
    expect(summary).toMatchObject({ embedded: 1, failed: 1, rateLimited: false })
    expect(hasPendingAssets(source)).toBe(true)
    expect(source.messages[0].attachments?.[0].url).toBe('')
    expect(hasPendingAssets(resolved)).toBe(false)
  })

  it('stops requesting after a throttle and leaves the rest unresolved', async () => {
    const source = conversation([[image('file_a'), image('file_b'), image('file_c')]])
    const fetcher = vi.fn<AssetFetcher>(async () => ({ status: 'rate_limited' }))
    const { conversation: resolved, summary } = await resolveConversationAssets(source, fetcher, {
      limits: { ...ASSET_LIMITS, concurrency: 1 }
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
    expect(summary.rateLimited).toBe(true)
    expect(resolved.messages[0].attachments?.every(a => a.assetStatus === 'failed')).toBe(true)
  })

  it('rejects data that is not a raster image and enforces the size budgets', async () => {
    const source = conversation([[image('file_svg'), image('file_a'), image('file_b')]])
    const fetcher: AssetFetcher = async ref =>
      'fileId' in ref && ref.fileId === 'file_svg'
        ? { status: 'resolved', dataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' }
        : { status: 'resolved', dataUrl: PNG_URL }
    const { conversation: resolved, summary } = await resolveConversationAssets(source, fetcher, {
      limits: { maxImageBytes: 100, maxConversationBytes: 12, concurrency: 1 }
    })
    expect(resolved.messages[0].attachments?.map(a => a.assetStatus)).toEqual([
      'failed',
      'embedded',
      'failed'
    ])
    expect(summary.reasons).toEqual({ unsupported_type: 1, conversation_budget: 1 })
  })

  it('treats a throwing fetcher as one failed image', async () => {
    const source = conversation([[image('file_a')]])
    const { conversation: resolved } = await resolveConversationAssets(source, async () => {
      throw new Error('boom')
    })
    expect(resolved.messages[0].attachments?.[0].assetStatus).toBe('failed')
  })

  it('propagates cancellation', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(
      resolveConversationAssets(conversation([[image('file_a')]]), vi.fn(), {
        signal: controller.signal
      })
    ).rejects.toThrow('Export cancelled')
  })

  it('marks pending images failed without touching other attachments', () => {
    const marked = markPendingAssetsFailed(
      conversation([[image('file_a'), { type: 'image', url: 'https://images.example/x.png' }]])
    )
    expect(marked.messages[0].attachments?.map(a => a.assetStatus)).toEqual(['failed', undefined])
  })
})
