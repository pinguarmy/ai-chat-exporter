/**
 * Parsers that are injected when the user opens the popup, instead of running
 * on every page of their site.
 *
 * AI Mode lives on the ordinary Google Search address, so a declared content
 * script would run on every search and need a new required host permission,
 * which disables the extension for existing users until they approve it.
 * `activeTab` (granted by the click on the extension icon) with `scripting`
 * reaches only the tab the user asked about.
 */
import type { ConversationPlatform } from '../core/types'

const ON_DEMAND_PARSERS: Partial<Record<ConversationPlatform, string>> = {
  'google-ai-mode': 'google-ai-mode.js'
}

/** Load the tab's parser if it is an on-demand one. The script itself ignores a second load. */
export async function ensureParserLoaded(
  tabId: number,
  platform: ConversationPlatform
): Promise<void> {
  const file = ON_DEMAND_PARSERS[platform]
  if (!file) return
  await chrome.scripting.executeScript({ target: { tabId }, files: [file] })
}
