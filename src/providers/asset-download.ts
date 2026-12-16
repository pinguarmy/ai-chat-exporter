/**
 * Shared steps of the export-time image downloaders (ChatGPT and Grok in the
 * provider page, Gemini in the extension background): bounded reads, raster
 * sniffing, throttle cooldown and the mapping of errors to outcomes.
 *
 * Never logs URLs, references or bytes.
 */
import type { AssetFailureReason, AssetFetchOutcome } from '../core/asset-resolution'
import { rasterImageDataUrl } from '../core/image-bytes'
import {
  isProviderRateLimitError,
  isProviderThrottleResponse,
  retryAfterMsFromResponse
} from '../core/provider-rate-limit'

const DEFAULT_COOLDOWN_MS = 60_000

/** Thrown inside a downloader to end one download with a specific outcome. */
export class AssetFailure extends Error {
  constructor(readonly outcome: AssetFetchOutcome) {
    super('asset download failed')
  }
}

export const assetFailed = (reason: AssetFailureReason) =>
  new AssetFailure({ status: 'failed', reason })

/** Read a response body, stopping as soon as it exceeds `max` bytes. */
export async function readLimitedBytes(response: Response, max: number): Promise<Uint8Array> {
  const declared = Number(response.headers?.get?.('content-length'))
  if (Number.isFinite(declared) && declared > max) throw assetFailed('too_large')
  const reader = response.body?.getReader?.()
  if (!reader) {
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.length > max) throw assetFailed('too_large')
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
      throw assetFailed('too_large')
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

/**
 * Per-downloader throttle state: after the provider throttles, every request
 * answers `rate_limited` without touching the network until the cooldown ends.
 */
export class AssetDownloadCooldown {
  private until = 0

  constructor(private readonly now: () => number) {}

  get active(): boolean {
    return this.now() < this.until
  }

  /** Start a cooldown from a throttled response and return its outcome. */
  throttled(response: Response): AssetFailure {
    const retryAfterMs = retryAfterMsFromResponse(response, this.now())
    this.until = this.now() + (retryAfterMs ?? DEFAULT_COOLDOWN_MS)
    return new AssetFailure(
      retryAfterMs === undefined
        ? { status: 'rate_limited' }
        : { status: 'rate_limited', retryAfterMs }
    )
  }

  /** The outcome for anything a download threw (never rethrows). */
  outcomeFromError(error: unknown): AssetFetchOutcome {
    if (error instanceof AssetFailure) return error.outcome
    if (isProviderRateLimitError(error)) {
      this.until = this.now() + DEFAULT_COOLDOWN_MS
      return { status: 'rate_limited' }
    }
    const name = error instanceof Error ? error.name : ''
    return {
      status: 'failed',
      reason: name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'network'
    }
  }

  /** Raster image bytes of a response as a data URL, or the matching failure. */
  async rasterDataUrl(response: Response, maxBytes: number): Promise<string> {
    if (isProviderThrottleResponse(response)) throw this.throttled(response)
    if (!response.ok) throw assetFailed('unavailable')
    const dataUrl = rasterImageDataUrl(await readLimitedBytes(response, maxBytes))
    if (!dataUrl) throw assetFailed('unsupported_type')
    return dataUrl
  }
}
