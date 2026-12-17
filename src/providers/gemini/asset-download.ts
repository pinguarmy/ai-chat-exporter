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
import { HostImageDownloader, type HostImageDownloaderDeps } from '../asset-download'
import { geminiImageDownloadUrl, isGeminiImageUrl } from './images'

export type GeminiAssetDownloaderDeps = HostImageDownloaderDeps

export class GeminiAssetDownloader extends HostImageDownloader {
  constructor(deps: GeminiAssetDownloaderDeps = {}) {
    super(
      {
        downloadUrl: ref => (ref.provider === 'gemini' ? geminiImageDownloadUrl(ref.url) : null),
        // lh3.googleusercontent.com redirects to lh3.google.com; nothing else.
        isAllowedUrl: isGeminiImageUrl,
        credentials: 'include'
      },
      deps
    )
  }
}
