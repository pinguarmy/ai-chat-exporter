// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import pkg from '../../package.json'
import type { Conversation, ExportOptions } from '../../src/core/types'
import { CHATGPT_WEB_IMAGE_ORIGINS } from '../../src/core/dil-images'
import { GEMINI_IMAGE_ORIGINS } from '../../src/providers/gemini/images'

// Synthetic conversation, URLs and bytes (not provider captures).
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]
const PNG_URL = `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`
const IMAGE_URL = 'https://lh3.googleusercontent.com/gg/SyntheticSignedToken'
const WEB_IMAGE_URL = 'https://images.openai.com/static-rsc-4/SYNTHETIC-thumb?purpose=inline'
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

const webImageConversation = (): Conversation => ({
  id: 'w',
  title: 'Synthetic',
  url: 'https://chatgpt.com/c/w',
  platform: 'chatgpt',
  messages: [
    {
      id: 'a',
      role: 'assistant',
      content: `![Spring](${WEB_IMAGE_URL}#ace-max-width=340)`,
      attachments: [
        {
          type: 'image',
          url: WEB_IMAGE_URL,
          name: 'Spring',
          assetRef: { provider: 'chatgpt', kind: 'web-image', url: WEB_IMAGE_URL },
          inlineKey: WEB_IMAGE_URL
        }
      ]
    }
  ]
})
const webRef = { provider: 'chatgpt' as const, kind: 'web-image' as const, url: WEB_IMAGE_URL }

describe('manifest', () => {
  it('declares the image hosts as optional, never as required host permissions', () => {
    const hosts = [...GEMINI_IMAGE_ORIGINS, ...CHATGPT_WEB_IMAGE_ORIGINS]
    expect(pkg.manifest.optional_host_permissions).toEqual(hosts)
    for (const origin of hosts) expect(pkg.manifest.host_permissions).not.toContain(origin)
  })
})

describe('image host access', () => {
  it('is needed only for PDF/ZIP exports with pending images, per provider', async () => {
    const { exportImageHostOrigins } = await import('../../src/platform/image-host-access')
    expect(exportImageHostOrigins(conversation(), options())).toEqual(GEMINI_IMAGE_ORIGINS)
    expect(exportImageHostOrigins(webImageConversation(), options())).toEqual(
      CHATGPT_WEB_IMAGE_ORIGINS
    )
    expect(
      exportImageHostOrigins(conversation(), options({ format: 'markdown', archiveBundle: true }))
    ).toEqual(GEMINI_IMAGE_ORIGINS)
    for (const target of [conversation(), webImageConversation()]) {
      expect(exportImageHostOrigins(target, options({ format: 'markdown' }))).toEqual([])
      expect(exportImageHostOrigins(target, options({ includeImages: false }))).toEqual([])
      expect(exportImageHostOrigins(target, options({ safeShare: true }))).toEqual([])
      expect(exportImageHostOrigins({ ...target, messages: [] }, options())).toEqual([])
    }
    expect(exportImageHostOrigins(null, options())).toEqual([])
  })

  it('requests exactly the hosts the export needs and reports a decline or a missing API as false', async () => {
    const { requestExportImageHostAccess } = await import('../../src/platform/image-host-access')
    expect(await requestExportImageHostAccess(conversation(), options())).toBe(true)
    expect(permissions.request).toHaveBeenLastCalledWith({ origins: GEMINI_IMAGE_ORIGINS })
    expect(await requestExportImageHostAccess(webImageConversation(), options())).toBe(true)
    expect(permissions.request).toHaveBeenLastCalledWith({ origins: CHATGPT_WEB_IMAGE_ORIGINS })
    permissions.request.mockClear()
    // Nothing to download: no prompt at all.
    expect(
      requestExportImageHostAccess(webImageConversation(), options({ format: 'markdown' }))
    ).toBeUndefined()
    expect(permissions.request).not.toHaveBeenCalled()
    permissions.request.mockResolvedValueOnce(false)
    expect(await requestExportImageHostAccess(conversation(), options())).toBe(false)
    permissions.request.mockRejectedValueOnce(new Error('needs a user gesture'))
    expect(await requestExportImageHostAccess(conversation(), options())).toBe(false)
    vi.stubGlobal('chrome', {})
    expect(await requestExportImageHostAccess(conversation(), options())).toBe(false)
  })

  it('downloads in the background only with access, and never without it', async () => {
    const { resolveBackgroundAssetHere } = await import('../../src/platform/image-host-access')
    const ref = { provider: 'gemini' as const, url: IMAGE_URL }
    expect(await resolveBackgroundAssetHere(ref)).toEqual({ status: 'resolved', dataUrl: PNG_URL })
    expect(fetchMock.mock.calls[0][1]?.credentials).toBe('include')
    expect(permissions.contains).toHaveBeenLastCalledWith({ origins: GEMINI_IMAGE_ORIGINS })

    fetchMock.mockClear()
    permissions.contains.mockResolvedValue(false)
    for (const denied of [ref, webRef])
      expect(await resolveBackgroundAssetHere(denied)).toEqual({
        status: 'failed',
        reason: 'permission_denied'
      })
    vi.stubGlobal('chrome', {})
    expect(await resolveBackgroundAssetHere(ref)).toEqual({
      status: 'failed',
      reason: 'permission_denied'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('downloads a ChatGPT web image without cookies, from images.openai.com only', async () => {
    const { resolveBackgroundAssetHere } = await import('../../src/platform/image-host-access')
    expect(await resolveBackgroundAssetHere(webRef)).toEqual({
      status: 'resolved',
      dataUrl: PNG_URL
    })
    expect(fetchMock.mock.calls[0][0]).toBe(WEB_IMAGE_URL)
    expect(fetchMock.mock.calls[0][1]?.credentials).toBe('omit')
    expect(permissions.contains).toHaveBeenLastCalledWith({ origins: CHATGPT_WEB_IMAGE_ORIGINS })

    fetchMock.mockClear()
    for (const url of [
      'http://images.openai.com/a.jpg',
      'https://images.openai.com.example.invalid/a.jpg',
      'https://example.invalid/a.jpg',
      'https://user@images.openai.com/a.jpg',
      'https://images.openai.com:8443/a.jpg'
    ])
      expect(await resolveBackgroundAssetHere({ ...webRef, url })).toEqual({
        status: 'failed',
        reason: 'invalid_reference'
      })
    expect(fetchMock).not.toHaveBeenCalled()

    // A redirect that leaves the host: the bytes are discarded.
    const redirected = new Response(new Uint8Array(PNG))
    Object.defineProperty(redirected, 'url', { value: 'https://example.invalid/a.png' })
    fetchMock.mockResolvedValueOnce(redirected)
    expect(await resolveBackgroundAssetHere(webRef)).toEqual({
      status: 'failed',
      reason: 'invalid_reference'
    })
    // Not an image.
    fetchMock.mockResolvedValueOnce(new Response('<html></html>'))
    expect(await resolveBackgroundAssetHere(webRef)).toEqual({
      status: 'failed',
      reason: 'unsupported_type'
    })
  })
})

describe('RESOLVE_BACKGROUND_ASSET background handler', () => {
  it('answers extension pages and refuses provider content scripts', async () => {
    const { handleResolveBackgroundAsset } = await import('../../src/background/image-host-assets')
    for (const ref of [{ provider: 'gemini', url: IMAGE_URL }, webRef])
      expect(
        await handleResolveBackgroundAsset({ ref }, { url: `${EXTENSION}popup.html` })
      ).toEqual({ data: { status: 'resolved', dataUrl: PNG_URL } })
    const data = { ref: webRef }
    for (const sender of [{ url: 'https://chatgpt.com/c/w', tab: { id: 1 } }, {}])
      expect(
        await handleResolveBackgroundAsset(data, sender as chrome.runtime.MessageSender)
      ).toEqual({ error: 'Unauthorized message sender' })
    for (const ref of [
      { provider: 'grok', url: IMAGE_URL },
      { provider: 'chatgpt', fileId: 'file-synthetic' },
      { provider: 'chatgpt', kind: 'other', url: WEB_IMAGE_URL }
    ])
      expect(
        await handleResolveBackgroundAsset({ ref }, { url: `${EXTENSION}tabs/preview.html` })
      ).toEqual({ data: { status: 'failed', reason: 'invalid_reference' } })
  })
})

describe('background route in prepareExportAssets', () => {
  it('asks the background from pages and embeds the answer', async () => {
    const { prepareExportAssets } = await import('../../src/platform/asset-resolution')
    sendBackgroundMessage.mockResolvedValue({ data: { status: 'resolved', dataUrl: PNG_URL } })
    const prepared = await prepareExportAssets(conversation(), options())
    expect(sendBackgroundMessage).toHaveBeenCalledWith({
      type: 'RESOLVE_BACKGROUND_ASSET',
      data: { ref: { provider: 'gemini', url: IMAGE_URL } }
    })
    expect(prepared.messages[0].attachments?.[0]).toMatchObject({
      url: PNG_URL,
      assetStatus: 'embedded'
    })
    const web = await prepareExportAssets(webImageConversation(), options())
    expect(sendBackgroundMessage).toHaveBeenLastCalledWith({
      type: 'RESOLVE_BACKGROUND_ASSET',
      data: { ref: webRef }
    })
    expect(web.messages[0].attachments?.[0]).toMatchObject({
      url: PNG_URL,
      assetStatus: 'embedded'
    })
  })

  it('degrades to placeholders when access was declined or the worker does not answer', async () => {
    const { prepareExportAssets } = await import('../../src/platform/asset-resolution')
    for (const target of [conversation, webImageConversation]) {
      for (const answer of [
        { data: { status: 'failed', reason: 'permission_denied' } },
        undefined,
        { error: 'Unauthorized message sender' }
      ]) {
        sendBackgroundMessage.mockResolvedValueOnce(answer)
        const prepared = await prepareExportAssets(target(), options())
        expect(prepared.messages[0].attachments?.[0]).toMatchObject({
          url: '',
          assetStatus: 'failed'
        })
      }
      sendBackgroundMessage.mockRejectedValueOnce(new Error('no receiver'))
      const prepared = await prepareExportAssets(target(), options())
      expect(prepared.messages[0].attachments?.[0]).toMatchObject({
        url: '',
        assetStatus: 'failed'
      })
    }
  })

  it('uses the injected route inside the background worker', async () => {
    const { prepareExportAssets } = await import('../../src/platform/asset-resolution')
    const resolveBackgroundAsset = vi.fn(async () => ({
      status: 'resolved' as const,
      dataUrl: PNG_URL
    }))
    await prepareExportAssets(conversation(), options(), { resolveBackgroundAsset })
    await prepareExportAssets(webImageConversation(), options(), { resolveBackgroundAsset })
    expect(resolveBackgroundAsset).toHaveBeenCalledTimes(2)
    expect(sendBackgroundMessage).not.toHaveBeenCalled()
  })
})
