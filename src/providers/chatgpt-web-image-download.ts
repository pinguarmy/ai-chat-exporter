/**
 * Download one ChatGPT Intelligent UI web-search image for a PDF/ZIP export,
 * from the extension background.
 *
 * images.openai.com serves these images publicly but without CORS headers,
 * so neither the exported PDF nor the ChatGPT page can read the bytes; the
 * extension can, once the user has granted the optional host permission (see
 * CHATGPT_WEB_IMAGE_ORIGINS). No cookies are sent. The final URL after
 * redirects must still be on images.openai.com, otherwise the bytes are
 * discarded. Never logs URLs or bytes.
 */
import { isChatGptWebImageRef } from '../core/asset-resolution'
import { isChatGptWebImageUrl } from '../core/dil-images'
import { HostImageDownloader, type HostImageDownloaderDeps } from './asset-download'

export class ChatGptWebImageDownloader extends HostImageDownloader {
  constructor(deps: HostImageDownloaderDeps = {}) {
    super(
      {
        downloadUrl: ref =>
          isChatGptWebImageRef(ref) && isChatGptWebImageUrl(ref.url) ? ref.url : null,
        isAllowedUrl: isChatGptWebImageUrl,
        credentials: 'omit'
      },
      deps
    )
  }
}
