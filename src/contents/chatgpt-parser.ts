import { normalizeChatGptReferences } from '../providers/chatgpt-references'
import { extractChatGptEvents } from '../core/execution-trace'
/**
 * ChatGPT DOM Parser Content Script
 * Parses conversations from chatgpt.com using DOM reading and API-based conversation list
 */
import type { Conversation, ChatMessage, ConversationListItem, Attachment } from '../core/types'
import type { ProviderParser } from '../providers/provider-parser'
import { createVerificationEvidence, syncSourceCompleteness } from '../core/verification'
import { normalizeApiTimestamp as chatGptTimestamp } from '../providers/api-message-normalizer'
import { generateId, extractTextContent } from '../core/dom-utils'
import {
  cleanDocumentTitle,
  extractPageCreatedAt,
  titleFromFirstMatch
} from '../providers/page-metadata'
import {
  buildDomMessageExtras,
  collectAuthorRoleMessages,
  extractCleanMessageText,
  parseAuthorRoleElement
} from '../providers/dom-message'
import { detectRoleFromIndicators } from '../providers/dom-roles'
import { collectSidebarConversationList } from '../providers/sidebar-list'
import { registerParserMessageHandler, runParserMain } from '../providers/parser-runtime'
import { createDomSnapshotSupport } from '../providers/dom-snapshot'
import {
  isProviderRateLimitError,
  isProviderThrottleResponse,
  readJsonOrThrottle,
  rateLimitErrorFromResponse
} from '../core/provider-rate-limit'
import {
  RECENT_CHATGPT_PAGE_SIZE,
  RecentChatGptRestrictionError,
  isRecentChatGptId,
  retryAfterDeadline,
  type RecentChatGptPage
} from '../core/recent-chatgpt'
import { retryThrottledListPage, throttledListMeta } from '../providers/throttle-retry'
import { createLogger, errorName } from '../core/logger'
import {
  isWindowClosedError,
  type ProviderRequestOptions,
  type RunGuard
} from '../core/run-deadline'
import type {
  ChatGptContentPart,
  ChatGptConversationPayload,
  ChatGptPayloadMessage,
  ChatGptPayloadNode
} from '../core/provider-payload'

const log = createLogger('ChatGPT Parser')

function chatGptModelName(...values: unknown[]): string | undefined {
  for (const value of values) {
    if (typeof value === 'string' && value.trim()) return value.trim()
  }
  return undefined
}

const CHATGPT_CANONICAL_ORIGIN = 'https://chatgpt.com'
const CHATGPT_ALLOWED_ORIGINS = new Set([CHATGPT_CANONICAL_ORIGIN, 'https://chat.openai.com'])

export type ChatGptBranchIssue =
  | 'current_node_missing'
  | 'leaf_missing'
  | 'missing_parent'
  | 'cycle'
  | 'no_resolvable_leaf'
  | 'not_leaf'

export interface ChatGptBranchResolution {
  nodes: ChatGptPayloadNode[]
  complete: boolean
  leafId?: string
  issue?: ChatGptBranchIssue
}

interface ChatGptConversationListMeta extends Record<string, unknown> {
  source: 'api' | 'sidebar'
  complete: boolean
  pagesFetched?: number
}

/**
 * Resolve ChatGPT's selected root-to-leaf branch and prove that its parent
 * chain reaches a real root. A plausible-looking partial chain is not enough:
 * missing parents and cycles must remain visible to the export safety gate.
 */
export function resolveChatGptActiveBranch(
  nodeMap: Record<string, ChatGptPayloadNode>,
  currentNodeId: unknown
): ChatGptBranchResolution {
  const buildChain = (leafId: string): ChatGptBranchResolution => {
    const nodes: ChatGptPayloadNode[] = []
    const visited = new Set<string>()
    let nodeId = leafId

    while (nodeId) {
      if (visited.has(nodeId)) {
        return { nodes, complete: false, leafId, issue: 'cycle' }
      }
      visited.add(nodeId)

      const node = nodeMap[nodeId]
      if (!node || typeof node !== 'object') {
        return { nodes, complete: false, leafId, issue: 'missing_parent' }
      }

      nodes.unshift(node)
      if (node.parent === null) {
        const children = Array.isArray(nodeMap[leafId]?.children)
          ? nodeMap[leafId].children.filter((child: unknown) => typeof child === 'string' && child)
          : []
        if (children.length > 0) {
          return { nodes, complete: false, leafId, issue: 'not_leaf' }
        }
        return { nodes, complete: true, leafId }
      }
      if (typeof node.parent !== 'string' || !node.parent) {
        return { nodes, complete: false, leafId, issue: 'missing_parent' }
      }
      nodeId = node.parent
    }

    return { nodes, complete: false, leafId, issue: 'missing_parent' }
  }

  if (typeof currentNodeId === 'string' && currentNodeId) {
    if (!nodeMap[currentNodeId]) {
      return { nodes: [], complete: false, leafId: currentNodeId, issue: 'leaf_missing' }
    }
    return buildChain(currentNodeId)
  }

  // Preserve the legacy best-effort transcript for diagnostics, but never
  // certify it: without current_node there is no authoritative branch choice.
  const parentIds = new Set(
    Object.values(nodeMap)
      .map(node => (typeof node?.parent === 'string' ? node.parent : null))
      .filter((id): id is string => Boolean(id))
  )
  const fallbackLeafId = Object.entries(nodeMap)
    .filter(([id]) => !parentIds.has(id))
    .sort(([, left], [, right]) => {
      const leftTime = Number(left?.message?.create_time) || 0
      const rightTime = Number(right?.message?.create_time) || 0
      return rightTime - leftTime
    })
    .at(0)?.[0]

  if (!fallbackLeafId) {
    return { nodes: [], complete: false, issue: 'no_resolvable_leaf' }
  }

  const fallback = buildChain(fallbackLeafId)
  return fallback.complete
    ? { ...fallback, complete: false, issue: 'current_node_missing' }
    : fallback
}

function resolveChatGptOrigin(currentOrigin: unknown): string {
  return typeof currentOrigin === 'string' && CHATGPT_ALLOWED_ORIGINS.has(currentOrigin)
    ? currentOrigin
    : CHATGPT_CANONICAL_ORIGIN
}

/**
 * ChatGPT parser implementation
 */
export class ChatGPTParser implements ProviderParser {
  platform = 'chatgpt' as const
  private accessToken: string | null = null
  private authenticationRequired = false
  private conversationListMeta: ChatGptConversationListMeta = { source: 'sidebar', complete: false }
  private readonly apiOrigin: string
  private readonly legacyTokenCleanup: Promise<void>

  constructor(
    currentOrigin: unknown = typeof window !== 'undefined' ? window.location.origin : undefined
  ) {
    this.apiOrigin = resolveChatGptOrigin(currentOrigin)
    this.legacyTokenCleanup = this.removeLegacyStoredToken()
  }

  /** Safe aggregate signal for the scheduled-export status surface. */
  isAuthenticationRequired(): boolean {
    return this.authenticationRequired
  }

  getConversationListMeta(): ChatGptConversationListMeta {
    return { ...this.conversationListMeta }
  }

  /** Remove tokens written by older releases without ever reading them back. */
  private async removeLegacyStoredToken(): Promise<void> {
    try {
      await chrome.storage.local.remove('chatGPTAccessToken')
    } catch {
      // Cleanup is best-effort; auth still proceeds with memory-only state.
    }
  }

  /**
   * Check if current page is a ChatGPT conversation
   */
  isConversationPage(): boolean {
    return !!(
      document.querySelector('[data-message-author-role]') ||
      document.querySelector('article') ||
      document.querySelector('[class*="conversation"]')
    )
  }

  /**
   * Get the conversation title from the page
   * Strategy:
   * 1. Parse document.title (most reliable: "Conversation Title - ChatGPT")
   * 2. Try sidebar link matching the current URL
   * 3. Fall back to first user message
   * 4. Last resort: "Untitled Conversation"
   */
  getConversationTitle(): string {
    // 1. Parse document.title — most reliable for ChatGPT
    // ChatGPT formats titles as "Conversation Title - ChatGPT"
    const pageTitle = cleanDocumentTitle(document.title, 'ChatGPT')
    if (pageTitle) return pageTitle

    // 2. Try to find the title in the sidebar link matching current conversation URL
    const currentPath = window.location.pathname
    const match = currentPath.match(/\/c\/([a-f0-9-]+)/)
    if (match) {
      const convId = match[1]
      const sidebarLinks = document.querySelectorAll('a[href*="/c/"]')
      for (const link of sidebarLinks) {
        const href = link.getAttribute('href') || ''
        if (href.includes(convId)) {
          const text = extractTextContent(link)
          if (text && text !== 'ChatGPT' && text.length > 0) {
            return text
          }
        }
      }
    }

    // 3. Try first user message as fallback
    return titleFromFirstMatch('[data-message-author-role="user"]') || 'Untitled Conversation'
  }

  /**
   * Parse the current conversation from the DOM
   */
  async parseCurrentConversation(): Promise<Conversation | null> {
    try {
      const messages = this.extractMessages()

      if (messages.length === 0) {
        return null
      }

      // Extract real conversation ID from URL (e.g., /c/abc-123-def)
      const urlMatch = window.location.pathname.match(/\/c\/([a-f0-9-]+)/)
      const conversationId = urlMatch?.[1] || generateId()

      return syncSourceCompleteness({
        id: conversationId,
        title: this.getConversationTitle(),
        url: window.location.href,
        messages,
        createdAt: this.extractCreatedAt(),
        platform: 'chatgpt',
        modelName: chatGptModelName(
          document.body.getAttribute('data-model'),
          document.querySelector('[data-model]')?.getAttribute('data-model')
        ),
        source: 'dom',
        sourceCompleteness: 'unverified',
        verification: createVerificationEvidence({
          provider: 'chatgpt',
          source: 'dom',
          transcript: {
            verified: false,
            method: 'dom-unverified',
            reasons: ['source_unverified']
          }
        })
      })
    } catch (error) {
      log.debug(`DOM parse failed (${errorName(error)})`)
      return null
    }
  }

  /**
   * Get a ChatGPT access token by calling the session endpoint.
   * Keeps the token only in this parser instance's memory.
   */
  private async getAccessToken(recent = false, guard?: RunGuard): Promise<string> {
    await this.legacyTokenCleanup
    if (this.accessToken) return this.accessToken

    guard?.check()
    const response = await fetch(`${this.apiOrigin}/api/auth/session`, {
      credentials: 'include',
      ...(recent ? { redirect: 'error' as const } : {}),
      signal: AbortSignal.timeout(15_000),
      headers: { Accept: 'application/json' }
    })
    if (recent) this.checkRecentResponse(response)
    if (isProviderThrottleResponse(response)) throw rateLimitErrorFromResponse(response)
    if (response.status === 401 || response.status === 403) {
      this.authenticationRequired = true
      throw new Error('Authentication required')
    }
    const data = await readJsonOrThrottle(response)
    if (typeof data.accessToken !== 'string' || !data.accessToken) {
      if (recent) throw new RecentChatGptRestrictionError({ reason: 'authentication_required' })
      throw new Error('No access token in response')
    }

    const accessToken: string = data.accessToken
    this.accessToken = accessToken
    this.authenticationRequired = false
    return accessToken
  }

  /**
   * Clear cached access token (call on 401)
   */
  private async resetAccessToken(): Promise<void> {
    this.accessToken = null
  }

  /**
   * Fetch ALL conversations via the ChatGPT API (same API the browser uses when scrolling the sidebar).
   * This gets far more conversations than the DOM-only approach.
   */
  async fetchAllConversations(options?: ProviderRequestOptions): Promise<ConversationListItem[]> {
    const guard = options?.guard
    const conversations: ConversationListItem[] = []
    this.conversationListMeta = { source: 'sidebar', complete: false }
    let offset = 0
    const limit = 100
    const maxPages = 200
    let hasMore = true
    let pagesFetched = 0
    let paginationComplete = false
    let paginationFailed = false
    let retries = 0
    const maxRetries = 1
    let throttled: unknown

    // Get access token for Authorization header
    let token = await this.getAccessToken(false, guard)

    while (hasMore && pagesFetched < maxPages) {
      try {
        // A throttled page is retried (same offset) a few times before giving up.
        const response = await retryThrottledListPage(
          async () => {
            const page = await this.fetchConversationPage(offset, limit, token, false, guard)
            if (isProviderThrottleResponse(page)) throw rateLimitErrorFromResponse(page)
            return page
          },
          { guard }
        )

        if (response.status === 401) {
          // Token expired — reset and get a new one, retry
          if (retries < maxRetries) {
            retries++
            await this.resetAccessToken()
            token = await this.getAccessToken(false, guard)
            continue
          }
          this.authenticationRequired = true
          log.error('Authentication expired')
          paginationFailed = true
          break
        }

        if (!response.ok) {
          if (response.status === 401 || response.status === 403) this.authenticationRequired = true
          log.error('API error', { status: response.status })
          paginationFailed = true
          break
        }

        const data = await readJsonOrThrottle(response)
        const items = data.items || data.conversations || []
        pagesFetched += 1

        if (items.length === 0) {
          hasMore = false
          paginationComplete = true
          break
        }

        for (const item of items) {
          conversations.push(this.toConversationListItem(item))
        }

        offset += limit

        // If we got fewer items than the limit, we've reached the end
        if (items.length < limit) {
          hasMore = false
          paginationComplete = true
        }
      } catch (error) {
        if (isProviderRateLimitError(error)) {
          // Nothing fetched: nothing to preserve, so report the throttle.
          if (pagesFetched === 0) throw error
          throttled = error
          paginationFailed = true
          break
        }
        // The window closed before this request: paused, not an API failure.
        if (!isWindowClosedError(error))
          log.error(`Error fetching conversations (${errorName(error)})`)
        paginationFailed = true
        break
      }
    }

    if (throttled && !guard?.closed) {
      // Throttled partway: the pages fetched so far are real but not complete.
      this.conversationListMeta = {
        source: 'api',
        complete: false,
        pagesFetched,
        ...throttledListMeta(throttled)
      }
      return conversations
    }

    if (paginationFailed || !paginationComplete) {
      const list = this.getConversationList()
      // Keep the paused reason distinct from a failed list (getConversationList
      // does not touch the metadata).
      if (guard?.closed) {
        this.conversationListMeta = { source: 'sidebar', complete: false, windowClosed: true }
      }
      return list
    }

    this.conversationListMeta = { source: 'api', complete: true, pagesFetched }
    return conversations
  }

  /** Fetch one metadata page at the requested offset. Scheduled checks always start at zero. */
  async fetchRecentChatGptPage(
    options?: ProviderRequestOptions & { offset?: number }
  ): Promise<RecentChatGptPage> {
    const offset = options?.offset ?? 0
    const guard = options?.guard
    const token = await this.getAccessToken(true, guard)
    const response = await this.fetchConversationPage(
      offset,
      RECENT_CHATGPT_PAGE_SIZE,
      token,
      true,
      guard
    )
    this.checkRecentResponse(response)
    const data = await readJsonOrThrottle(response)
    const items = data?.items ?? data?.conversations
    if (!Array.isArray(items)) throw new Error('ChatGPT returned an invalid metadata page')
    const hasMore =
      data.has_more === true ||
      items.length > RECENT_CHATGPT_PAGE_SIZE ||
      (typeof data.total === 'number' && data.total > offset + items.length) ||
      (data.has_more !== false &&
        data.total !== offset + items.length &&
        items.length === RECENT_CHATGPT_PAGE_SIZE)
    return {
      items: items.slice(0, RECENT_CHATGPT_PAGE_SIZE).map(item => {
        const id = isRecentChatGptId(item?.id) ? item.id : undefined
        const updatedAt = chatGptTimestamp(item?.update_time)
        return id
          ? { id, updatedAt: updatedAt === undefined ? undefined : Math.trunc(updatedAt) }
          : {}
      }),
      hasMore
    }
  }

  private fetchConversationPage(
    offset: number,
    limit: number,
    token: string,
    recent = false,
    guard?: RunGuard
  ) {
    guard?.check()
    return fetch(
      `${this.apiOrigin}/backend-api/conversations?offset=${offset}&limit=${limit}&order=updated`,
      {
        credentials: 'include',
        ...(recent ? { redirect: 'error' as const } : {}),
        signal: AbortSignal.timeout(15_000),
        headers: {
          Accept: 'application/json',
          Authorization: 'Bearer ' + token,
          'oai-language': 'en-US',
          'sec-fetch-dest': 'empty',
          'sec-fetch-mode': 'cors',
          'sec-fetch-site': 'same-origin'
        }
      }
    )
  }

  private toConversationListItem(item: {
    id: string
    title?: string
    message_count?: number
    messageCount?: number
    create_time?: unknown
    update_time?: unknown
  }): ConversationListItem {
    return {
      id: item.id,
      title: item.title || 'Untitled Conversation',
      url: `${this.apiOrigin}/c/${item.id}`,
      platform: 'chatgpt',
      messageCount: item.message_count || item.messageCount || undefined,
      createdAt: chatGptTimestamp(item.create_time),
      updatedAt: chatGptTimestamp(item.update_time)
    }
  }

  private checkRecentResponse(response: Response, missingDetailAllowed = false): void {
    const retryAfterUntil = retryAfterDeadline(response.headers?.get('Retry-After'), Date.now())
    // A Cloudflare challenge (403 HTML, cf-mitigated) is throttling, not a sign-out;
    // a JSON 401/403 is still an authentication restriction.
    if (isProviderThrottleResponse(response)) {
      throw new RecentChatGptRestrictionError({ reason: 'rate_limited', retryAfterUntil })
    }
    if (response.status === 401 || response.status === 403) {
      throw new RecentChatGptRestrictionError({
        reason: 'authentication_required',
        retryAfterUntil
      })
    }
    if (!response.ok && retryAfterUntil) {
      throw new RecentChatGptRestrictionError({ reason: 'rate_limited', retryAfterUntil })
    }
    if (missingDetailAllowed && (response.status === 404 || response.status === 410)) return
    if (!response.ok) throw new Error('ChatGPT request failed')
  }

  fetchRecentChatGptDetail(
    id: string,
    options?: ProviderRequestOptions
  ): Promise<Conversation | null> {
    return this.fetchApiConversationDetail(id, true, options?.guard)
  }

  /**
   * Fetch full conversation detail from the ChatGPT API.
   * Returns a complete Conversation object with messages.
   */
  fetchConversationDetail(
    id: string,
    _requestedTitle?: string,
    options?: ProviderRequestOptions
  ): Promise<Conversation | null> {
    return this.fetchApiConversationDetail(id, false, options?.guard)
  }

  private async fetchApiConversationDetail(
    id: string,
    recent = false,
    guard?: RunGuard
  ): Promise<Conversation | null> {
    try {
      let token = await this.getAccessToken(recent, guard)
      let data: ChatGptConversationPayload | null = null

      for (let attempt = 0; attempt < 2; attempt++) {
        guard?.check()
        const response = await fetch(
          `${this.apiOrigin}/backend-api/conversation/${encodeURIComponent(id)}`,
          {
            credentials: 'include',
            ...(recent ? { redirect: 'error' as const } : {}),
            signal: AbortSignal.timeout(15_000),
            headers: {
              Accept: 'application/json',
              Authorization: 'Bearer ' + token,
              'oai-language': 'en-US',
              'sec-fetch-dest': 'empty',
              'sec-fetch-mode': 'cors',
              'sec-fetch-site': 'same-origin'
            }
          }
        )

        if (recent) {
          this.checkRecentResponse(response, true)
          if (!response.ok) return null
        }

        if (response.status === 401 && attempt === 0) {
          await this.resetAccessToken()
          token = await this.getAccessToken(false, guard)
          continue
        }

        if (isProviderThrottleResponse(response)) throw rateLimitErrorFromResponse(response)

        if (!response.ok) {
          // Do not log the conversation ID: it is a private identifier.
          log.error('Failed to fetch conversation', { status: response.status })
          return null
        }

        data = await readJsonOrThrottle(response)
        break
      }

      const detailId = recent ? (data?.conversation_id ?? data?.id) : data?.id
      if (
        recent &&
        (!isRecentChatGptId(detailId) ||
          detailId !== id ||
          !(
            (data?.mapping && typeof data.mapping === 'object' && !Array.isArray(data.mapping)) ||
            Array.isArray(data?.messages)
          ))
      ) {
        throw new Error('ChatGPT returned invalid recent conversation detail')
      }
      if (!data) return null
      const messages: ChatMessage[] = []
      let sourceCompleteness: Conversation['sourceCompleteness'] = 'unverified'
      let verification = createVerificationEvidence({
        provider: 'chatgpt',
        source: 'api',
        transcript: {
          verified: false,
          method: 'active-branch-root-chain',
          reasons: ['source_unverified']
        }
      })
      let modelName = chatGptModelName(
        data.default_model_slug,
        data.model_slug,
        data.model,
        data.metadata?.model_slug,
        data.metadata?.default_model_slug
      )

      // ChatGPT API returns a tree of messages with mapping
      if (data.mapping && typeof data.mapping === 'object') {
        const nodeMap: Record<string, ChatGptPayloadNode> = data.mapping
        // A conversation mapping contains every edited/regenerated branch.
        // Only its current_node is the path the user is actually viewing.
        const branch = resolveChatGptActiveBranch(nodeMap, data.current_node)
        sourceCompleteness = branch.complete ? 'verified' : 'unverified'
        verification = createVerificationEvidence({
          provider: 'chatgpt',
          source: 'api',
          transcript: {
            verified: branch.complete,
            method: 'active-branch-root-chain',
            reasons: [
              branch.issue ||
                (branch.complete ? 'active_branch_root_chain' : 'active_branch_incomplete')
            ]
          }
        })
        for (const node of branch.nodes) {
          if (node.message) {
            const msg = node.message
            const role = msg.author?.role
            // ChatGPT stores internal progress/status updates in the mapping as
            // assistant text, but explicitly hides them from the conversation
            // UI. Export the user-visible transcript, not those private worker
            // checkpoints.
            if (
              msg.metadata?.is_visually_hidden_from_conversation ||
              (msg.recipient && msg.recipient !== 'all')
            )
              continue
            if (role === 'user' || role === 'assistant') {
              const { text: rawContent, attachments: partAttachments } = this.extractParts(
                msg.content?.parts,
                role
              )
              const { content, references, citationSpans, referenceDiagnostics } =
                this.extractChatGptContentReferences(
                  rawContent,
                  msg.metadata?.content_references ?? msg.metadata?.citations
                )
              if (content.trim() || partAttachments.length > 0) {
                modelName ||= chatGptModelName(
                  msg.metadata?.model_slug,
                  msg.metadata?.default_model_slug,
                  msg.model_slug,
                  msg.model
                )
                messages.push({
                  id: msg.id || generateId(),
                  role: role as ChatMessage['role'],
                  content: content.trim(),
                  attachments: partAttachments.length ? partAttachments : undefined,
                  references,
                  citationSpans,
                  referenceDiagnostics,
                  modelName: chatGptModelName(
                    msg.metadata?.model_slug,
                    msg.metadata?.default_model_slug,
                    msg.model_slug,
                    msg.model
                  ),
                  channel: typeof msg.channel === 'string' ? msg.channel : undefined,
                  timestamp: chatGptTimestamp(msg.create_time)
                })
              }
            }
          }
        }
      }

      // Older API payloads may be a flat authoritative transcript. Never use
      // this fallback to hide a broken mapping/current_node tree.
      else if (Array.isArray(data.messages)) {
        sourceCompleteness = 'verified'
        verification = createVerificationEvidence({
          provider: 'chatgpt',
          source: 'api',
          transcript: {
            verified: true,
            method: 'provider-api-complete',
            reasons: ['flat_authoritative_messages']
          }
        })
        for (const msg of data.messages) {
          const role = msg.author?.role || msg.role
          if (
            msg.metadata?.is_visually_hidden_from_conversation ||
            (msg.recipient && msg.recipient !== 'all')
          )
            continue
          if (role === 'user' || role === 'assistant') {
            const { text: rawContent, attachments: partAttachments } = this.extractParts(
              msg.content?.parts,
              role
            )
            const { content, references, citationSpans, referenceDiagnostics } =
              this.extractChatGptContentReferences(
                rawContent,
                msg.metadata?.content_references ?? msg.metadata?.citations
              )
            if (content.trim() || partAttachments.length > 0) {
              modelName ||= chatGptModelName(
                msg.metadata?.model_slug,
                msg.metadata?.default_model_slug,
                msg.model_slug,
                msg.model
              )
              messages.push({
                id: msg.id || generateId(),
                role: role as ChatMessage['role'],
                content: content.trim(),
                attachments: partAttachments.length ? partAttachments : undefined,
                references,
                citationSpans,
                referenceDiagnostics,
                modelName: chatGptModelName(
                  msg.metadata?.model_slug,
                  msg.metadata?.default_model_slug,
                  msg.model_slug,
                  msg.model
                ),
                channel: typeof msg.channel === 'string' ? msg.channel : undefined,
                timestamp: chatGptTimestamp(msg.create_time)
              })
            }
          }
        }
      }

      const updatedAt = recent ? chatGptTimestamp(data.update_time) : undefined
      return syncSourceCompleteness({
        schemaVersion: 2,
        ...(recent
          ? {}
          : {
              activeBranchId: typeof data.current_node === 'string' ? data.current_node : undefined,
              events: extractChatGptEvents(
                data.mapping
                  ? resolveChatGptActiveBranch(data.mapping, data.current_node).nodes
                  : (data.messages || []).map(
                      (message: ChatGptPayloadMessage): ChatGptPayloadNode => ({
                        message
                      })
                    )
              ),
              traceCoverage: 'provider-exposed' as const
            }),
        id: detailId || id,
        ...(updatedAt !== undefined ? { providerUpdatedAt: Math.trunc(updatedAt) } : {}),
        title: data.title || this.getConversationTitle(),
        url: `${this.apiOrigin}/c/${id}`,
        messages,
        createdAt: chatGptTimestamp(data.create_time),
        modelName,
        platform: 'chatgpt',
        source: 'api',
        sourceCompleteness,
        verification,
        ...(recent ? {} : { rawProviderPayload: JSON.stringify(data) })
      })
    } catch (error) {
      if (recent || isProviderRateLimitError(error) || isWindowClosedError(error)) throw error
      log.error(`Error fetching conversation detail (${errorName(error)})`)
      return null
    }
  }

  /**
   * Extract all messages from the conversation
   * Uses deduplication to avoid counting the same message twice
   */
  private extractMessages(): ChatMessage[] {
    const authored = collectAuthorRoleMessages(document, element =>
      this.parseMessageElement(element)
    )
    if (authored) return authored

    // Fallback: try article elements only if no data-message-author-role found
    const messages: ChatMessage[] = []
    document.querySelectorAll('article').forEach(article => {
      const message = this.parseArticleElement(article)
      if (message) {
        messages.push(message)
      }
    })
    return messages
  }

  /**
   * Parse a message element with data-message-author-role
   */
  private parseMessageElement(element: Element): ChatMessage | null {
    return parseAuthorRoleElement(element, {
      extractContent: contentElement => this.extractMessageContent(contentElement),
      getTimestamp: el => this.extractMessageTimestamp(el)
    })
  }

  /**
   * Parse an article element (fallback)
   */
  private parseArticleElement(element: Element): ChatMessage | null {
    const role = this.determineRoleFromArticle(element)
    if (!role) return null

    const content = this.extractMessageContent(element)
    if (!content.trim()) return null

    return {
      id: generateId(),
      role,
      content,
      ...buildDomMessageExtras(element, role),
      timestamp: this.extractMessageTimestamp(element)
    }
  }

  /**
   * Determine the role of a message from an article element
   */
  private determineRoleFromArticle(element: Element): ChatMessage['role'] | null {
    return detectRoleFromIndicators(element, {
      assistantIndicatorSelector: '[class*="assistant"], [data-role="assistant"], [class*="bot"]',
      assistantAriaTerms: ['assistant', 'ai'],
      descendantFallbacks: {
        user: '[class*="avatar-user"]',
        assistant: '[class*="avatar-assistant"], [class*="logo"]'
      }
    })
  }

  /**
   * Extract clean content from a message element
   */
  private extractMessageContent(element: Element): string {
    // Rendered images stay in place as Markdown (see extractCleanMessageText).
    return extractCleanMessageText(element)
  }

  /** Extract provider-neutral references while removing ChatGPT UI-only tokens. */
  private extractChatGptContentReferences(
    content: string,
    values: unknown
  ): Pick<ChatMessage, 'content' | 'references' | 'citationSpans' | 'referenceDiagnostics'> {
    return normalizeChatGptReferences(content, values)
  }

  /**
   * Extract text and attachments from ChatGPT message content parts.
   * ChatGPT API content parts are objects with .text, .type, etc. — not strings.
   */
  private extractParts(
    parts: Array<ChatGptContentPart | string> | undefined,
    role: ChatMessage['role']
  ): { text: string; attachments: Attachment[] } {
    const textParts: string[] = []
    const attachments: Attachment[] = []
    if (!parts || !Array.isArray(parts)) return { text: '', attachments }
    for (const part of parts) {
      if (!part || typeof part !== 'object') {
        if (typeof part === 'string') textParts.push(part)
        continue
      }
      if (typeof part.text === 'string') {
        // Keep provider markers intact until message-level citation metadata can
        // map them into structured references in extractChatGptContentReferences.
        textParts.push(part.text)
      } else if (part.content_type === 'image_asset_pointer') {
        // asset_pointer is a provider-private handle (usually sediment://),
        // not a browser image URL. Do not resolve it or copy it into exports.
        // An empty-URL image still retains image-only turns and can later be
        // enriched by a confidently matched rendered message.
        const url = [part.url, part.image_url?.url, part.source?.url, part.file?.url].find(
          value => {
            if (typeof value !== 'string') return false
            try {
              const parsed = new URL(value)
              return (
                ['https:', 'http:'].includes(parsed.protocol) &&
                !parsed.username &&
                !parsed.password
              )
            } catch {
              return false
            }
          }
        )
        attachments.push({
          type: 'image',
          url: typeof url === 'string' ? url : '',
          name: typeof part.name === 'string' && part.name.trim() ? part.name : 'Image',
          uploaded: role === 'user'
        })
      } else if (part.type === 'image_file') {
        const url = (part.file && part.file.url) || part.image_url?.url || ''
        attachments.push({
          type: 'image',
          url,
          name: part.name || 'Image',
          uploaded: role === 'user'
        })
      } else if (part.type === 'file') {
        const url = (part.file && part.file.url) || ''
        attachments.push({
          type: 'file',
          url,
          name: part.name || 'Uploaded file',
          uploaded: role === 'user'
        })
      } else if (part.type === 'image_url' && part.image_url && part.image_url.url) {
        attachments.push({
          type: 'image',
          url: part.image_url.url,
          name: 'Image',
          uploaded: role === 'user'
        })
      }
    }
    return { text: textParts.join('\n').trim(), attachments }
  }

  /**
   * Extract conversation creation timestamp
   */
  private extractCreatedAt(): number | undefined {
    return extractPageCreatedAt()
  }

  private extractMessageTimestamp(element: Element): number | undefined {
    const timeValue = element.querySelector('time[datetime]')?.getAttribute('datetime')
    const attributeValue =
      element.getAttribute('data-timestamp') ||
      element.getAttribute('data-created-at') ||
      element.getAttribute('data-create-time')
    return chatGptTimestamp(timeValue || attributeValue)
  }

  /**
   * Get list of conversations from the sidebar (DOM-based, limited to visible items)
   */
  getConversationList(): ConversationListItem[] {
    return collectSidebarConversationList({
      selectors: [
        'nav a[href*="/c/"]',
        'aside a[href*="/c/"]',
        '[class*="sidebar"] a[href*="/c/"]',
        '[class*="nav"] a[href*="/c/"]',
        'a[href^="/c/"]'
      ],
      platform: 'chatgpt',
      resolveId: href => href.match(/\/c\/([a-f0-9-]+)/)?.[1]
    })
  }
}

// Create parser instance
const parser = new ChatGPTParser()

// Observed-DOM snapshot: the labelled fallback offered when the provider
// API cannot verify the transcript, so the user is never left with only an error.
const domSnapshot = createDomSnapshotSupport(parser, '[data-message-author-role]')

// Register the shared popup-message handler (see src/providers/parser-runtime.ts)
registerParserMessageHandler({
  platform: 'chatgpt',
  parser,
  getSnapshotContext: domSnapshot.getSnapshotContext,
  capturePageSnapshot: domSnapshot.capturePageSnapshot,
  extractConversationId: url => url.match(/\/c\/([a-f0-9-]+)/)?.[1] ?? null,
  requireApiDetailForCurrentExport: true,
  preferApiDetailWhenComplete: true,
  apiDetailUnavailableError:
    'ChatGPT did not return a verifiably complete active branch. Export was stopped instead of saving a potentially truncated page snapshot. Reload ChatGPT and try again.'
})

// Run on page load
runParserMain(parser)
