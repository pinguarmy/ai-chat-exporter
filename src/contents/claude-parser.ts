/**
 * Claude DOM Parser Content Script
 * Parses conversations from claude.ai using DOM reading and API-based conversation list
 *
 * Authentication Strategy:
 * - Cookie-based: Claude uses session cookies sent with credentials: 'include'
 * - No access token needed — the browser's cookie handles authentication
 * - Org ID is extracted from the page HTML or API responses
 */
import type {
  Conversation,
  ChatMessage,
  ConversationListItem,
  ConversationArtifact
} from '../core/types'
import type { ProviderParser } from '../providers/provider-parser'
import { createVerificationEvidence, syncSourceCompleteness } from '../core/verification'
import { normalizeApiTimestamp as claudeTimestamp } from '../providers/api-message-normalizer'
import { generateId } from '../core/dom-utils'
import {
  cleanDocumentTitle,
  extractPageCreatedAt,
  titleFromFirstMatch
} from '../providers/page-metadata'
import { buildDomMessageExtras } from '../providers/dom-message'
import { collectSidebarConversationList } from '../providers/sidebar-list'
import { registerParserMessageHandler, runParserMain } from '../providers/parser-runtime'
import { createDomSnapshotSupport } from '../providers/dom-snapshot'
import { getApiMessageRecords, normalizeApiMessageRole } from '../providers/api-message-normalizer'
import { extractClaudeDisplayArtifact, inferClaudeArtifactType } from '../providers/claude-artifact'
import {
  claudeElementToMarkdown,
  extractClaudeMessageMarkdown,
  normalizeClaudeMarkdown
} from '../providers/claude-rich-text'
import {
  isProviderRateLimitError,
  isProviderThrottleResponse,
  readJsonOrThrottle,
  rateLimitErrorFromResponse
} from '../core/provider-rate-limit'
import { retryThrottledListPage, throttledListMeta } from '../providers/throttle-retry'
import { createLogger, errorName } from '../core/logger'
import type { ProviderRequestOptions, RunGuard } from '../core/run-deadline'
import { readPath, type JsonRecord } from '../core/provider-payload'

const log = createLogger('Claude Parser')

/** UUID regex for matching conversation IDs and org IDs */
const UUID_REGEX = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i

/**
 * Claude's tree API gives every root message this fixed placeholder as its
 * parent instead of null. It is never itself a message record, so it marks
 * the root of a chain rather than a missing parent.
 */
export const CLAUDE_ROOT_PARENT_UUID = '00000000-0000-4000-8000-000000000000'

/** Regex to extract org ID from API URLs in the page */
const ORG_API_REGEX = /\/api\/organizations\/([a-f0-9-]{36})\/chat_conversations/i

/** Regex to extract org ID from lastActiveOrg cookie or page data */
const LAST_ACTIVE_ORG_REGEX =
  /lastActiveOrg[^a-f0-9]{0,120}?([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})/i

/** Stable role-bearing markers used by current Claude builds. */
const CLAUDE_SEMANTIC_ROLE_SELECTOR =
  '[data-testid="user-message"], [data-testid="assistant-message"], [data-is-streaming], ' +
  '[data-role="user"], [data-role="assistant"]'

/** Legacy exact classes kept only as compatibility fallbacks. */
const CLAUDE_LEGACY_ROLE_SELECTOR = '.font-claude-message, .font-claude-response'
const CLAUDE_GENERIC_MESSAGE_SELECTOR = '[data-testid="chat-message"]'

type ClaudeApiRecord = Record<string, unknown>

/** Fields read from one Claude API content block; shape is provider-defined and unchecked. */
interface ClaudeContentBlock {
  type?: string
  name?: string
  title?: string
  file_name?: string
  content?: string
  text?: string
  media_type?: string
  mime_type?: string
  url?: string
  file?: { url?: string }
  source?: { url?: string; file?: { url?: string } }
  input?: {
    content?: string
    title?: string
    language?: string
    lang?: string
    mimeType?: string
  }
}

type ClaudeConversationListMeta = {
  source: 'api' | 'sidebar'
  complete: boolean
  pagesFetched?: number
  windowClosed?: boolean
}

export type ClaudeBranchIssue = 'leaf_missing' | 'missing_parent' | 'cycle' | 'no_resolvable_leaf'

export interface ClaudeBranchResolution {
  records: ClaudeApiRecord[]
  complete: boolean
  leafId?: string
  issue?: ClaudeBranchIssue
}

function firstString(...values: unknown[]): string | null {
  return (values.find(value => typeof value === 'string' && value.trim()) as string | null) || null
}

function recordId(record: ClaudeApiRecord): string | null {
  return firstString(record.uuid, record.id, record.message_uuid, record.messageUuid)
}

function parentId(record: ClaudeApiRecord): string | null {
  const parent = firstString(
    record.parent_uuid,
    record.parent_message_uuid,
    record.parentMessageUuid,
    record.parent_id,
    record.parentId,
    readPath(record, 'parent', 'uuid'),
    readPath(record, 'parent', 'id')
  )
  return parent && parent.toLowerCase() === CLAUDE_ROOT_PARENT_UUID ? null : parent
}

function findBranchPointer(value: unknown, depth = 0): string | null {
  if (!value || depth > 3 || typeof value !== 'object') return null
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findBranchPointer(item, depth + 1)
      if (found) return found
    }
    return null
  }
  const record = value as Record<string, unknown>
  const direct = firstString(
    record.current_leaf_message_uuid,
    record.current_leaf_uuid,
    record.currentLeafMessageUuid,
    record.currentLeafUuid,
    record.current_node_uuid,
    record.currentNodeUuid,
    readPath(record, 'current_node', 'uuid'),
    readPath(record, 'current_node', 'id'),
    readPath(record, 'currentNode', 'uuid'),
    readPath(record, 'currentNode', 'id')
  )
  if (direct) return direct
  for (const key of ['conversation', 'metadata', 'tree', 'branch']) {
    const found = findBranchPointer(record[key], depth + 1)
    if (found) return found
  }
  return null
}

/**
 * Resolve Claude's tree response to one active parent chain and prove that the
 * selected chain reaches a real root. Message-count ratios are intentionally
 * not used: a legitimate short fork can coexist with a much larger abandoned
 * branch, while a 15-record response can still be truncated to six records by
 * a missing parent.
 */
export function resolveClaudeActiveBranch(
  records: ClaudeApiRecord[],
  payload: unknown
): ClaudeBranchResolution {
  if (records.length === 0) {
    return { records: [], complete: false, issue: 'no_resolvable_leaf' }
  }

  const entries = records
    .map(record => [recordId(record), record] as const)
    .filter((entry): entry is readonly [string, ClaudeApiRecord] => Boolean(entry[0]))
  const byId = new Map<string, ClaudeApiRecord>(entries)
  const explicitLeafId = findBranchPointer(payload)

  // Some Claude response shapes are already flat chronological arrays and do
  // not expose parent links. In that case there is no tree chain to validate.
  const hasParents = records.some(record => Boolean(parentId(record)))
  if (!hasParents) {
    return { records, complete: true, leafId: explicitLeafId || undefined }
  }

  const buildChain = (startId: string): ClaudeBranchResolution => {
    const chain: ClaudeApiRecord[] = []
    const seen = new Set<string>()
    let current: string | null = startId

    while (current) {
      if (seen.has(current)) {
        return { records: chain.reverse(), complete: false, leafId: startId, issue: 'cycle' }
      }
      seen.add(current)

      const record = byId.get(current)
      if (!record) {
        return {
          records: chain.reverse(),
          complete: false,
          leafId: startId,
          issue: 'missing_parent'
        }
      }

      chain.push(record)
      current = parentId(record)
    }

    return { records: chain.reverse(), complete: true, leafId: startId }
  }

  // An explicit active leaf is authoritative. If Claude points at a node that
  // is absent, or its parent chain is broken, do not silently switch branches.
  if (explicitLeafId) {
    if (!byId.has(explicitLeafId)) {
      return { records: [], complete: false, leafId: explicitLeafId, issue: 'leaf_missing' }
    }
    return buildChain(explicitLeafId)
  }

  const active = records.filter(
    record =>
      record.is_current === true ||
      record.isCurrent === true ||
      record.active === true ||
      record.selected === true ||
      record.is_active === true
  )
  if (active.length > 0) {
    const activeParentIds = new Set(active.map(parentId).filter(Boolean) as string[])
    const activeLeaves = active.filter(record => {
      const id = recordId(record)
      return Boolean(id && !activeParentIds.has(id))
    })
    const activeId = recordId(activeLeaves[0] || active[active.length - 1])
    if (activeId) return buildChain(activeId)
  }

  // No active pointer: choose the longest structurally complete leaf chain.
  // An incomplete chain never beats a shorter chain that actually reaches root.
  const parentIds = new Set(records.map(parentId).filter(Boolean) as string[])
  const leaves = records.filter(record => {
    const id = recordId(record)
    return Boolean(id && !parentIds.has(id))
  })

  let bestComplete: ClaudeBranchResolution | null = null
  let bestIncomplete: ClaudeBranchResolution | null = null
  for (const leaf of leaves) {
    const id = recordId(leaf)
    if (!id) continue
    const candidate = buildChain(id)
    if (candidate.complete) {
      if (!bestComplete || candidate.records.length >= bestComplete.records.length)
        bestComplete = candidate
    } else if (!bestIncomplete || candidate.records.length >= bestIncomplete.records.length) {
      bestIncomplete = candidate
    }
  }

  if (bestComplete) return bestComplete
  if (bestIncomplete) return bestIncomplete
  return { records, complete: false, issue: 'no_resolvable_leaf' }
}

/** Backward-compatible helper used by existing branch-selection tests. */
export function selectClaudeActiveBranch(
  records: ClaudeApiRecord[],
  payload: unknown
): ClaudeApiRecord[] {
  return resolveClaudeActiveBranch(records, payload).records
}

/**
 * Extract organization ID from the page.
 * Tries multiple strategies:
 * 1. Find org ID from API URLs in the page HTML
 * 2. Find from lastActiveOrg in page data
 * Analytics `_setUserId` is a user UUID, not an organization UUID, so it is
 * never used as an org candidate.
 */
function extractOrgId(): string | null {
  try {
    const html = document.documentElement?.innerHTML || ''

    // Strategy 1: Find org ID from API URLs
    const apiMatch = html.match(ORG_API_REGEX)
    if (apiMatch && apiMatch[1]) {
      return apiMatch[1]
    }

    // Strategy 2: Find from lastActiveOrg pattern
    const lastActiveMatch = html.match(LAST_ACTIVE_ORG_REGEX)
    if (lastActiveMatch && lastActiveMatch[1]) {
      return lastActiveMatch[1]
    }
  } catch {
    // HTML not available
  }

  return null
}

/**
 * Claude parser implementation
 */
export class ClaudeParser implements ProviderParser {
  platform = 'claude' as const

  /** Cached org ID to avoid re-extracting */
  private cachedOrgId: string | null = null
  private authenticationRequired = false
  private conversationListMeta: ClaudeConversationListMeta = { source: 'sidebar', complete: false }

  /** Safe aggregate signal for the scheduled-export status surface. */
  isAuthenticationRequired(): boolean {
    return this.authenticationRequired
  }

  /** Completeness metadata for the most recent history-list read. */
  getConversationListMeta(): ClaudeConversationListMeta {
    return { ...this.conversationListMeta }
  }

  /**
   * Check if current page is a Claude conversation
   */
  isConversationPage(): boolean {
    return !!(
      document.querySelector(CLAUDE_GENERIC_MESSAGE_SELECTOR) ||
      document.querySelector(CLAUDE_LEGACY_ROLE_SELECTOR) ||
      document.querySelector(CLAUDE_SEMANTIC_ROLE_SELECTOR) ||
      window.location.pathname.match(/\/chat\/[a-f0-9-]+/)
    )
  }

  /**
   * Get the conversation title from the page
   * Strategy:
   * 1. Parse document.title (most reliable: "Conversation Title | Claude" or "- Claude")
   * 2. Try first user message as fallback
   * 3. Last resort: "Untitled Conversation"
   */
  getConversationTitle(): string {
    return (
      cleanDocumentTitle(document.title, 'Claude') ||
      titleFromFirstMatch('[data-testid="user-message"]') ||
      titleFromFirstMatch('[data-role="user"]') ||
      'Untitled Conversation'
    )
  }

  /** Parse the currently rendered DOM snapshot. Claude marks this unverified. */
  async parseCurrentConversation(): Promise<Conversation | null> {
    try {
      const messages = this.extractMessages()
      if (messages.length === 0) return null

      const urlMatch = window.location.pathname.match(/\/chat\/([a-f0-9-]+)/)
      const conversationId = urlMatch?.[1] || generateId()

      return syncSourceCompleteness({
        id: conversationId,
        title: this.getConversationTitle(),
        url: window.location.href,
        messages,
        createdAt: this.extractCreatedAt(),
        platform: 'claude',
        source: 'dom',
        sourceCompleteness: 'unverified',
        verification: createVerificationEvidence({
          provider: 'claude',
          source: 'dom',
          transcript: {
            verified: false,
            method: 'dom-unverified',
            reasons: ['source_unverified']
          }
        })
      })
    } catch (error) {
      log.error(`DOM parse failed (${errorName(error)})`)
      return null
    }
  }

  /** Get the organization ID for API calls. Caches a valid result. */
  private async getOrgId(guard?: RunGuard): Promise<string | null> {
    if (this.cachedOrgId && UUID_REGEX.test(this.cachedOrgId)) return this.cachedOrgId

    const orgId = extractOrgId()
    if (orgId) {
      this.cachedOrgId = orgId
      return orgId
    }

    try {
      guard?.check()
      const response = await fetch('https://claude.ai/api/auth/session', {
        credentials: 'include'
      })
      if (isProviderThrottleResponse(response)) throw rateLimitErrorFromResponse(response)
      if (response.status === 401 || response.status === 403) {
        this.authenticationRequired = true
        return null
      }
      if (response.ok) {
        const data = await readJsonOrThrottle(response)
        if (data.orgID) {
          this.cachedOrgId = data.orgID
          this.authenticationRequired = false
          return data.orgID
        }
        if (data.organization?.id) {
          this.cachedOrgId = data.organization.id
          this.authenticationRequired = false
          return data.organization.id
        }
      }
    } catch (error) {
      if (isProviderRateLimitError(error)) throw error
      log.warn(`Session API unavailable (${errorName(error)})`)
    }

    const bootstrapOrgId = await this.getOrgIdFromBootstrap(guard)
    if (bootstrapOrgId) {
      this.cachedOrgId = bootstrapOrgId
      this.authenticationRequired = false
      return bootstrapOrgId
    }

    return null
  }

  /**
   * Organization ids from `/api/bootstrap` memberships, in provider order.
   * Used when the page's organization cannot open a conversation: accounts with
   * several memberships (for example a personal plan plus an Enterprise seat)
   * keep each conversation under the org it was created in.
   */
  private async getMembershipOrgIds(guard?: RunGuard): Promise<string[]> {
    try {
      guard?.check()
      const response = await fetch('https://claude.ai/api/bootstrap', { credentials: 'include' })
      if (isProviderThrottleResponse(response)) throw rateLimitErrorFromResponse(response)
      if (response.status === 401 || response.status === 403) {
        this.authenticationRequired = true
        return []
      }
      if (!response.ok) return []
      const data = await readJsonOrThrottle(response)
      const memberships: unknown[] = Array.isArray(data?.account?.memberships)
        ? data.account.memberships
        : []
      return memberships.flatMap(membership => {
        if (!membership || typeof membership !== 'object') return []
        const organization = (membership as Record<string, unknown>).organization
        const uuid = readPath(organization, 'uuid') || readPath(organization, 'id')
        return typeof uuid === 'string' && UUID_REGEX.test(uuid) ? [uuid] : []
      })
    } catch (error) {
      if (isProviderRateLimitError(error)) throw error
      return []
    }
  }

  private fetchDetailResponse(orgId: string, id: string, guard?: RunGuard): Promise<Response> {
    guard?.check()
    return fetch(
      `https://claude.ai/api/organizations/${encodeURIComponent(orgId)}/chat_conversations/${encodeURIComponent(id)}?tree=True&rendering_mode=messages&render_all_tools=true`,
      {
        credentials: 'include',
        headers: { Accept: 'application/json' }
      }
    )
  }

  /**
   * `/new` often has no organization URL in HTML, and `/api/auth/session` 404s
   * on current Claude builds. Probe `/api/bootstrap` memberships and keep the
   * first org that can list conversations.
   */
  private async getOrgIdFromBootstrap(guard?: RunGuard): Promise<string | null> {
    try {
      for (const candidate of await this.getMembershipOrgIds(guard)) {
        guard?.check()
        const probe = await fetch(
          `https://claude.ai/api/organizations/${candidate}/chat_conversations?limit=1&offset=0`,
          { credentials: 'include', headers: { Accept: 'application/json' } }
        )
        if (isProviderThrottleResponse(probe)) throw rateLimitErrorFromResponse(probe)
        if (probe.ok) return candidate
      }
    } catch (error) {
      if (isProviderRateLimitError(error)) throw error
      log.warn(`Bootstrap org discovery failed (${errorName(error)})`)
    }
    return null
  }

  /** Fetch Claude conversation history while retaining pagination completeness. */
  async fetchAllConversations(options?: ProviderRequestOptions): Promise<ConversationListItem[]> {
    const guard = options?.guard
    const conversations: ConversationListItem[] = []
    let offset = 0
    const limit = 100
    let hasMore = true
    let pagesFetched = 0
    let apiSucceeded = false
    let complete = true

    const fallbackToSidebar = () => {
      this.conversationListMeta = {
        source: 'sidebar',
        complete: false,
        ...(guard?.closed ? { windowClosed: true } : {})
      }
      return this.getConversationList()
    }

    const orgId = await this.getOrgId(guard)
    if (!orgId) {
      log.error('Could not determine organization ID')
      return fallbackToSidebar()
    }

    let throttled: unknown
    while (hasMore) {
      try {
        const { response, data } = await retryThrottledListPage(
          async () => {
            const response = await fetch(
              `https://claude.ai/api/organizations/${orgId}/chat_conversations?limit=${limit}&offset=${offset}`,
              {
                credentials: 'include',
                headers: { Accept: 'application/json' }
              }
            )
            if (isProviderThrottleResponse(response)) throw rateLimitErrorFromResponse(response)
            const readable = response.ok && response.status !== 401 && response.status !== 403
            return { response, data: readable ? await readJsonOrThrottle(response) : undefined }
          },
          { guard }
        )

        if (response.status === 401 || response.status === 403) {
          this.authenticationRequired = true
          complete = false
          log.error('Authentication error', { status: response.status })
          break
        }

        if (!response.ok || !data) {
          complete = false
          log.error('API error', { status: response.status })
          break
        }

        apiSucceeded = true
        pagesFetched += 1
        this.authenticationRequired = false
        const items = Array.isArray(data)
          ? data
          : Array.isArray(data.conversations)
            ? data.conversations
            : Array.isArray(data.items)
              ? data.items
              : []

        if (items.length === 0) break

        for (const item of items) {
          conversations.push({
            id: item.uuid || item.id,
            title: item.name || item.title || 'Untitled Conversation',
            url: `https://claude.ai/chat/${item.uuid || item.id}`,
            platform: 'claude',
            createdAt: item.created_at ? new Date(item.created_at).getTime() : undefined,
            updatedAt: claudeTimestamp(item.updated_at)
          })
        }

        offset += limit
        if (items.length < limit) hasMore = false
      } catch (error) {
        if (isProviderRateLimitError(error)) {
          // Nothing fetched: nothing to preserve, so report the throttle.
          if (pagesFetched === 0) throw error
          complete = false
          throttled = error
          break
        }
        complete = false
        log.error(`Error fetching conversations (${errorName(error)})`)
        break
      }
    }

    if (!apiSucceeded && conversations.length === 0) return fallbackToSidebar()

    this.conversationListMeta = {
      source: 'api',
      complete,
      pagesFetched,
      ...(throttled ? throttledListMeta(throttled) : {}),
      ...(guard?.closed ? { windowClosed: true } : {})
    }
    return conversations
  }

  /** Fetch structurally verified full conversation detail from the Claude API. */
  async fetchConversationDetail(
    id: string,
    _requestedTitle?: string,
    options?: ProviderRequestOptions
  ): Promise<Conversation | null> {
    const guard = options?.guard
    try {
      if (!id) {
        log.error('Missing conversation ID for detail fetch')
        return null
      }

      const orgId = await this.getOrgId(guard)
      if (!orgId) {
        log.error('Could not determine organization ID for detail fetch')
        return null
      }

      let response = await this.fetchDetailResponse(orgId, id, guard)

      if (isProviderThrottleResponse(response)) throw rateLimitErrorFromResponse(response)

      // The conversation may live under another membership of the same
      // account. Try those before treating the account as signed out.
      if (response.status === 403 || response.status === 404) {
        for (const candidate of await this.getMembershipOrgIds(guard)) {
          if (candidate === orgId) continue
          const alternate = await this.fetchDetailResponse(candidate, id, guard)
          if (isProviderThrottleResponse(alternate)) throw rateLimitErrorFromResponse(alternate)
          if (alternate.ok) {
            response = alternate
            break
          }
        }
      }

      if (response.status === 401 || response.status === 403) {
        this.authenticationRequired = true
        // Do not log the conversation ID: it is a private identifier.
        log.error('Auth error fetching conversation', { status: response.status })
        return null
      }

      if (!response.ok) {
        log.error('Failed to fetch conversation', { status: response.status })
        return null
      }

      this.authenticationRequired = false
      const data = await readJsonOrThrottle(response)
      const messages: ChatMessage[] = []
      const artifacts: ConversationArtifact[] = []

      const apiRecords = getApiMessageRecords(data) as ClaudeApiRecord[]
      const branch = resolveClaudeActiveBranch(apiRecords, data)
      if (!branch.complete) {
        log.error(`Refusing structurally incomplete API branch (${branch.issue ?? 'unknown'})`, {
          apiRecordCount: apiRecords.length,
          selectedRecordCount: branch.records.length
        })
        return null
      }

      for (const msg of branch.records) {
        const role = normalizeApiMessageRole(msg)
        if (!role) continue

        const content = extractClaudeMessageMarkdown(msg)
        const blocks = Array.isArray(msg.content)
          ? msg.content
          : Array.isArray(readPath(msg, 'message', 'content'))
            ? (readPath(msg, 'message', 'content') as unknown[])
            : []
        const attachments: ChatMessage['attachments'] = []
        // Claude exposes uploaded text files outside content blocks. Keep a
        // per-turn reference even without extracted text so upload-only turns
        // survive, and reuse document artifacts for optional body export.
        for (const file of Array.isArray(msg.attachments) ? msg.attachments : []) {
          if (!file || typeof file !== 'object') continue
          const name = firstString(file.file_name, file.name) || 'Uploaded File'
          attachments.push({ type: 'file', name, url: '', uploaded: role === 'user' })
          artifacts.push({
            type: 'document',
            title: name,
            content: typeof file.extracted_content === 'string' ? file.extracted_content : '',
            mimeType: firstString(file.file_type) || undefined,
            uploaded: role === 'user'
          })
        }
        for (const block of blocks) {
          if (!block || typeof block !== 'object') continue
          const typedBlock = block as ClaudeContentBlock
          const displayArtifact = extractClaudeDisplayArtifact(block as JsonRecord)
          if (
            displayArtifact &&
            !artifacts.some(
              artifact =>
                artifact.type === displayArtifact.type &&
                artifact.language === displayArtifact.language &&
                artifact.content === displayArtifact.content
            )
          ) {
            artifacts.push(displayArtifact)
          }
          if (typedBlock.type === 'image') {
            const url = firstString(
              typedBlock.source?.url,
              typedBlock.url,
              typedBlock.file?.url,
              typedBlock.source?.file?.url
            )
            if (url) {
              attachments.push({
                type: 'image',
                url,
                name:
                  firstString(typedBlock.title, typedBlock.file_name, typedBlock.name) || 'Image',
                uploaded: role === 'user'
              })
            }
            continue
          }
          if (typedBlock.type === 'tool_use' && typedBlock.input?.content) {
            const artifactType = inferClaudeArtifactType(block as JsonRecord)
            artifacts.push({
              type: artifactType,
              title: typedBlock.input.title || typedBlock.name || 'Artifact',
              content: typedBlock.input.content,
              language:
                typedBlock.input.language ||
                typedBlock.input.lang ||
                (artifactType === 'code' ? typedBlock.name : undefined),
              mimeType: typedBlock.input.mimeType
            })
          } else if (typedBlock.type === 'document') {
            artifacts.push({
              type: 'document',
              title: typedBlock.title || typedBlock.file_name || 'Uploaded File',
              content:
                typeof typedBlock.content === 'string' ? typedBlock.content : typedBlock.text || '',
              mimeType: typedBlock.media_type || typedBlock.mime_type,
              uploaded: role === 'user'
            })
          }
        }

        if (content.trim() || attachments.length > 0) {
          messages.push({
            id:
              typeof msg.uuid === 'string'
                ? msg.uuid
                : typeof msg.id === 'string'
                  ? msg.id
                  : generateId(),
            role,
            content: normalizeClaudeMarkdown(content),
            attachments: attachments.length ? attachments : undefined,
            timestamp: claudeTimestamp(
              msg.created_at ??
                msg.createdAt ??
                msg.create_time ??
                readPath(msg, 'message', 'created_at') ??
                readPath(msg, 'message', 'createdAt')
            )
          })
        }
      }

      if (messages.length === 0 && artifacts.length === 0) {
        log.error('API detail contained no exportable messages')
        return null
      }

      return syncSourceCompleteness({
        id: data.uuid || data.id || id,
        title: data.name || data.title || this.getConversationTitle(),
        url: `https://claude.ai/chat/${id}`,
        messages,
        createdAt: claudeTimestamp(data.created_at ?? data.createdAt ?? data.create_time),
        modelName:
          firstString(
            data.model,
            data.model_name,
            data.modelName,
            data.model_slug,
            data.metadata?.model,
            data.metadata?.model_name
          ) || undefined,
        platform: 'claude',
        artifacts: artifacts.length > 0 ? artifacts : undefined,
        source: 'api',
        sourceCompleteness: 'verified',
        verification: createVerificationEvidence({
          provider: 'claude',
          source: 'api',
          transcript: {
            verified: true,
            method: 'active-branch-root-chain',
            reasons: branch.issue ? [branch.issue] : ['selected_branch_reaches_root']
          }
        })
      })
    } catch (error) {
      if (isProviderRateLimitError(error)) throw error
      log.error(`Error fetching conversation detail (${errorName(error)})`)
      return null
    }
  }

  /** Extract all messages from the current Claude DOM snapshot. */
  private extractMessages(): ChatMessage[] {
    const messages: ChatMessage[] = []
    const candidateSelector = `${CLAUDE_GENERIC_MESSAGE_SELECTOR}, ${CLAUDE_SEMANTIC_ROLE_SELECTOR}, ${CLAUDE_LEGACY_ROLE_SELECTOR}`
    const messageContainers = document.querySelectorAll(candidateSelector)

    if (messageContainers.length > 0) {
      messageContainers.forEach(element => {
        if (this.shouldSkipNestedMessageCandidate(element)) return
        const message = this.parseMessageElement(element)
        if (message) messages.push(message)
      })
    } else {
      const fallbackMessages = document.querySelectorAll(
        '[aria-label*="Claude" i], [aria-label*="assistant" i], ' +
          '[aria-label*="user" i], [aria-label*="human" i]'
      )
      fallbackMessages.forEach(element => {
        const content = this.extractMessageContent(element)
        if (!content.trim()) return

        const role = this.determineRoleFromElement(element)
        if (!role) return

        messages.push({
          id: element.getAttribute('data-message-id') || generateId(),
          role,
          content: normalizeClaudeMarkdown(content)
        })
      })
    }

    return messages
  }

  /** Prefer one semantic node per rendered turn and skip nested mirrors. */
  private shouldSkipNestedMessageCandidate(element: Element): boolean {
    if (
      element.matches(CLAUDE_GENERIC_MESSAGE_SELECTOR) &&
      element.querySelector(`${CLAUDE_SEMANTIC_ROLE_SELECTOR}, ${CLAUDE_LEGACY_ROLE_SELECTOR}`)
    )
      return true

    if (
      element.hasAttribute('data-is-streaming') &&
      element.querySelector('[data-testid="assistant-message"]')
    )
      return true
    if (
      element.getAttribute('data-role') === 'assistant' &&
      element.querySelector('[data-testid="assistant-message"]')
    )
      return true
    if (
      element.getAttribute('data-role') === 'user' &&
      element.querySelector('[data-testid="user-message"]')
    )
      return true

    if (element.matches(CLAUDE_LEGACY_ROLE_SELECTOR)) {
      const semanticAncestor = element.parentElement?.closest(CLAUDE_SEMANTIC_ROLE_SELECTOR)
      if (semanticAncestor) return true
    }

    if (element.hasAttribute('data-role')) {
      const strongerAncestor = element.parentElement?.closest(
        '[data-testid="user-message"], [data-testid="assistant-message"], [data-is-streaming]'
      )
      if (strongerAncestor) return true
    }

    return false
  }

  /** Parse a message element from Claude's DOM. */
  private parseMessageElement(element: Element): ChatMessage | null {
    const testId = element.getAttribute('data-testid')
    const dataRole = element.getAttribute('data-role')?.toLowerCase() || ''
    let role: ChatMessage['role'] | null = null

    if (testId === 'user-message' || dataRole === 'user' || dataRole === 'human') {
      role = 'user'
    } else if (testId === 'assistant-message' || dataRole === 'assistant' || dataRole === 'ai') {
      role = 'assistant'
    } else if (
      element.hasAttribute('data-is-streaming') ||
      element.matches(CLAUDE_LEGACY_ROLE_SELECTOR)
    ) {
      role = 'assistant'
    } else if (testId === 'chat-message') {
      const hasUserIndicator = element.querySelector(
        '[data-testid="user-message"], [data-role="user"]'
      )
      const hasAssistantIndicator = element.querySelector(
        '[data-testid="assistant-message"], [data-role="assistant"], [data-is-streaming], ' +
          CLAUDE_LEGACY_ROLE_SELECTOR
      )

      if (hasUserIndicator) role = 'user'
      else if (hasAssistantIndicator) role = 'assistant'
      else role = this.determineRoleFromElement(element)
    }

    if (!role) return null

    const contentElement =
      element.querySelector('.prose, [class*="markdown"]') ||
      element.querySelector('.font-claude-message, .font-claude-response, [class*="content"]') ||
      element

    const content = this.extractMessageContent(contentElement)
    if (!content.trim()) return null

    const messageId =
      element.getAttribute('data-message-id') ||
      element.querySelector('[data-message-id]')?.getAttribute('data-message-id') ||
      generateId()

    return {
      id: messageId,
      role,
      content: normalizeClaudeMarkdown(content),
      ...buildDomMessageExtras(contentElement, role),
      timestamp: claudeTimestamp(
        element.querySelector('time[datetime]')?.getAttribute('datetime') ||
          element.getAttribute('data-timestamp') ||
          element.getAttribute('data-created-at')
      )
    }
  }

  /** Determine the role of a message from explicit semantic words only. */
  private determineRoleFromElement(element: Element): ChatMessage['role'] | null {
    const classText = Array.from(element.classList || [])
      .join(' ')
      .toLowerCase()
    const hasUserClass = /(?:^|[\s_-])(user|human)(?:[\s_-]|$)/.test(classText)
    const hasAssistantClass =
      /(?:^|[\s_-])(assistant|claude)(?:[\s_-]|$)/.test(classText) ||
      /(?:^|[\s_-])claude-response(?:[\s_-]|$)/.test(classText)

    if (hasUserClass) return 'user'
    if (hasAssistantClass) return 'assistant'

    const ariaLabel = element.getAttribute('aria-label')?.toLowerCase() || ''
    if (/\b(user|human|you)\b/.test(ariaLabel)) return 'user'
    if (/\b(assistant|claude)\b/.test(ariaLabel) || /\bai assistant\b/.test(ariaLabel))
      return 'assistant'

    if (element.hasAttribute('data-is-streaming')) return 'assistant'

    const roleAttr = element.getAttribute('role')?.toLowerCase() || ''
    if (roleAttr === 'user' || roleAttr === 'human') return 'user'
    if (roleAttr === 'assistant' || roleAttr === 'ai') return 'assistant'

    return null
  }

  /** Extract clean Markdown content from a message element. */
  private extractMessageContent(element: Element): string {
    const clone = element.cloneNode(true) as Element
    return claudeElementToMarkdown(clone)
  }

  /** Extract conversation creation timestamp. */
  private extractCreatedAt(): number | undefined {
    return extractPageCreatedAt()
  }

  /** Get list of conversations from the sidebar (DOM-based, limited to visible items). */
  getConversationList(): ConversationListItem[] {
    return collectSidebarConversationList({
      selectors: [
        'nav a[href*="/chat/"]',
        'aside a[href*="/chat/"]',
        '[class*="sidebar"] a[href*="/chat/"]',
        '[class*="nav"] a[href*="/chat/"]',
        'a[href^="/chat/"]'
      ],
      platform: 'claude',
      resolveId: href => {
        const id = href.match(/\/chat\/([a-f0-9-]+)/)?.[1]
        return id && UUID_REGEX.test(id) ? id : null
      }
    })
  }
}

const parser = new ClaudeParser()

// Observed-DOM snapshot: the labelled fallback offered when the provider
// API cannot verify the transcript, so the user is never left with only an error.
const domSnapshot = createDomSnapshotSupport(
  parser,
  `${CLAUDE_GENERIC_MESSAGE_SELECTOR}, ${CLAUDE_SEMANTIC_ROLE_SELECTOR}, ${CLAUDE_LEGACY_ROLE_SELECTOR}`
)

// Claude virtualizes long histories, so DOM detail is diagnostic/rendering data
// only. The API transcript must pass structural verification before export.
registerParserMessageHandler({
  platform: 'claude',
  parser,
  getSnapshotContext: domSnapshot.getSnapshotContext,
  capturePageSnapshot: domSnapshot.capturePageSnapshot,
  extractConversationId: url => url.match(/\/chat\/([a-f0-9-]+)/)?.[1] ?? null,
  requireApiDetailForCurrentExport: true,
  preferApiDetailWhenComplete: true,
  apiDetailUnavailableError:
    'Claude did not return a verifiably complete conversation. Export was stopped instead of saving a potentially truncated DOM snapshot. Reload Claude and try again.',
  logApiError: error => log.error(`API fetch error (${errorName(error)})`),
  logParseError: error => log.error(`parseCurrentConversation error (${errorName(error)})`)
})

runParserMain(parser)
