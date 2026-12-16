/**
 * Download one Grok image for a PDF/ZIP export, from the grok.com page itself.
 *
 * assets.grok.com reportedly refuses requests that do not come from grok.com,
 * so an exported remote link may not load elsewhere and the PDF renderer
 * cannot paint it. The content script asks for the bytes from the page
 * context (Origin/Referer grok.com, the user's cookies). Whether the asset
 * host answers that cross-origin read with CORS headers is not verified: any
 * failure leaves the image as its remote link, exactly as before.
 *
 * Only https://assets.grok.com is ever requested, and the final URL after
 * redirects must still be there. Never logs URLs or bytes.
 */
import type { AttachmentAssetRef } from '../core/types'
import { ASSET_LIMITS, type AssetFetchOutcome } from '../core/asset-resolution'
import { AssetDownloadCooldown, assetFailed } from './asset-download'

export const GROK_ASSET_HOST = 'assets.grok.com'

/** True for an https URL on assets.grok.com without credentials or port. */
export function isGrokAssetUrl(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 2048) return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return (
    url.protocol === 'https:' &&
    url.hostname === GROK_ASSET_HOST &&
    !url.port &&
    !url.username &&
    !url.password
  )
}

export interface GrokAssetDownloaderDeps {
  fetch?: typeof fetch
  now?: () => number
  timeoutMs?: number
  maxImageBytes?: number
}

export class GrokAssetDownloader {
  private readonly cooldown: AssetDownloadCooldown

  constructor(private readonly deps: GrokAssetDownloaderDeps = {}) {
    this.cooldown = new AssetDownloadCooldown(() => this.deps.now?.() ?? Date.now())
  }

  private get fetch(): typeof fetch {
    return this.deps.fetch ?? globalThis.fetch.bind(globalThis)
  }

  async download(ref: AttachmentAssetRef): Promise<AssetFetchOutcome> {
    if (ref?.provider !== 'grok' || !isGrokAssetUrl(ref.url))
      return { status: 'failed', reason: 'invalid_reference' }
    if (this.cooldown.active) return { status: 'rate_limited' }
    try {
      return { status: 'resolved', dataUrl: await this.bytes(ref.url) }
    } catch (error) {
      return this.cooldown.outcomeFromError(error)
    }
  }

  private async request(url: string, credentials: RequestCredentials): Promise<Response> {
    return this.fetch(url, {
      credentials,
      redirect: 'follow',
      signal: AbortSignal.timeout(this.deps.timeoutMs ?? 30_000)
    })
  }

  private async bytes(url: string): Promise<string> {
    let response: Response
    try {
      response = await this.request(url, 'include')
    } catch (error) {
      // A credentialed cross-origin read fails CORS when the host answers
      // with a wildcard origin; the same request without cookies may pass.
      if (!(error instanceof TypeError)) throw error
      response = await this.request(url, 'omit')
    }
    if (response.url && !isGrokAssetUrl(response.url)) throw assetFailed('invalid_reference')
    return this.cooldown.rasterDataUrl(
      response,
      this.deps.maxImageBytes ?? ASSET_LIMITS.maxImageBytes
    )
  }
}
