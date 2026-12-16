/**
 * Download one ChatGPT image for export, from the ChatGPT page itself
 * (same origin, the user's own cookies and the parser's in-memory token).
 *
 * Flow (taken from other open-source exporters; the endpoint is private and
 * undocumented, so every step is checked defensively):
 *   GET /backend-api/files/download/{fileId}?conversation_id=…&inline=false
 *     -> { status: "success", download_url, … } | { status: "error", … }
 *   GET download_url (same origin, cookies) -> image bytes, possibly typed
 *     application/octet-stream, so the type is decided by magic bytes.
 *
 * Never logs file ids, URLs or bytes. A throttle starts a cooldown during
 * which every request answers `rate_limited` without touching the network.
 */
import type { AttachmentAssetRef } from '../core/types'
import { ASSET_LIMITS, type AssetFetchOutcome } from '../core/asset-resolution'
import { rasterImageDataUrl } from '../core/image-bytes'
import {
  isProviderRateLimitError,
  isProviderThrottleResponse,
  retryAfterMsFromResponse
} from '../core/provider-rate-limit'
import { isChatGptFileId } from './chatgpt-images'

const CONVERSATION_ID = /^[A-Za-z0-9-]{1,100}$/
const DEFAULT_COOLDOWN_MS = 60_000

export interface ChatGptAssetDownloaderDeps {
  origin: string
  getAccessToken: () => Promise<string>
  resetAccessToken: () => Promise<void> | void
  fetch?: typeof fetch
  now?: () => number
  metadataTimeoutMs?: number
  downloadTimeoutMs?: number
  maxImageBytes?: number
}

class AssetFailure extends Error {
  constructor(readonly outcome: AssetFetchOutcome) {
    super('asset download failed')
  }
}

const failed = (reason: Extract<AssetFetchOutcome, { status: 'failed' }>['reason']) =>
  new AssetFailure({ status: 'failed', reason })

async function readLimited(response: Response, max: number): Promise<Uint8Array> {
  const declared = Number(response.headers?.get?.('content-length'))
  if (Number.isFinite(declared) && declared > max) throw failed('too_large')
  const reader = response.body?.getReader?.()
  if (!reader) {
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.length > max) throw failed('too_large')
    return bytes
  }
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.length
    if (total > max) {
      await reader.cancel().catch(() => undefined)
      throw failed('too_large')
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  return bytes
}

export class ChatGptAssetDownloader {
  private cooldownUntil = 0

  constructor(private readonly deps: ChatGptAssetDownloaderDeps) {}

  private get fetch(): typeof fetch {
    return this.deps.fetch ?? globalThis.fetch.bind(globalThis)
  }

  private now(): number {
    return this.deps.now?.() ?? Date.now()
  }

  private throttled(response: Response): AssetFailure {
    const retryAfterMs = retryAfterMsFromResponse(response, this.now())
    this.cooldownUntil = this.now() + (retryAfterMs ?? DEFAULT_COOLDOWN_MS)
    return new AssetFailure(
      retryAfterMs === undefined
        ? { status: 'rate_limited' }
        : { status: 'rate_limited', retryAfterMs }
    )
  }

  async download(ref: AttachmentAssetRef): Promise<AssetFetchOutcome> {
    if (ref?.provider !== 'chatgpt' || !isChatGptFileId(ref.fileId))
      return { status: 'failed', reason: 'invalid_reference' }
    if (this.now() < this.cooldownUntil) return { status: 'rate_limited' }
    try {
      const downloadUrl = await this.downloadUrl(ref)
      return { status: 'resolved', dataUrl: await this.bytes(downloadUrl) }
    } catch (error) {
      if (error instanceof AssetFailure) return error.outcome
      if (isProviderRateLimitError(error)) {
        this.cooldownUntil = this.now() + DEFAULT_COOLDOWN_MS
        return { status: 'rate_limited' }
      }
      const name = error instanceof Error ? error.name : ''
      return {
        status: 'failed',
        reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network'
      }
    }
  }

  private async downloadUrl(ref: AttachmentAssetRef): Promise<URL> {
    const { origin } = this.deps
    const params = new URLSearchParams()
    if (ref.conversationId && CONVERSATION_ID.test(ref.conversationId))
      params.set('conversation_id', ref.conversationId)
    params.set('inline', 'false')
    const endpoint = `${origin}/backend-api/files/download/${encodeURIComponent(ref.fileId)}?${params}`

    let response: Response | undefined
    for (let attempt = 0; attempt < 2; attempt++) {
      const token = await this.deps.getAccessToken()
      response = await this.fetch(endpoint, {
        credentials: 'include',
        signal: AbortSignal.timeout(this.deps.metadataTimeoutMs ?? 15_000),
        headers: { Accept: 'application/json', Authorization: 'Bearer ' + token }
      })
      if (response.status === 401 && attempt === 0) {
        await this.deps.resetAccessToken()
        continue
      }
      break
    }
    if (!response) throw failed('unavailable')
    if (isProviderThrottleResponse(response)) throw this.throttled(response)
    if (!response.ok) throw failed('unavailable')
    let body: unknown
    try {
      body = await response.json()
    } catch {
      throw failed('unavailable')
    }
    const record = (body && typeof body === 'object' ? body : {}) as {
      status?: unknown
      download_url?: unknown
    }
    if (record.status !== 'success' || typeof record.download_url !== 'string')
      throw failed('unavailable')

    let url: URL
    try {
      url = new URL(record.download_url, origin)
    } catch {
      throw failed('invalid_reference')
    }
    const sameOrigin = url.origin === origin
    const fileHost = url.protocol === 'https:' && url.hostname.endsWith('.oaiusercontent.com')
    if ((!sameOrigin && !fileHost) || url.username || url.password)
      throw failed('invalid_reference')
    return url
  }

  private async bytes(url: URL): Promise<string> {
    const sameOrigin = url.origin === this.deps.origin
    const response = await this.fetch(url.href, {
      // The signed same-origin URL needs the page's cookies; a file host does not.
      credentials: sameOrigin ? 'include' : 'omit',
      signal: AbortSignal.timeout(this.deps.downloadTimeoutMs ?? 30_000)
    })
    if (isProviderThrottleResponse(response)) throw this.throttled(response)
    if (!response.ok) throw failed('unavailable')
    const bytes = await readLimited(response, this.deps.maxImageBytes ?? ASSET_LIMITS.maxImageBytes)
    const dataUrl = rasterImageDataUrl(bytes)
    if (!dataUrl) throw failed('unsupported_type')
    return dataUrl
  }
}
