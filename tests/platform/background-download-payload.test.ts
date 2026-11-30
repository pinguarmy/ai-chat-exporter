import { afterEach, describe, expect, it, vi } from 'vitest'
import { downloadBackgroundPayload } from '../../src/platform/download-completion'

function mockDownloads() {
  let onChanged!: (delta: chrome.downloads.DownloadDelta) => void
  const download = vi.fn(async (_options: chrome.downloads.DownloadOptions) => 42)
  const cancel = vi.fn(async (_id: number) => {})
  const addListener = vi.fn((listener: typeof onChanged) => {
    onChanged = listener
  })
  vi.stubGlobal('chrome', {
    downloads: { download, cancel, onChanged: { addListener, removeListener: vi.fn() } }
  })
  return {
    download,
    cancel,
    addListener,
    complete: () => onChanged({ id: 42, state: { current: 'complete' } })
  }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

const options = {
  filename: 'exports/conversation.md',
  saveAs: false,
  conflictAction: 'overwrite'
} as const
const markdown = 'Unicode text: 中文 👋'

describe('background download URL scheme', () => {
  it('keeps the Firefox Blob URL and its Markdown readable until the browser completes', async () => {
    vi.stubEnv('BROWSER', 'firefox')
    const { download, addListener, complete } = mockDownloads()
    const promise = downloadBackgroundPayload(markdown, 'text/markdown', options)
    await vi.waitFor(() => expect(addListener).toHaveBeenCalledOnce())
    const [{ url }] = download.mock.calls[0]
    expect(url).toMatch(/^blob:/)
    expect(download).toHaveBeenCalledWith({ ...options, url })
    const response = await fetch(url)
    expect(response.headers.get('content-type')).toBe('text/markdown')
    expect(await response.text()).toBe(markdown)
    complete()
    await expect(promise).resolves.toBe(42)
    await expect(fetch(url)).rejects.toThrow()
  })

  it('revokes the Firefox archive URL after a failed request and preserves the error', async () => {
    vi.stubEnv('BROWSER', 'firefox')
    const { download } = mockDownloads()
    const bytes = new Uint8Array([0x50, 0x4b, 0, 255])
    const rejection = new Error('Request denied')
    download.mockImplementationOnce(async ({ url }) => {
      const response = await fetch(url)
      expect(response.headers.get('content-type')).toBe('application/zip')
      expect(new Uint8Array(await response.arrayBuffer())).toEqual(bytes)
      throw rejection
    })
    await expect(
      downloadBackgroundPayload(bytes, 'application/zip', { filename: 'archive.zip' })
    ).rejects.toBe(rejection)
    const [{ url }] = download.mock.calls[0]
    await expect(fetch(url)).rejects.toThrow()
  })

  it('revokes the Firefox Blob URL when the queue cancels the browser download', async () => {
    vi.stubEnv('BROWSER', 'firefox')
    const { download, addListener, cancel } = mockDownloads()
    const controller = new AbortController()
    const promise = downloadBackgroundPayload(markdown, 'text/markdown', options, {
      signal: controller.signal
    })
    const assertion = expect(promise).rejects.toThrow('Export cancelled')
    await vi.waitFor(() => expect(addListener).toHaveBeenCalledOnce())
    const [{ url }] = download.mock.calls[0]
    controller.abort()
    await assertion
    expect(cancel).toHaveBeenCalledWith(42)
    await expect(fetch(url)).rejects.toThrow()
  })

  it('downloads the original bytes in a Chromium worker without object URL APIs', async () => {
    vi.stubEnv('BROWSER', 'chrome')
    vi.stubGlobal('URL', {})
    const { download, addListener, complete } = mockDownloads()
    const bytes = new Uint8Array([0x50, 0x4b, 0, 255])
    const promise = downloadBackgroundPayload(bytes, 'application/zip', { filename: 'archive.zip' })
    await vi.waitFor(() => expect(addListener).toHaveBeenCalledOnce())
    expect(download).toHaveBeenCalledWith({
      filename: 'archive.zip',
      url: 'data:application/zip;base64,UEsA/w=='
    })
    complete()
    await expect(promise).resolves.toBe(42)
  })
})
