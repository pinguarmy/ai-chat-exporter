// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import pkg from '../../package.json'
import type { Conversation, ExportOptions } from '../../src/core/types'
import { GEMINI_IMAGE_ORIGINS } from '../../src/providers/gemini/images'

// Synthetic conversation, URLs and bytes (not provider captures).
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]
const PNG_URL = `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`
const IMAGE_URL = 'https://lh3.googleusercontent.com/gg/SyntheticSignedToken'
const EXTENSION = 'chrome-extension://synthetic-id/'

const sendBackgroundMessage = vi.fn(async (_message: unknown): Promise<unknown> => undefined)
vi.mock('../../src/platform/background-messages', () => ({
  sendBackgroundMessage: (message: unknown) => sendBackgroundMessage(message)
}))

const permissions = {
  request: vi.fn(async (_access: unknown) => true),
  contains: vi.fn(async (_access: unknown) => true)
}
const fetchMock = vi.fn(
  async (_url: string, _init?: RequestInit) => new Response(new Uint8Array(PNG))
)

beforeEach(() => {
  vi.resetModules()
  sendBackgroundMessage.mockReset()
  permissions.request.mockReset().mockResolvedValue(true)
  permissions.contains.mockReset().mockResolvedValue(true)
  fetchMock.mockClear()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('chrome', {
    permissions,
    tabs: { query: vi.fn(async () => []), sendMessage: vi.fn() },
    runtime: { id: 'synthetic-id', getURL: (path: string) => EXTENSION + path }
  })
})
afterEach(() => vi.unstubAllGlobals())

const conversation = (): Conversation => ({
  id: 'c',
  title: 'Synthetic',
  url: 'https://gemini.google.com/app/c',
  platform: 'gemini',
  messages: [
    {
      id: 'a',
      role: 'assistant',
      content: 'Picture',
      attachments: [
        { type: 'image', url: '', name: 'Cat', assetRef: { provider: 'gemini', url: IMAGE_URL } }
      ]
    }
  ]
})
const options = (overrides: Partial<ExportOptions> = {}): ExportOptions => ({
  format: 'pdf',
  includeImages: true,
  includeMetadata: false,
  includeCodeBlocks: true,
  ...overrides
})

describe('manifest', () => {
  it('declares the image hosts as optional, never as required host permissions', () => {
    expect(pkg.manifest.optional_host_permissions).toEqual(GEMINI_IMAGE_ORIGINS)
    for (const origin of GEMINI_IMAGE_ORIGINS)
      expect(pkg.manifest.host_permissions).not.toContain(origin)
  })
})

describe('Gemini image access', () => {
  it('is needed only for Gemini PDF/ZIP exports with pending images', async () => {
    const { exportNeedsGeminiImageAccess } = await import('../../src/platform/gemini-image-access')
    expect(exportNeedsGeminiImageAccess(conversation(), options())).toBe(true)
    expect(
      exportNeedsGeminiImageAccess(
        conversation(),
        options({ format: 'markdown', archiveBundle: true })
      )
    ).toBe(true)
    expect(exportNeedsGeminiImageAccess(conversation(), options({ format: 'markdown' }))).toBe(
      false
    )
    expect(exportNeedsGeminiImageAccess(conversation(), options({ includeImages: false }))).toBe(
      false
    )
    expect(exportNeedsGeminiImageAccess(conversation(), options({ safeShare: true }))).toBe(false)
    expect(exportNeedsGeminiImageAccess({ ...conversation(), messages: [] }, options())).toBe(false)
    expect(exportNeedsGeminiImageAccess(null, options())).toBe(false)
  })

  it('requests exactly the two image hosts and reports a decline or a missing API as false', async () => {
    const { requestGeminiImageAccess } = await import('../../src/platform/gemini-image-access')
    expect(await requestGeminiImageAccess()).toBe(true)
    expect(permissions.request).toHaveBeenCalledWith({ origins: GEMINI_IMAGE_ORIGINS })
    permissions.request.mockResolvedValueOnce(false)
    expect(await requestGeminiImageAccess()).toBe(false)
    permissions.request.mockRejectedValueOnce(new Error('needs a user gesture'))
    expect(await requestGeminiImageAccess()).toBe(false)
    vi.stubGlobal('chrome', {})
    expect(await requestGeminiImageAccess()).toBe(false)
  })

  it('downloads in the background only with access, and never without it', async () => {
    const { resolveGeminiAssetHere } = await import('../../src/platform/gemini-image-access')
    const ref = { provider: 'gemini' as const, url: IMAGE_URL }
    expect(await resolveGeminiAssetHere(ref)).toEqual({ status: 'resolved', dataUrl: PNG_URL })
    expect(fetchMock.mock.calls[0][1]?.credentials).toBe('include')

    fetchMock.mockClear()
    permissions.contains.mockResolvedValue(false)
    expect(await resolveGeminiAssetHere(ref)).toEqual({
      status: 'failed',
      reason: 'permission_denied'
    })
    vi.stubGlobal('chrome', {})
    expect(await resolveGeminiAssetHere(ref)).toEqual({
      status: 'failed',
      reason: 'permission_denied'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})

describe('RESOLVE_GEMINI_ASSET background handler', () => {
  it('answers extension pages and refuses provider content scripts', async () => {
    const { handleResolveGeminiAsset } = await import('../../src/background/gemini-assets')
    const data = { ref: { provider: 'gemini', url: IMAGE_URL } }
    expect(await handleResolveGeminiAsset(data, { url: `${EXTENSION}popup.html` })).toEqual({
      data: { status: 'resolved', dataUrl: PNG_URL }
    })
    for (const sender of [{ url: 'https://gemini.google.com/app/c', tab: { id: 1 } }, {}])
      expect(await handleResolveGeminiAsset(data, sender as chrome.runtime.MessageSender)).toEqual({
        error: 'Unauthorized message sender'
      })
    expect(
      await handleResolveGeminiAsset(
        { ref: { provider: 'grok', url: IMAGE_URL } },
        { url: `${EXTENSION}tabs/preview.html` }
      )
    ).toEqual({ data: { status: 'failed', reason: 'invalid_reference' } })
  })
})

describe('Gemini route in prepareExportAssets', () => {
  it('asks the background from pages and embeds the answer', async () => {
    const { prepareExportAssets } = await import('../../src/platform/asset-resolution')
    sendBackgroundMessage.mockResolvedValue({ data: { status: 'resolved', dataUrl: PNG_URL } })
    const prepared = await prepareExportAssets(conversation(), options())
    expect(sendBackgroundMessage).toHaveBeenCalledWith({
      type: 'RESOLVE_GEMINI_ASSET',
      data: { ref: { provider: 'gemini', url: IMAGE_URL } }
    })
    expect(prepared.messages[0].attachments?.[0]).toMatchObject({
      url: PNG_URL,
      assetStatus: 'embedded'
    })
  })

  it('degrades to placeholders when access was declined or the worker does not answer', async () => {
    const { prepareExportAssets } = await import('../../src/platform/asset-resolution')
    for (const answer of [
      { data: { status: 'failed', reason: 'permission_denied' } },
      undefined,
      { error: 'Unauthorized message sender' }
    ]) {
      sendBackgroundMessage.mockResolvedValueOnce(answer)
      const prepared = await prepareExportAssets(conversation(), options())
      expect(prepared.messages[0].attachments?.[0]).toMatchObject({
        url: '',
        assetStatus: 'failed'
      })
    }
    sendBackgroundMessage.mockRejectedValueOnce(new Error('no receiver'))
    const prepared = await prepareExportAssets(conversation(), options())
    expect(prepared.messages[0].attachments?.[0]).toMatchObject({ url: '', assetStatus: 'failed' })
  })

  it('uses the injected route inside the background worker', async () => {
    const { prepareExportAssets } = await import('../../src/platform/asset-resolution')
    const resolveGeminiAsset = vi.fn(async () => ({
      status: 'resolved' as const,
      dataUrl: PNG_URL
    }))
    await prepareExportAssets(conversation(), options(), { resolveGeminiAsset })
    expect(resolveGeminiAsset).toHaveBeenCalledTimes(1)
    expect(sendBackgroundMessage).not.toHaveBeenCalled()
  })
})
