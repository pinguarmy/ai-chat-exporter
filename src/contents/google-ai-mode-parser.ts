/**
 * Google Search AI Mode parser. Injected into the tab when the popup opens
 * (platform/on-demand-parser.ts), not on every search page.
 */
import type { Conversation, ConversationListItem } from '../core/types'
import type { ProviderParser } from '../providers/provider-parser'
import { parseGoogleAiModePage, turnElements } from '../providers/google-ai-mode/page'
import { listThreads, loadAllThreads, openThread } from '../providers/google-ai-mode/threads'
import { registerParserMessageHandler } from '../providers/parser-runtime'

export class GoogleAiModeParser implements ProviderParser {
  isConversationPage(): boolean {
    return turnElements().length > 0
  }

  async parseCurrentConversation(): Promise<Conversation | null> {
    return parseGoogleAiModePage()
  }

  getConversationTitle(): string | null {
    return parseGoogleAiModePage()?.title ?? null
  }

  getConversationList(): ConversationListItem[] {
    return listThreads()
  }

  fetchAllConversations(): Promise<ConversationListItem[]> {
    return loadAllThreads()
  }

  /** The panel does not say whether older threads exist. */
  getConversationListMeta(): Record<string, unknown> {
    return { source: 'sidebar', complete: false }
  }

  /** Opens the thread in this tab, then reads it; never answers with another thread. */
  async fetchConversationDetail(id: string): Promise<Conversation | null> {
    await openThread(id)
    const conversation = parseGoogleAiModePage()
    return conversation?.id === id ? conversation : null
  }

  /** Threads stay readable without an account; there is only no history then. */
  isAuthenticationRequired(): boolean {
    return false
  }
}

// The popup injects this script each time it opens; one listener is enough.
const scope = globalThis as { __aceGoogleAiMode?: true }
if (!scope.__aceGoogleAiMode) {
  scope.__aceGoogleAiMode = true
  // No extractConversationId: there is no authoritative source to compare with.
  registerParserMessageHandler({ platform: 'google-ai-mode', parser: new GoogleAiModeParser() })
}
