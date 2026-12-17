/**
 * RESOLVE_BACKGROUND_ASSET: download one Gemini image or ChatGPT web image
 * for a PDF/ZIP export started in the popup or preview page. Only extension
 * pages may ask; a provider page's content script never receives image bytes
 * this way.
 */
import type { BackgroundResponse } from '../platform/background-messages'
import type { BackgroundAssetRef } from '../core/types'
import { resolveBackgroundAssetHere } from '../platform/image-host-access'

/** A clean copy of a background-routed reference, or null for anything else. */
function backgroundRef(value: unknown): BackgroundAssetRef | null {
  const ref = value as { provider?: unknown; kind?: unknown; url?: unknown } | undefined
  if (!ref || typeof ref !== 'object' || typeof ref.url !== 'string') return null
  if (ref.provider === 'gemini') return { provider: 'gemini', url: ref.url }
  if (ref.provider === 'chatgpt' && ref.kind === 'web-image')
    return { provider: 'chatgpt', kind: 'web-image', url: ref.url }
  return null
}

export async function handleResolveBackgroundAsset(
  data: unknown,
  sender: chrome.runtime.MessageSender
): Promise<BackgroundResponse> {
  const extensionOrigin = chrome.runtime.getURL('')
  if (!sender.url || !sender.url.startsWith(extensionOrigin)) {
    return { error: 'Unauthorized message sender' }
  }
  const ref = backgroundRef((data as { ref?: unknown } | undefined)?.ref)
  if (!ref) return { data: { status: 'failed', reason: 'invalid_reference' } }
  return { data: await resolveBackgroundAssetHere(ref) }
}
