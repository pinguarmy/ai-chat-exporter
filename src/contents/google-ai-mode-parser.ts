/**
 * Google Search AI Mode parser. Injected into the tab when the popup opens
 * (platform/on-demand-parser.ts), not on every search page.
 */
import type { Conversation, ConversationListItem } from '../core/types'
import type { ProviderParser } from '../providers/provider-parser'
import { isProviderRateLimitError } from '../core/provider-rate-limit'
import {
  fetchHistory,
  historyListItem,
  type HistoryThread
} from '../providers/google-ai-mode/history'
import { parseGoogleAiModePage, turnElements } from '../providers/google-ai-mode/page'
import {
  readThreadInFrame,
  ThreadReadReplacedError
} from '../providers/google-ai-mode/thread-frame'
import { listThreads, loadAllThreads, openThread } from '../providers/google-ai-mode/threads'
import { registerParserMessageHandler } from '../providers/parser-runtime'

export class GoogleAiModeParser implements ProviderParser {
  /** Threads with the token that opens each one; memory of this page only. */
  private history = new Map<string, HistoryThread>()
  private listSource: 'api' | 'sidebar' = 'sidebar'
  /** No history, or clicking worked where the frame had failed: click from now on. */
  private frameUnusable = false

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

  async fetchAllConversations(): Promise<ConversationListItem[]> {
    try {
      await this.loadHistory()
    } catch {
      this.history.clear()
    }
    this.frameUnusable = !this.history.size
    this.listSource = this.history.size ? 'api' : 'sidebar'
    if (!this.history.size) return loadAllThreads()
    // The panel can already show a chat started after the list was made.
    const extra = listThreads().filter(item => !this.history.has(item.id))
    return [...extra, ...Array.from(this.history.values(), thread => historyListItem(thread))]
  }

  /** Neither the request nor the panel says whether older threads exist. */
  getConversationListMeta(): Record<string, unknown> {
    return { source: this.listSource, complete: false }
  }

  private async loadHistory(): Promise<void> {
    this.history = new Map((await fetchHistory()).map(thread => [thread.id, thread]))
  }

  /**
   * Reads the thread in a hidden frame, or by opening it in this tab when that
   * does not work; never answers with another thread.
   */
  async fetchConversationDetail(id: string): Promise<Conversation | null> {
    // A reload of the page loses the tokens that the list request returned.
    if (!this.history.size && !this.frameUnusable)
      await this.loadHistory().catch(error => {
        if (isProviderRateLimitError(error)) throw error
        this.frameUnusable = true
      })
    const thread = this.history.get(id)
    const accept = (conversation: Conversation | null) =>
      conversation?.id === id ? conversation : null

    let frameError: unknown
    if (thread && !this.frameUnusable) {
      try {
        return accept(
          await readThreadInFrame(thread, (root, url) => parseGoogleAiModePage(root, url, thread))
        )
      } catch (error) {
        if (isProviderRateLimitError(error) || error instanceof ThreadReadReplacedError) throw error
        frameError = error
      }
    }
    try {
      await openThread(id, thread?.firstQuestion)
    } catch (error) {
      throw frameError ?? error
    }
    if (frameError) this.frameUnusable = true
    return accept(parseGoogleAiModePage(document, location.href, thread))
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
