/**
 * ChatGPT image references.
 *
 * ChatGPT returns images as provider-private handles (`sediment://file_…`,
 * older chats `file-service://file-…`), never as browser URLs. The parser
 * keeps the file id only as an in-memory `assetRef` next to `url: ''`; the
 * exporters never render it, and export-time download (PDF/ZIP) is the only
 * consumer.
 *
 * Generated images and Python chart output arrive in `tool` messages. The
 * user saw them in the transcript, so they are carried onto the next exported
 * assistant turn (provider order is preserved; tool text is never exported).
 */
import type { Attachment, ChatGptAssetRef, ChatMessage } from '../core/types'
import type { ChatGptContentPart, ChatGptPayloadMessage } from '../core/provider-payload'
import { normalizeApiTimestamp } from './api-message-normalizer'

const FILE_ID = /^file[-_][A-Za-z0-9_-]{1,200}$/
const POINTER = /^(?:sediment|file-service):\/\/(file[-_][A-Za-z0-9_-]{1,200})$/

/** A file id safe to place in a provider API path (strict allow-list). */
export function isChatGptFileId(value: unknown): value is string {
  return typeof value === 'string' && FILE_ID.test(value)
}

/** The file id inside a ChatGPT asset pointer, or undefined for anything else. */
export function chatGptFileIdFromPointer(pointer: unknown): string | undefined {
  if (typeof pointer !== 'string') return undefined
  return POINTER.exec(pointer.trim())?.[1]
}

/** In-memory download reference for an image pointer, when it carries a file id. */
export function chatGptAssetRef(
  pointer: unknown,
  conversationId?: string
): ChatGptAssetRef | undefined {
  const fileId = chatGptFileIdFromPointer(pointer)
  if (!fileId) return undefined
  return {
    provider: 'chatgpt',
    fileId,
    ...(conversationId ? { conversationId } : {})
  }
}

interface ToolImage {
  /** De-duplication key (file id, or the raw handle when it has none). Never exported. */
  key: string
  attachment: Attachment
}

function toolImage(pointer: unknown, conversationId: string | undefined): ToolImage {
  const assetRef = chatGptAssetRef(pointer, conversationId)
  return {
    key: assetRef?.fileId ?? (typeof pointer === 'string' && pointer ? `pointer:${pointer}` : ''),
    attachment: {
      type: 'image',
      url: '',
      name: 'Image',
      uploaded: false,
      ...(assetRef ? { assetRef } : {})
    }
  }
}

/**
 * Images a visible tool message showed: `image_asset_pointer` parts of
 * `multimodal_text` content, and image entries of a code-execution result.
 */
export function collectChatGptToolImages(
  message: ChatGptPayloadMessage,
  conversationId?: string
): ToolImage[] {
  const images: ToolImage[] = []
  const parts = Array.isArray(message.content?.parts) ? message.content.parts : []
  for (const part of parts) {
    if (!part || typeof part !== 'object') continue
    const typed = part as ChatGptContentPart
    if (typed.content_type === 'image_asset_pointer')
      images.push(toolImage(typed.asset_pointer, conversationId))
  }
  // A reasoning model looks at crops and rotations through the private `python`
  // tool; what it shows the user comes from `python_user_visible`.
  const privateLook =
    message.author?.name === 'python' && message.metadata?.reasoning_status === 'is_reasoning'
  if (message.content?.content_type === 'execution_output' && !privateLook) {
    const results = message.metadata?.aggregate_result?.messages
    for (const result of Array.isArray(results) ? results : []) {
      if (result && typeof result === 'object' && result.message_type === 'image')
        images.push(toolImage(result.image_url, conversationId))
    }
  }
  return images
}

/**
 * Holds tool images until the next exported assistant turn takes them, or
 * until a user turn (or the end of the branch) flushes them as an image-only
 * assistant turn at the tool message's position.
 */
export class ChatGptToolImageQueue {
  private readonly seen = new Set<string>()
  private pending: Attachment[] = []
  private source?: { id?: string; createTime?: unknown }

  constructor(private readonly conversationId?: string) {}

  add(message: ChatGptPayloadMessage): void {
    for (const image of collectChatGptToolImages(message, this.conversationId)) {
      if (image.key) {
        if (this.seen.has(image.key)) continue
        this.seen.add(image.key)
      }
      if (!this.pending.length) this.source = { id: message.id, createTime: message.create_time }
      this.pending.push(image.attachment)
    }
  }

  /** Attachments for the assistant turn being exported now. */
  take(): Attachment[] {
    const taken = this.pending
    this.pending = []
    this.source = undefined
    return taken
  }

  /** An image-only assistant turn when no exported assistant turn followed. */
  flush(fallbackId: () => string): ChatMessage | null {
    if (!this.pending.length) return null
    const source = this.source
    const attachments = this.take()
    return {
      id: source?.id || fallbackId(),
      role: 'assistant',
      content: '',
      attachments,
      timestamp: normalizeApiTimestamp(source?.createTime)
    }
  }
}
