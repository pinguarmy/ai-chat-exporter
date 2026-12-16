import { readPath } from '../core/provider-payload'
import { hasUnrenderableChatGptUi } from '../core/static-chatgpt-ui'

/**
 * Choose the text of one ChatGPT message before reference normalization.
 *
 * Intelligent UI replies can carry component markup in `content.parts` that only
 * ChatGPT's frontend renders, together with a plain Markdown rendering of the same
 * reply in `metadata.model_dil_v2.fallbackMarkdown` (shape reverse-engineered, not
 * documented). The fallback replaces the parts text only for assistant messages,
 * only when it is a non-empty string, and only when the parts text is empty or
 * contains component markup the static renderer cannot render
 * (`hasUnrenderableChatGptUi`). Ordinary Markdown and fully renderable layout
 * markup keep the parts text.
 */
export function selectChatGptMessageText(
  partsText: string,
  metadata: unknown,
  role: string | undefined
): string {
  if (role !== 'assistant') return partsText
  const fallback = readPath(metadata, 'model_dil_v2', 'fallbackMarkdown')
  if (typeof fallback !== 'string' || !fallback.trim()) return partsText
  if (!partsText.trim() || hasUnrenderableChatGptUi(partsText)) return fallback.trim()
  return partsText
}
