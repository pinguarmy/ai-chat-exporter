import { afterEach, describe, expect, it, vi } from 'vitest'
import { GrokAssetDownloader, isGrokAssetUrl } from '../../../src/providers/grok-asset-download'
import type { GrokAssetRef } from '../../../src/core/types'

// Synthetic URLs and bytes (not provider captures).
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
const URL_OK = 'https://assets.grok.com/users/u-synthetic/generated/g1/image.jpg'
const ref: GrokAssetRef = { provider: 'grok', url: URL_OK }

const bytes = (body: Uint8Array, init: ResponseInit = {}, finalUrl?: string) => {
  const response = new Response(body as BodyInit, {
    status: 200,
    headers: { 'content-type': 'application/octet-stream' },
    ...init
  })
  if (finalUrl) Object.defineProperty(response, 'url', { value: finalUrl })
  return response
}

function setup(...responses: Array<Response | Error>) {
  const queue = [...responses]
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => {
    const next = queue.shift()
    if (!next) throw new Error('unexpected request')
    if (next instanceof Error) throw next
    return next
  })
  let now = 1_000
  const downloader = new GrokAssetDownloader({
    fetch: fetchMock as unknown as typeof fetch,
    now: () => now,
    maxImageBytes: 64
  })
  return { downloader, fetchMock, advance: (ms: number) => (now += ms) }
}

afterEach(() => vi.restoreAllMocks())

describe('Grok export-time image download (mocked network)', () => {
  it('accepts only https assets.grok.com URLs', () => {
    expect(isGrokAssetUrl(URL_OK)).toBe(true)
    for (const url of [
      'http://assets.grok.com/x.png',
      'https://assets.grok.com.evil.example/x.png',
      'https://evil.example/assets.grok.com/x.png',
      'https://user:pw@assets.grok.com/x.png',
      'https://assets.grok.com:8443/x.png',
      'javascript:alert(1)',
      42
    ])
      expect(isGrokAssetUrl(url)).toBe(false)
  })

  it('downloads with the page cookies and labels bytes by sniffing', async () => {
    const { downloader, fetchMock } = setup(bytes(PNG))
    expect(await downloader.download(ref)).toEqual({
      status: 'resolved',
      dataUrl: `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`
    })
    expect(fetchMock.mock.calls[0][0]).toBe(URL_OK)
    expect(fetchMock.mock.calls[0][1]?.credentials).toBe('include')
  })

  it('retries once without cookies when the credentialed read fails CORS', async () => {
    const { downloader, fetchMock } = setup(new TypeError('Failed to fetch'), bytes(PNG))
    expect((await downloader.download(ref)).status).toBe('resolved')
    expect(fetchMock.mock.calls.map(call => call[1]?.credentials)).toEqual(['include', 'omit'])
  })

  it('fails as a network error when both reads fail (the remote link stays)', async () => {
    const { downloader } = setup(new TypeError('Failed to fetch'), new TypeError('x'))
    expect(await downloader.download(ref)).toEqual({ status: 'failed', reason: 'network' })
  })

  it('rejects references off assets.grok.com without any request', async () => {
    const { downloader, fetchMock } = setup()
    for (const bad of [
      { provider: 'grok', url: 'https://evil.example/x.png' },
      { provider: 'chatgpt', fileId: 'file_x' }
    ] as const)
      expect(await downloader.download(bad)).toEqual({
        status: 'failed',
        reason: 'invalid_reference'
      })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects a redirect that leaves assets.grok.com', async () => {
    const { downloader } = setup(bytes(PNG, {}, 'https://evil.example/x.png'))
    expect(await downloader.download(ref)).toEqual({
      status: 'failed',
      reason: 'invalid_reference'
    })
  })

  it('rejects non-raster bytes, oversized bodies and error statuses', async () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>')
    const { downloader } = setup(bytes(svg), bytes(new Uint8Array(65)), bytes(PNG, { status: 403 }))
    expect(await downloader.download(ref)).toEqual({
      status: 'failed',
      reason: 'unsupported_type'
    })
    expect(await downloader.download(ref)).toEqual({ status: 'failed', reason: 'too_large' })
    expect(await downloader.download(ref)).toEqual({ status: 'failed', reason: 'unavailable' })
  })

  it('stops asking during a throttle cooldown', async () => {
    const { downloader, fetchMock, advance } = setup(
      bytes(PNG, { status: 429, headers: { 'retry-after': '5' } }),
      bytes(PNG)
    )
    expect(await downloader.download(ref)).toEqual({ status: 'rate_limited', retryAfterMs: 5000 })
    expect(await downloader.download(ref)).toEqual({ status: 'rate_limited' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    advance(5001)
    expect((await downloader.download(ref)).status).toBe('resolved')
  })

  it('never logs the URL', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(level =>
      vi.spyOn(console, level).mockImplementation(() => undefined)
    )
    const { downloader } = setup(new TypeError('x'), new TypeError('y'), bytes(PNG))
    await downloader.download(ref)
    await downloader.download(ref)
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain('grok.com')
  })
})
