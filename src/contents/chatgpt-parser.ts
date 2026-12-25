import { collectSearchResults, normalizeChatGptReferences } from '../providers/chatgpt-references'
import {
  chatGptWebImageAttachments,
  dilCitationIndexes,
  selectChatGptMessage
} from '../providers/chatgpt-rich-content'
import { ChatGptActivityCollector } from '../providers/chatgpt-activity'
import { extractChatGptEvents } from '../core/execution-trace'
/**
 * ChatGPT DOM Parser Content Script
 * Parses conversations from chatgpt.com using DOM reading and API-based conversation list
 */
import type {
  Conversation,
  ChatMessage,
  ConversationListItem,
  Attachment,
  MessageReference
} from '../core/types'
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
import { registerParserMessageHandler } from '../providers/parser-runtime'
import {
  isProviderRateLimitError,
  isProviderThrottleResponse,
  readJsonOrThrottle,
  rateLimitErrorFromResponse
} from '../core/provider-rate-limit'
import { retryThrottledListPage, throttledListMeta } from '../providers/throttle-retry'
import { codexThreadId, codexThreadRequestId, fetchCodexThread } from '../providers/codex-thread'
import { createLogger, errorName } from '../core/logger'
import { chatGptAssetRef, ChatGptToolImageQueue } from '../providers/chatgpt-images'
import { ChatGptAssetDownloader } from '../providers/chatgpt-asset-download'
import type { AssetFetchOutcome } from '../core/asset-resolution'
import type { AttachmentAssetRef } from '../core/types'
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

/** One of the separately paged lists that together hold the account's chats. */
interface ChatGptListSection {
  items: ConversationListItem[]
  pages: number
  /** The provider said that there are no further pages. */
  complete: boolean
  /** The rate-limit error that stopped the reading. */
  throttled?: unknown
}

/** Stops a list whose paging never ends; 200 pages are 20,000 chats. */
const MAX_LIST_PAGES = 200

/** The next page's path, null at the end, or false when the answer has no usable cursor. */
function nextCursor(
  page: Record<string, unknown>,
  path: (cursor: string) => string
): string | null | false {
  if (page.cursor === null || page.cursor === '') return null
  return typeof page.cursor === 'string' ? path(page.cursor) : false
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
  private readonly assetDownloader: ChatGptAssetDownloader

  constructor(
    currentOrigin: unknown = typeof window !== 'undefined' ? window.location.origin : undefined
  ) {
    this.apiOrigin = resolveChatGptOrigin(currentOrigin)
    this.legacyTokenCleanup = this.removeLegacyStoredToken()
    this.assetDownloader = new ChatGptAssetDownloader({
      origin: this.apiOrigin,
      getAccessToken: () => this.getAccessToken(),
      resetAccessToken: () => this.resetAccessToken()
    })
  }

  /** Download one of the user's own images for a PDF/ZIP export (best effort). */
  resolveAsset(ref: AttachmentAssetRef): Promise<AssetFetchOutcome> {
    return this.assetDownloader.download(ref)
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
      codexThreadRequestId(window.location.href) ||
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
      const threadId = codexThreadId(codexThreadRequestId(window.location.href) ?? '')
      const conversationId = urlMatch?.[1] || threadId || generateId()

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
  private async getAccessToken(): Promise<string> {
    await this.legacyTokenCleanup
    if (this.accessToken) return this.accessToken

    const response = await fetch(`${this.apiOrigin}/api/auth/session`, {
      credentials: 'include',
      signal: AbortSignal.timeout(15_000),
      headers: { Accept: 'application/json' }
    })
    if (isProviderThrottleResponse(response)) throw rateLimitErrorFromResponse(response)
    if (response.status === 401 || response.status === 403) {
      this.authenticationRequired = true
      throw new Error('Authentication required')
    }
    const data = await readJsonOrThrottle(response)
    if (typeof data.accessToken !== 'string' || !data.accessToken) {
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
   * The account's chats, as the page's own sidebar and settings request them.
   * The main list leaves archived chats out, and may leave out project chats, so
   * the list is complete only when those were read to their end as well.
   */
  async fetchAllConversations(): Promise<ConversationListItem[]> {
    this.conversationListMeta = { source: 'sidebar', complete: false }
    // Signed out: say so instead of listing only what the sidebar shows.
    await this.getAccessToken()
    const main = await this.readChatPages('')
    // Nothing fetched: nothing to preserve, so report the throttle.
    if (main.throttled && main.pages === 0) throw main.throttled
    if (!main.complete && !main.throttled) return this.getConversationList()

    const conversations = new Map(main.items.map(item => [item.id, item]))
    const add = (section: ChatGptListSection) => {
      for (const item of section.items)
        if (!conversations.has(item.id)) conversations.set(item.id, item)
      return section
    }
    const sections = [main]
    // A throttled account is not asked for more.
    const mayContinue = () => sections.every(section => !section.throttled)
    if (mayContinue()) sections.push(add(await this.readChatPages('&is_archived=true')))
    if (mayContinue())
      sections.push(add(await this.readProjectChats(new Set(conversations.keys()))))
    // The main list was served, so the account is signed in whatever the others said.
    this.authenticationRequired = false

    const throttled = sections.find(section => section.throttled)?.throttled
    this.conversationListMeta = {
      source: 'api',
      complete: sections.length === 3 && sections.every(section => section.complete),
      pagesFetched: sections.reduce((total, section) => total + section.pages, 0),
      ...(throttled ? throttledListMeta(throttled) : {})
    }
    const list = [...conversations.values()]
    // Most recently active first, as in each separate list.
    return list.every(item => item.updatedAt !== undefined)
      ? list.sort((a, b) => b.updatedAt! - a.updatedAt!)
      : list
  }

  /** One list request; a throttled one is repeated a few times before giving up. */
  private async readListPage(path: string): Promise<Record<string, unknown> | null> {
    const request = async () => {
      const token = await this.getAccessToken()
      return retryThrottledListPage(async () => {
        const page = await this.fetchListPage(path, token)
        if (isProviderThrottleResponse(page)) throw rateLimitErrorFromResponse(page)
        return page
      })
    }
    let response = await request()
    if (response.status === 401) {
      // The token expired: get a new one and ask once more.
      await this.resetAccessToken()
      response = await request()
    }
    if (!response.ok) {
      if (response.status === 401 || response.status === 403) this.authenticationRequired = true
      log.error('API error', { status: response.status })
      return null
    }
    const data = await readJsonOrThrottle(response)
    return data && typeof data === 'object' ? data : null
  }

  /** Read pages until `next` says there are none left. */
  private async readListSection(
    firstPath: string,
    next: (page: Record<string, unknown>, section: ChatGptListSection) => string | null | false
  ): Promise<ChatGptListSection> {
    const section: ChatGptListSection = { items: [], pages: 0, complete: false }
    let path: string | null | false = firstPath
    try {
      while (path && section.pages < MAX_LIST_PAGES) {
        const page = await this.readListPage(path)
        if (!page) return section
        section.pages += 1
        path = next(page, section)
      }
      section.complete = path === null
    } catch (error) {
      if (isProviderRateLimitError(error)) section.throttled = error
      else log.error(`Error fetching conversations (${errorName(error)})`)
    }
    return section
  }

  private readChatPages(filter: string): Promise<ChatGptListSection> {
    const limit = 100
    const path = (offset: number) =>
      `/backend-api/conversations?offset=${offset}&limit=${limit}&order=updated${filter}`
    return this.readListSection(path(0), (page, section) => {
      const items = page.items || page.conversations || []
      if (!Array.isArray(items)) return false
      section.items.push(...this.toConversationListItems(items))
      // Fewer items than the limit: this was the last page.
      return items.length < limit ? null : path(section.pages * limit)
    })
  }

  /**
   * Chats kept in projects. The project list already carries the newest chats of
   * each one; a project is only paged through when it has some `known` lacks.
   */
  private async readProjectChats(known: ReadonlySet<string>): Promise<ChatGptListSection> {
    const projects: string[] = []
    const base = '/backend-api/gizmos/snorlax/sidebar?conversations_per_gizmo=5'
    const result = await this.readListSection(base, page => {
      if (!Array.isArray(page.items)) return false
      for (const entry of page.items) {
        const id = entry?.gizmo?.gizmo?.id ?? entry?.gizmo?.id
        const newest = entry?.conversations?.items
        if (typeof id !== 'string' || !id) return false
        if (!Array.isArray(newest)) projects.push(id)
        else if (newest.some(chat => !known.has(chat?.id))) projects.push(id)
        // Older chats of a project can be missing although the newest are known.
        else if (entry.conversations.cursor) projects.push(id)
      }
      return nextCursor(page, cursor => `${base}&cursor=${encodeURIComponent(cursor)}`)
    })
    for (const project of projects) {
      if (!result.complete) break
      const path = (cursor: string) =>
        `/backend-api/gizmos/${encodeURIComponent(project)}/conversations?cursor=${encodeURIComponent(cursor)}`
      const chats = await this.readListSection(path('0'), (page, section) => {
        if (!Array.isArray(page.items)) return false
        section.items.push(...this.toConversationListItems(page.items))
        return nextCursor(page, path)
      })
      result.items.push(...chats.items)
      result.pages += chats.pages
      result.complete = chats.complete
      result.throttled = chats.throttled
    }
    return result
  }

  private fetchListPage(path: string, token: string) {
    return fetch(`${this.apiOrigin}${path}`, {
      credentials: 'include',
      signal: AbortSignal.timeout(15_000),
      headers: {
        Accept: 'application/json',
        Authorization: 'Bearer ' + token,
        'oai-language': 'en-US',
        'sec-fetch-dest': 'empty',
        'sec-fetch-mode': 'cors',
        'sec-fetch-site': 'same-origin'
      }
    })
  }

  private toConversationListItems(items: unknown[]): ConversationListItem[] {
    return items.flatMap(item => {
      const chat = item as Parameters<ChatGPTParser['toConversationListItem']>[0] | null
      return chat?.id ? [this.toConversationListItem(chat)] : []
    })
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

  /**
   * Fetch full conversation detail from the ChatGPT API.
   * Returns a complete Conversation object with messages.
   */
  async fetchConversationDetail(id: string): Promise<Conversation | null> {
    try {
      let token = await this.getAccessToken()
      const threadId = codexThreadId(id)
      if (threadId) {
        try {
          return await fetchCodexThread(threadId, token)
        } catch {
          // A refused connection looks like any other; an expired token is the usual cause.
          await this.resetAccessToken()
          return await fetchCodexThread(threadId, await this.getAccessToken())
        }
      }
      let data: ChatGptConversationPayload | null = null

      for (let attempt = 0; attempt < 2; attempt++) {
        const response = await fetch(
          `${this.apiOrigin}/backend-api/conversation/${encodeURIComponent(id)}`,
          {
            credentials: 'include',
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

        if (response.status === 401 && attempt === 0) {
          await this.resetAccessToken()
          token = await this.getAccessToken()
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

      if (!data) return null
      const messages: ChatMessage[] = []
      const assetConversationId = data.id || id
      // Images shown by visible tool messages (generated images, chart output).
      const toolImages = new ChatGptToolImageQueue(assetConversationId)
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

      // Web results by reference id, so citations that carry only an id resolve.
      const searchCatalog = new Map<string, MessageReference>()
      const activity = new ChatGptActivityCollector(searchCatalog)

      const addMessage = (msg: ChatGptPayloadMessage) => {
        const role = msg.author?.role || msg.role
        // Tool messages list what they found; an Intelligent UI answer brings its own list.
        if (
          (role === 'tool' || role === 'assistant') &&
          !msg.metadata?.is_visually_hidden_from_conversation
        )
          collectSearchResults(msg.metadata, searchCatalog)
        activity.add(msg)
        // ChatGPT stores internal progress/status updates in the mapping as
        // assistant text, but explicitly hides them from the conversation
        // UI. Export the user-visible transcript, not those private worker
        // checkpoints.
        if (
          msg.metadata?.is_visually_hidden_from_conversation ||
          (msg.recipient && msg.recipient !== 'all')
        )
          return
        if (role === 'tool') {
          toolImages.add(msg)
          return
        }
        if (role === 'user') {
          const orphanImages = toolImages.flush(generateId)
          if (orphanImages) messages.push(orphanImages)
          // Steps without an answer after them (a stopped reply) are dropped.
          activity.take()
        }
        if (role !== 'user' && role !== 'assistant') return
        const { text: rawContent, attachments: ownAttachments } = this.extractParts(
          msg.content?.parts,
          role,
          assetConversationId
        )
        const { text: selectedText, interactive } = selectChatGptMessage(
          rawContent,
          msg.metadata,
          role
        )
        const { content, references, citationSpans, referenceDiagnostics } =
          normalizeChatGptReferences(
            selectedText,
            msg.metadata?.content_references ?? msg.metadata?.citations,
            searchCatalog
          )
        const webImages =
          role === 'assistant' ? chatGptWebImageAttachments(content, msg.metadata) : []
        const partAttachments =
          role === 'assistant' && (content.trim() || ownAttachments.length > 0)
            ? [...toolImages.take(), ...ownAttachments, ...webImages]
            : ownAttachments
        if (!content.trim() && partAttachments.length === 0) return
        const messageModel = chatGptModelName(
          msg.metadata?.model_slug,
          msg.metadata?.default_model_slug,
          msg.model_slug,
          msg.model
        )
        modelName ||= messageModel
        messages.push({
          id: msg.id || generateId(),
          role,
          content: content.trim(),
          attachments: partAttachments.length ? partAttachments : undefined,
          references,
          citationSpans,
          referenceDiagnostics,
          modelName: messageModel,
          channel: typeof msg.channel === 'string' ? msg.channel : undefined,
          timestamp: chatGptTimestamp(msg.create_time),
          ...(role === 'assistant' ? { activity: activity.take() } : {}),
          ...(interactive
            ? {
                interactive: {
                  ...interactive,
                  citations: dilCitationIndexes(interactive.source, references, searchCatalog)
                }
              }
            : {})
        })
      }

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
        for (const node of branch.nodes) if (node.message) addMessage(node.message)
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
        for (const msg of data.messages) addMessage(msg)
      }

      const trailingImages = toolImages.flush(generateId)
      if (trailingImages) messages.push(trailingImages)

      return syncSourceCompleteness({
        schemaVersion: 2,
        activeBranchId: typeof data.current_node === 'string' ? data.current_node : undefined,
        events: extractChatGptEvents(
          data.mapping
            ? resolveChatGptActiveBranch(data.mapping, data.current_node).nodes
            : (data.messages || []).map((message: ChatGptPayloadMessage): ChatGptPayloadNode => ({
                message
              }))
        ),
        traceCoverage: 'provider-exposed' as const,
        id: data.id || id,
        title: data.title || this.getConversationTitle(),
        url: `${this.apiOrigin}/c/${id}`,
        messages,
        createdAt: chatGptTimestamp(data.create_time),
        modelName,
        platform: 'chatgpt',
        source: 'api',
        sourceCompleteness,
        verification,
        rawProviderPayload: JSON.stringify(data)
      })
    } catch (error) {
      if (isProviderRateLimitError(error)) throw error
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

  /**
   * Extract text and attachments from ChatGPT message content parts.
   * ChatGPT API content parts are objects with .text, .type, etc. — not strings.
   */
  private extractParts(
    parts: Array<ChatGptContentPart | string> | undefined,
    role: ChatMessage['role'],
    conversationId?: string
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
        // not a browser image URL. Never copy it into exports: only its file
        // id is kept, in memory, for export-time download (PDF/ZIP). An
        // empty-URL image still retains image-only turns and can later be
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
        const assetRef =
          typeof url === 'string' ? undefined : chatGptAssetRef(part.asset_pointer, conversationId)
        attachments.push({
          type: 'image',
          url: typeof url === 'string' ? url : '',
          name: typeof part.name === 'string' && part.name.trim() ? part.name : 'Image',
          uploaded: role === 'user',
          ...(assetRef ? { assetRef } : {})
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

// Register the shared popup-message handler (see src/providers/parser-runtime.ts)
registerParserMessageHandler({
  platform: 'chatgpt',
  parser,
  extractConversationId: url => url.match(/\/c\/([a-f0-9-]+)/)?.[1] ?? codexThreadRequestId(url),
  requireApiDetailForCurrentExport: true,
  preferApiDetailWhenComplete: true,
  apiDetailUnavailableError:
    'ChatGPT did not return a verifiably complete active branch. Export was stopped instead of saving a potentially truncated page. Reload ChatGPT and try again.'
})
