import { afterEach, describe, expect, it, vi } from 'vitest'
import { GeminiAssetDownloader } from '../../../src/providers/gemini/asset-download'
import { geminiImageDownloadUrl, isGeminiImageUrl } from '../../../src/providers/gemini/images'
import type { GeminiAssetRef } from '../../../src/core/types'

// Synthetic URLs and bytes (not provider captures).
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])
const URL_OK = 'https://lh3.googleusercontent.com/gg/SyntheticToken_abc-123=s512'
const ref: GeminiAssetRef = { provider: 'gemini', url: URL_OK }

const bytes = (body: Uint8Array, init: ResponseInit = {}, finalUrl?: string) => {
  const response = new Response(body as BodyInit, { status: 200, ...init })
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
  const downloader = new GeminiAssetDownloader({
    fetch: fetchMock as unknown as typeof fetch,
    now: () => now,
    maxImageBytes: 64
  })
  return { downloader, fetchMock, advance: (ms: number) => (now += ms) }
}

afterEach(() => vi.restoreAllMocks())

describe('Gemini image URLs', () => {
  it('accepts only the two image hosts with their generated-image paths', () => {
    expect(isGeminiImageUrl(URL_OK)).toBe(true)
    expect(isGeminiImageUrl('https://lh3.google.com/rd-gg/SyntheticToken')).toBe(true)
    expect(isGeminiImageUrl('https://lh3.googleusercontent.com/rd-gg/SyntheticToken')).toBe(true)
    for (const url of [
      'http://lh3.googleusercontent.com/gg/x',
      'https://lh3.googleusercontent.com/a/avatar',
      'https://lh4.googleusercontent.com/gg/x',
      'https://lh3.googleusercontent.com.evil.example/gg/x',
      'https://evil.example/gg/x',
      'https://u:p@lh3.googleusercontent.com/gg/x',
      'https://lh3.googleusercontent.com:444/gg/x',
      'https://lh3.google.com/gg/x',
      'http://googleusercontent.com/image_generation_content/0',
      'https://lh3.googleusercontent.com/gg/ has space',
      null,
      ['https://lh3.googleusercontent.com/gg/x']
    ])
      expect(isGeminiImageUrl(url)).toBe(false)
  })

  it('asks for a bounded 1024 px rendition', () => {
    expect(geminiImageDownloadUrl(URL_OK)).toBe(
      'https://lh3.googleusercontent.com/gg/SyntheticToken_abc-123=s1024-rj'
    )
    expect(geminiImageDownloadUrl('https://lh3.google.com/rd-gg/Tok?x=1#y')).toBe(
      'https://lh3.google.com/rd-gg/Tok=s1024-rj'
    )
    expect(geminiImageDownloadUrl('https://evil.example/gg/x')).toBeNull()
  })
})

describe('Gemini background image download (mocked network)', () => {
  it('downloads with the Google cookies and follows the lh3.google.com redirect', async () => {
    const { downloader, fetchMock } = setup(
      bytes(JPEG, {}, 'https://lh3.google.com/rd-gg/SyntheticToken_abc-123=s1024-rj')
    )
    const outcome = await downloader.download(ref)
    expect(outcome).toEqual({
      status: 'resolved',
      dataUrl: `data:image/jpeg;base64,${Buffer.from(JPEG).toString('base64')}`
    })
    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://lh3.googleusercontent.com/gg/SyntheticToken_abc-123=s1024-rj'
    )
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ credentials: 'include', redirect: 'follow' })
  })

  it('discards the bytes when a redirect leaves the two image hosts', async () => {
    for (const finalUrl of [
      'https://accounts.google.com/ServiceLogin',
      'https://evil.example/rd-gg/x',
      'https://lh3.google.com/not-an-image'
    ]) {
      const { downloader } = setup(bytes(JPEG, {}, finalUrl))
      expect(await downloader.download(ref)).toEqual({
        status: 'failed',
        reason: 'invalid_reference'
      })
    }
  })

  it('rejects invalid references without a request', async () => {
    const { downloader, fetchMock } = setup()
    for (const bad of [
      { provider: 'gemini', url: 'https://evil.example/gg/x' },
      { provider: 'grok', url: URL_OK }
    ] as const)
      expect(await downloader.download(bad)).toEqual({
        status: 'failed',
        reason: 'invalid_reference'
      })
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('rejects HTML sign-in pages, oversized bodies and network failures', async () => {
    const { downloader } = setup(
      bytes(new TextEncoder().encode('<!doctype html><title>Sign in</title>')),
      bytes(new Uint8Array(65)),
      new TypeError('Failed to fetch')
    )
    expect(await downloader.download(ref)).toEqual({
      status: 'failed',
      reason: 'unsupported_type'
    })
    expect(await downloader.download(ref)).toEqual({ status: 'failed', reason: 'too_large' })
    expect(await downloader.download(ref)).toEqual({ status: 'failed', reason: 'network' })
  })

  it('stops asking during a throttle cooldown', async () => {
    const { downloader, fetchMock, advance } = setup(bytes(JPEG, { status: 429 }), bytes(JPEG))
    expect(await downloader.download(ref)).toEqual({ status: 'rate_limited' })
    expect(await downloader.download(ref)).toEqual({ status: 'rate_limited' })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    advance(60_001)
    expect((await downloader.download(ref)).status).toBe('resolved')
  })

  it('never logs the URL', async () => {
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map(level =>
      vi.spyOn(console, level).mockImplementation(() => undefined)
    )
    const { downloader } = setup(new TypeError('x'), bytes(JPEG, {}, 'https://evil.example/'))
    await downloader.download(ref)
    await downloader.download(ref)
    for (const spy of spies) expect(JSON.stringify(spy.mock.calls)).not.toContain('Synthetic')
  })
})
