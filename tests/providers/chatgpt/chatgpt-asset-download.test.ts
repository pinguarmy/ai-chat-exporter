import { describe, expect, it, vi } from 'vitest'
import { ChatGptAssetDownloader } from '../../../src/providers/chatgpt-asset-download'
import type { ChatGptAssetRef } from '../../../src/core/types'

// Synthetic byte fixtures (not provider captures).
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')
const ORIGIN = 'https://chatgpt.com'
const ref: ChatGptAssetRef = {
  provider: 'chatgpt',
  fileId: 'file_abc123',
  conversationId: 'conv-1'
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })
const bytes = (body: Uint8Array, type = 'application/octet-stream', status = 200) =>
  new Response(body as BodyInit, { status, headers: { 'content-type': type } })

function setup(...responses: Array<Response | (() => Promise<Response>)>) {
  const queue = [...responses]
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
    const next = queue.shift()
    if (!next) throw new Error('unexpected request')
    return typeof next === 'function' ? next() : next
  })
  const resetAccessToken = vi.fn()
  let now = 1_000
  const downloader = new ChatGptAssetDownloader({
    origin: ORIGIN,
    getAccessToken: async () => 'token',
    resetAccessToken,
    fetch: fetchMock as unknown as typeof fetch,
    now: () => now
  })
  return { downloader, fetchMock, resetAccessToken, advance: (ms: number) => (now += ms) }
}

const success = (url = '/backend-api/estuary/content?id=file_abc123&sig=s') =>
  json({ status: 'success', download_url: url, file_name: 'x.png', mime_type: 'image/png' })

describe('ChatGPT export-time image download (mocked network)', () => {
  it('returns a sniffed data URL for octet-stream bytes', async () => {
    const { downloader, fetchMock } = setup(success(), bytes(PNG))
    const outcome = await downloader.download(ref)
    expect(outcome).toEqual({
      status: 'resolved',
      dataUrl: `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`
    })
    const [metaUrl, metaInit] = fetchMock.mock.calls[0]
    expect(metaUrl).toBe(
      `${ORIGIN}/backend-api/files/download/file_abc123?conversation_id=conv-1&inline=false`
    )
    expect(new Headers(metaInit?.headers).get('Authorization')).toBe('Bearer token')
    const [byteUrl, byteInit] = fetchMock.mock.calls[1]
    expect(byteUrl).toBe(`${ORIGIN}/backend-api/estuary/content?id=file_abc123&sig=s`)
    expect(byteInit?.credentials).toBe('include')
    expect(new Headers(byteInit?.headers).get('Authorization')).toBeNull()
  })

  it('accepts JPEG and labels it by its bytes, not the response type', async () => {
    const { downloader } = setup(success(), bytes(JPEG, 'image/png'))
    const outcome = await downloader.download(ref)
    expect(outcome.status === 'resolved' && outcome.dataUrl.startsWith('data:image/jpeg;')).toBe(
      true
    )
  })

  it('rejects SVG and other non-raster bytes', async () => {
    const { downloader } = setup(success(), bytes(SVG, 'image/svg+xml'))
    expect(await downloader.download(ref)).toEqual({ status: 'failed', reason: 'unsupported_type' })
  })

  it('reports a provider error status without throwing', async () => {
    const { downloader } = setup(json({ status: 'error', error_code: 'file_not_found' }))
    expect(await downloader.download(ref)).toEqual({ status: 'failed', reason: 'unavailable' })
  })

  it('refuses download URLs on other hosts', async () => {
    const { downloader, fetchMock } = setup(success('https://evil.example/x.png'))
    expect(await downloader.download(ref)).toEqual({
      status: 'failed',
      reason: 'invalid_reference'
    })
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('rejects oversized images by header and by streamed size', async () => {
    const big = new Uint8Array(16 * 1024 * 1024)
    big.set(PNG)
    const declared = setup(
      success(),
      new Response(PNG as BodyInit, { headers: { 'content-length': String(big.length) } })
    )
    expect(await declared.downloader.download(ref)).toEqual({
      status: 'failed',
      reason: 'too_large'
    })
    const streamed = setup(success(), bytes(big))
    expect(await streamed.downloader.download(ref)).toEqual({
      status: 'failed',
      reason: 'too_large'
    })
  })

  it('stops on 429 and answers from a cooldown without new requests', async () => {
    const { downloader, fetchMock, advance } = setup(
      json({}, 429, { 'retry-after': '30' }),
      success(),
      bytes(PNG)
    )
    expect(await downloader.download(ref)).toEqual({ status: 'rate_limited', retryAfterMs: 30_000 })
    expect(await downloader.download(ref)).toEqual({ status: 'rate_limited' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    advance(30_001)
    expect((await downloader.download(ref)).status).toBe('resolved')
  })

  it('maps a timeout to a timeout failure', async () => {
    const { downloader } = setup(async () => {
      throw new DOMException('timed out', 'TimeoutError')
    })
    expect(await downloader.download(ref)).toEqual({ status: 'failed', reason: 'timeout' })
  })

  it('refreshes an expired token once', async () => {
    const { downloader, resetAccessToken } = setup(json({}, 401), success(), bytes(PNG))
    expect((await downloader.download(ref)).status).toBe('resolved')
    expect(resetAccessToken).toHaveBeenCalledTimes(1)
  })

  it('never puts an unsafe file id into a request path', async () => {
    const { downloader, fetchMock } = setup()
    expect(await downloader.download({ ...ref, fileId: 'file_a/../../x' })).toEqual({
      status: 'failed',
      reason: 'invalid_reference'
    })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('does not log references or URLs', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(level =>
      vi.spyOn(console, level).mockImplementation(() => undefined)
    )
    const { downloader } = setup(success(), bytes(SVG))
    await downloader.download(ref)
    const logged = JSON.stringify(spies.flatMap(spy => spy.mock.calls))
    expect(logged).not.toContain('file_abc123')
    expect(logged).not.toContain('sig=')
    for (const spy of spies) spy.mockRestore()
  })
})
