/**
 * Download one Gemini generated image for a PDF/ZIP export, from the
 * extension background.
 *
 * The image hosts send no CORS headers and need the user's Google cookies,
 * so the Gemini page cannot read the bytes; only the extension can, once the
 * user has granted the optional host permissions for both image hosts (see
 * GEMINI_IMAGE_ORIGINS). The final URL after redirects must still be on one
 * of those hosts, otherwise the bytes are discarded. Never logs URLs or bytes.
 */
import type { AttachmentAssetRef } from '../../core/types'
import { ASSET_LIMITS, type AssetFetchOutcome } from '../../core/asset-resolution'
import { AssetDownloadCooldown, assetFailed } from '../asset-download'
import { geminiImageDownloadUrl, isGeminiImageUrl } from './images'

export interface GeminiAssetDownloaderDeps {
  fetch?: typeof fetch
  now?: () => number
  timeoutMs?: number
  maxImageBytes?: number
}

export class GeminiAssetDownloader {
  private readonly cooldown: AssetDownloadCooldown

  constructor(private readonly deps: GeminiAssetDownloaderDeps = {}) {
    this.cooldown = new AssetDownloadCooldown(() => this.deps.now?.() ?? Date.now())
  }

  private get fetch(): typeof fetch {
    return this.deps.fetch ?? globalThis.fetch.bind(globalThis)
  }

  async download(ref: AttachmentAssetRef): Promise<AssetFetchOutcome> {
    const url = ref?.provider === 'gemini' ? geminiImageDownloadUrl(ref.url) : null
    if (!url) return { status: 'failed', reason: 'invalid_reference' }
    if (this.cooldown.active) return { status: 'rate_limited' }
    try {
      const response = await this.fetch(url, {
        credentials: 'include',
        redirect: 'follow',
        signal: AbortSignal.timeout(this.deps.timeoutMs ?? 30_000)
      })
      // lh3.googleusercontent.com redirects to lh3.google.com; nothing else.
      if (!isGeminiImageUrl(response.url || url)) throw assetFailed('invalid_reference')
      return {
        status: 'resolved',
        dataUrl: await this.cooldown.rasterDataUrl(
          response,
          this.deps.maxImageBytes ?? ASSET_LIMITS.maxImageBytes
        )
      }
    } catch (error) {
      return this.cooldown.outcomeFromError(error)
    }
  }
}
