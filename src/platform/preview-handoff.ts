/**
 * Hand a conversation from the popup to the preview tab. Session storage is
 * memory-backed and cleared when the browser closes, so nothing lingers on
 * disk; only the latest preview is kept.
 */
import type { Conversation } from '../core/types'
import { conversationWithoutDownloadedBytes } from '../core/export-image-assets'

const PREFIX = 'preview:'

export async function storePreviewConversation(conversation: Conversation): Promise<void> {
  // The raw provider payload is archive-only material, never needed to preview.
  // Images are downloaded at PDF/ZIP time, after the hand-off, never stored here
  // (session storage has a small quota).
  const { rawProviderPayload: _raw, ...preview } = conversationWithoutDownloadedBytes(conversation)
  const stale = Object.keys(await chrome.storage.session.get(null)).filter(key =>
    key.startsWith(PREFIX)
  )
  if (stale.length) await chrome.storage.session.remove(stale)
  await chrome.storage.session.set({ [PREFIX + conversation.id]: preview })
}

export async function loadPreviewConversation(id: string): Promise<Conversation | undefined> {
  const stored = await chrome.storage.session.get(PREFIX + id)
  return stored[PREFIX + id] as Conversation | undefined
}
