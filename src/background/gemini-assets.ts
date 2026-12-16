/**
 * RESOLVE_GEMINI_ASSET: download one Gemini image for a PDF/ZIP export
 * started in the popup or preview page. Only extension pages may ask; a
 * provider page's content script never receives Gemini image bytes this way.
 */
import type { BackgroundResponse } from '../platform/background-messages'
import { resolveGeminiAssetHere } from '../platform/gemini-image-access'

export async function handleResolveGeminiAsset(
  data: unknown,
  sender: chrome.runtime.MessageSender
): Promise<BackgroundResponse> {
  const extensionOrigin = chrome.runtime.getURL('')
  if (!sender.url || !sender.url.startsWith(extensionOrigin)) {
    return { error: 'Unauthorized message sender' }
  }
  const ref = (data as { ref?: { provider?: unknown; url?: unknown } } | undefined)?.ref
  if (!ref || ref.provider !== 'gemini' || typeof ref.url !== 'string') {
    return { data: { status: 'failed', reason: 'invalid_reference' } }
  }
  return { data: await resolveGeminiAssetHere({ provider: 'gemini', url: ref.url }) }
}
