/**
 * Export-time download of provider images (PDF and ZIP only).
 *
 * Parsers keep an opaque `assetRef` next to `url: ''` for images the provider
 * only exposes as private handles (ChatGPT files, Gemini), or next to a public
 * remote URL that does not load outside the provider (Grok) or cannot be
 * drawn into a PDF for lack of CORS headers (ChatGPT web images). Right before
 * a PDF or ZIP is rendered, the exporter downloads those bytes (see
 * platform/asset-resolution.ts) and this module folds the answers into a copy
 * of the conversation: `url` becomes a raster data URL with
 * `assetStatus: 'embedded'`. A failed image is marked `assetStatus: 'failed'`
 * with no URL so the export says it could not be downloaded instead of
 * silently dropping it or leaving an empty frame; only a Grok image keeps its
 * remote URL (the export links it, as before).
 *
 * Pure: the fetcher is injected. Never logs references, URLs or bytes.
 */
import type {
  Attachment,
  AttachmentAssetRef,
  BackgroundAssetRef,
  ChatGptWebImageRef,
  Conversation,
  ExportOptions
} from './types'
import { dataUrlByteLength, isRasterDataUrl } from './image-bytes'
import { throwIfExportCancelled } from './export-cancel'

/** Why one image stayed unresolved (safe to show or count; carries no content). */
export type AssetFailureReason =
  | 'unavailable'
  | 'too_large'
  | 'unsupported_type'
  | 'timeout'
  | 'network'
  | 'invalid_reference'
  | 'no_provider_tab'
  | 'conversation_budget'
  | 'rate_limited'
  | 'permission_denied'

export type AssetFetchOutcome =
  | { status: 'resolved'; dataUrl: string }
  | { status: 'failed'; reason: AssetFailureReason }
  | { status: 'rate_limited'; retryAfterMs?: number }

export type AssetFetcher = (
  ref: AttachmentAssetRef,
  signal?: AbortSignal
) => Promise<AssetFetchOutcome>

export interface AssetLimits {
  maxImageBytes: number
  maxConversationBytes: number
  concurrency: number
}

export const ASSET_LIMITS: AssetLimits = {
  /** Largest single image accepted (decoded bytes). */
  maxImageBytes: 15 * 1024 * 1024,
  /** Largest total of embedded images per conversation (decoded bytes). */
  maxConversationBytes: 60 * 1024 * 1024,
  /** Downloads in flight at once for one conversation. */
  concurrency: 3
}

export interface AssetResolutionSummary {
  embedded: number
  failed: number
  /** The provider throttled; later images were not requested. */
  rateLimited: boolean
  reasons: Partial<Record<AssetFailureReason, number>>
}

/** Only outputs that can hold bytes download images, and never for share copies. */
export function shouldResolveExportAssets(
  options: Pick<ExportOptions, 'format' | 'archiveBundle' | 'includeImages' | 'safeShare'>
): boolean {
  return (
    options.includeImages !== false &&
    !options.safeShare &&
    (options.format !== 'markdown' || options.archiveBundle === true)
  )
}

/**
 * The remote URL an export may still show when the bytes are not embedded:
 * Grok's public asset URL, or a ChatGPT web image's public URL (Markdown
 * keeps linking it). ChatGPT file and Gemini references are never shown.
 */
export function assetRefPublicUrl(ref: AttachmentAssetRef | undefined): string {
  return ref?.provider === 'grok' || (ref && isChatGptWebImageRef(ref)) ? ref.url : ''
}

/** A ChatGPT Intelligent UI web-search image (public URL, downloaded without cookies). */
export function isChatGptWebImageRef(ref: AttachmentAssetRef): ref is ChatGptWebImageRef {
  return ref.provider === 'chatgpt' && 'kind' in ref && ref.kind === 'web-image'
}

/**
 * References only the extension background can download (it holds the
 * optional host permissions): Gemini images and ChatGPT web images. The rest
 * are downloaded by their provider's page.
 */
export function isBackgroundAssetRef(ref: AttachmentAssetRef): ref is BackgroundAssetRef {
  return ref.provider === 'gemini' || isChatGptWebImageRef(ref)
}

function needsResolution(attachment: Attachment): attachment is Attachment & {
  assetRef: AttachmentAssetRef
} {
  return (
    attachment.type === 'image' &&
    !attachment.assetStatus &&
    Boolean(attachment.assetRef) &&
    (!attachment.url || attachment.url === assetRefPublicUrl(attachment.assetRef))
  )
}

const refKey = (ref: AttachmentAssetRef) =>
  `${ref.provider}\u0000${'fileId' in ref ? ref.fileId : ref.url}`

/** True when at least one image (matching `filter`, when given) can still be downloaded. */
export function hasPendingAssets(
  conversation: Conversation,
  filter?: (ref: AttachmentAssetRef) => boolean
): boolean {
  return conversation.messages.some(message =>
    (message.attachments || []).some(
      attachment => needsResolution(attachment) && (!filter || filter(attachment.assetRef))
    )
  )
}

function applyOutcomes(
  conversation: Conversation,
  outcomes: Map<string, AssetFetchOutcome | undefined>
): Conversation {
  let changed = false
  const messages = conversation.messages.map(message => {
    if (!message.attachments?.some(needsResolution)) return message
    changed = true
    return {
      ...message,
      attachments: message.attachments.map(attachment => {
        if (!needsResolution(attachment)) return attachment
        const outcome = outcomes.get(refKey(attachment.assetRef))
        if (outcome?.status === 'resolved')
          return { ...attachment, url: outcome.dataUrl, assetStatus: 'embedded' as const }
        // A Grok image keeps its remote URL (the export links it, as before);
        // any other failed image becomes a "could not be downloaded" note.
        if (attachment.url && attachment.assetRef.provider === 'grok') return attachment
        return {
          ...attachment,
          url: '',
          assetStatus: 'failed' as const,
          ...(outcome?.status === 'failed' ? { assetFailure: outcome.reason } : {})
        }
      })
    }
  })
  return changed ? { ...conversation, messages } : conversation
}

/** Mark every pending image as not downloaded (no provider reachable, or an unexpected error). */
export function markPendingAssetsFailed(conversation: Conversation): Conversation {
  return applyOutcomes(conversation, new Map())
}

/**
 * Download every pending image once (de-duplicated by reference, transcript
 * order, bounded concurrency and size). A throttle stops further requests.
 * Any failure leaves only that image unresolved; this never rejects except
 * for cancellation.
 */
export async function resolveConversationAssets(
  conversation: Conversation,
  fetcher: AssetFetcher,
  { signal, limits = ASSET_LIMITS }: { signal?: AbortSignal; limits?: AssetLimits } = {}
): Promise<{ conversation: Conversation; summary: AssetResolutionSummary }> {
  const refs = new Map<string, AttachmentAssetRef>()
  for (const message of conversation.messages)
    for (const attachment of message.attachments || [])
      if (needsResolution(attachment) && !refs.has(refKey(attachment.assetRef)))
        refs.set(refKey(attachment.assetRef), attachment.assetRef)

  const summary: AssetResolutionSummary = {
    embedded: 0,
    failed: 0,
    rateLimited: false,
    reasons: {}
  }
  const outcomes = new Map<string, AssetFetchOutcome>()
  const fail = (key: string, reason: AssetFailureReason) =>
    outcomes.set(key, { status: 'failed', reason })
  const queue = [...refs.entries()]
  let totalBytes = 0

  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      const [key, ref] = next
      throwIfExportCancelled(signal)
      if (summary.rateLimited) {
        fail(key, 'rate_limited')
        continue
      }
      if (totalBytes >= limits.maxConversationBytes) {
        fail(key, 'conversation_budget')
        continue
      }
      let outcome: AssetFetchOutcome
      try {
        outcome = await fetcher(ref, signal)
      } catch {
        outcome = { status: 'failed', reason: 'network' }
      }
      throwIfExportCancelled(signal)
      if (outcome.status === 'rate_limited') {
        summary.rateLimited = true
        fail(key, 'rate_limited')
        continue
      }
      if (outcome.status !== 'resolved') {
        fail(key, outcome.reason)
        continue
      }
      if (!isRasterDataUrl(outcome.dataUrl)) {
        fail(key, 'unsupported_type')
        continue
      }
      const size = dataUrlByteLength(outcome.dataUrl)
      if (size > limits.maxImageBytes) {
        fail(key, 'too_large')
        continue
      }
      if (totalBytes + size > limits.maxConversationBytes) {
        fail(key, 'conversation_budget')
        continue
      }
      totalBytes += size
      outcomes.set(key, outcome)
    }
  }

  if (queue.length) {
    await Promise.all(
      Array.from({ length: Math.max(1, Math.min(limits.concurrency, queue.length)) }, worker)
    )
  }
  for (const outcome of outcomes.values()) {
    if (outcome.status === 'resolved') summary.embedded++
    else if (outcome.status === 'failed') {
      summary.failed++
      summary.reasons[outcome.reason] = (summary.reasons[outcome.reason] || 0) + 1
    }
  }
  return { conversation: applyOutcomes(conversation, outcomes), summary }
}
