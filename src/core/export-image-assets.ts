/**
 * How exported documents show provider images that carry an export-time
 * download reference (`assetRef`), and how a ZIP stores downloaded bytes.
 *
 * Privacy: neither the reference nor any provider URL is ever written; only
 * the image's display name and a translated note, or the archive-local path.
 */
import type { Attachment, Conversation } from './types'
import type { MessageKey } from './i18n'
import { decodeRasterDataUrl, rasterImageExtension } from './image-bytes'
import { assetRefPublicUrl } from './asset-resolution'

/** The note printed next to an image that has no renderable URL. */
export function unresolvedImageNoteKey(
  attachment: Attachment,
  fallback: Extract<MessageKey, 'Image unavailable' | 'image unavailable'>,
  { archive = false }: { archive?: boolean } = {}
): MessageKey {
  if (attachment.assetStatus === 'failed') return 'image could not be downloaded'
  if (attachment.assetRef)
    return archive ? 'image could not be downloaded' : 'included in PDF and ZIP exports'
  return fallback
}

/**
 * The attachment without bytes downloaded at export time (back to its
 * placeholder, or to its public remote URL for Grok). Standalone Markdown and
 * the preview hand-off never carry them.
 */
export function withoutDownloadedBytes(attachment: Attachment): Attachment {
  if (attachment.assetStatus !== 'embedded' || !attachment.url.startsWith('data:'))
    return attachment
  const { assetStatus: _status, ...rest } = attachment
  return { ...rest, url: assetRefPublicUrl(attachment.assetRef) }
}

/** A conversation copy without export-time image bytes (same object when there are none). */
export function conversationWithoutDownloadedBytes(conversation: Conversation): Conversation {
  if (!conversation.messages.some(m => m.attachments?.some(a => withoutDownloadedBytes(a) !== a)))
    return conversation
  return {
    ...conversation,
    messages: conversation.messages.map(message =>
      message.attachments
        ? { ...message, attachments: message.attachments.map(withoutDownloadedBytes) }
        : message
    )
  }
}

export interface ArchiveImageAssets {
  conversation: Conversation
  files: Record<string, Uint8Array>
}

/**
 * Move downloaded image bytes out of the transcript into `assets/image-N.ext`
 * and point the attachments at those relative paths, in transcript order.
 * Bytes that do not decode as the raster type they claim are dropped and the
 * image is reported as not downloaded.
 */
export function extractArchiveImageAssets(conversation: Conversation): ArchiveImageAssets {
  const files: Record<string, Uint8Array> = {}
  const byUrl = new Map<string, string>()
  let changed = false
  const messages = conversation.messages.map(message => {
    if (!message.attachments?.some(a => a.type === 'image' && a.url.startsWith('data:')))
      return message
    changed = true
    return {
      ...message,
      attachments: message.attachments.map(attachment => {
        if (attachment.type !== 'image' || !attachment.url.startsWith('data:')) return attachment
        let path = byUrl.get(attachment.url)
        if (!path) {
          const decoded = decodeRasterDataUrl(attachment.url)
          if (!decoded) {
            const { assetStatus: _status, ...rest } = attachment
            return { ...rest, url: '', assetStatus: 'failed' as const }
          }
          path = `assets/image-${byUrl.size + 1}.${rasterImageExtension(decoded.mime)}`
          byUrl.set(attachment.url, path)
          files[path] = decoded.bytes
        }
        return { ...attachment, url: path, assetStatus: 'embedded' as const }
      })
    }
  })
  return { conversation: changed ? { ...conversation, messages } : conversation, files }
}

/** Machine-readable image coverage for the archive manifest (counts only). */
export function archiveAssetCoverage(
  conversation: Conversation,
  embeddedFiles: number,
  includeImages: boolean
) {
  const attachments = conversation.messages.flatMap(message => message.attachments || [])
  const images = attachments.filter(attachment => attachment.type === 'image')
  const unresolved = images.filter(image => !image.url)
  return {
    images_included: includeImages,
    images_embedded: includeImages ? embeddedFiles : 0,
    images_unresolved: includeImages ? unresolved.length : 0,
    images_download_failed: includeImages
      ? unresolved.filter(image => image.assetStatus === 'failed' || image.assetRef).length
      : 0,
    external_attachments_not_downloaded: attachments.filter(attachment =>
      /^https?:/i.test(attachment.url)
    ).length,
    inline_artifacts: 'text-only'
  }
}
