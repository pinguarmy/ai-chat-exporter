/**
 * Shared content-script runtime for the platform parsers.
 *
 * Each contents/*-parser.ts used to end with a verbatim copy of the page-load
 * main() routine and the popup message listener (PARSE_CONVERSATION,
 * DETECT_PLATFORM, FETCH_CONVERSATION_LIST, FETCH_ALL_CONVERSATIONS,
 * FETCH_CONVERSATION_DETAIL). This module hosts that shared pipeline; a parser
 * only supplies its platform name, parser instance, URL conversation-ID
 * extractor, and — where its flow genuinely differs (e.g. Gemini) — branch
 * handler overrides.
 */
import type { AttachmentAssetRef, Conversation, ConversationListItem } from '../core/types'
import type { AssetFetchOutcome } from '../core/asset-resolution'
import type { ProviderParser } from './provider-parser'
import {
  analyzeConversationIntegrity,
  isConversationExportable
} from '../core/conversation-integrity'
import { mergeRenderedImageAttachments, preferMoreCompleteConversation } from './parser-fallback'
import {
  isProviderRateLimitError,
  rateLimitedResponse,
  readRateLimit
} from '../core/provider-rate-limit'

/**
 * The runtime depends on the full provider contract; kept as an alias so
 * existing imports keep compiling.
 */
export type ParserRuntimeParser = ProviderParser

type ParseRequest = { type: 'PARSE_CONVERSATION'; data?: { forceVerify?: boolean } }
type DetailRequest = { type: 'FETCH_CONVERSATION_DETAIL'; data: { id: string; title?: string } }
type ListRequest = { type: 'FETCH_ALL_CONVERSATIONS' }
type ResolveAssetRequest = { type: 'RESOLVE_ASSET'; data: { ref: AttachmentAssetRef } }
export type ParserRequest =
  | ParseRequest
  | DetailRequest
  | ListRequest
  | ResolveAssetRequest
  | { type: 'DETECT_PLATFORM' }
  | { type: 'PARSE_PAGE' }
  | { type: 'FETCH_CONVERSATION_LIST' }

export interface ParserResponse {
  data?:
    | Conversation
    | ConversationListItem[]
    | null
    | { platform: string; isConversationPage: boolean; title: string | null }
    | AssetFetchOutcome
  error?: string
  meta?: Record<string, unknown>
}

type SendResponse = (response?: ParserResponse) => void
type BranchHandler<T extends ParserRequest> = (
  message: T,
  sendResponse: SendResponse
) => boolean | void

const REQUEST_TYPES = new Set([
  'PARSE_CONVERSATION',
  'FETCH_CONVERSATION_DETAIL',
  'FETCH_ALL_CONVERSATIONS',
  'DETECT_PLATFORM',
  'PARSE_PAGE',
  'FETCH_CONVERSATION_LIST',
  'RESOLVE_ASSET'
])

function isParserRequest(message: { type: unknown; data?: unknown }): message is ParserRequest {
  const data = message.data
  if (message.type === 'FETCH_CONVERSATION_DETAIL') {
    if (!data || typeof data !== 'object') return false
    const detail = data as { id?: unknown; title?: unknown }
    return (
      typeof detail.id === 'string' &&
      Boolean(detail.id.trim()) &&
      (detail.title === undefined || typeof detail.title === 'string')
    )
  }
  if (message.type === 'RESOLVE_ASSET') {
    const ref = (data as { ref?: unknown } | undefined)?.ref as
      { provider?: unknown; fileId?: unknown; conversationId?: unknown; url?: unknown } | undefined
    if (!ref || typeof ref !== 'object' || typeof ref.provider !== 'string') return false
    // Grok images are fetched by URL; ChatGPT images by file id.
    if (ref.provider === 'grok') return typeof ref.url === 'string'
    return (
      typeof ref.fileId === 'string' &&
      (ref.conversationId === undefined || typeof ref.conversationId === 'string')
    )
  }
  if (message.type === 'PARSE_CONVERSATION' && data !== undefined) {
    if (!data || typeof data !== 'object') return false
    const force = (data as { forceVerify?: unknown }).forceVerify
    return force === undefined || typeof force === 'boolean'
  }
  return typeof message.type === 'string' && REQUEST_TYPES.has(message.type)
}

export interface ParserRuntimeConfig {
  platform: string
  parser: ParserRuntimeParser
  /** Extract the current conversation ID from the page URL. */
  extractConversationId?: (url: string) => string | null | undefined
  logApiError?: (error: unknown) => void
  logParseError?: (error: unknown) => void
  /** Require a provider-verified detail source instead of trusting live DOM. */
  requireApiDetailForCurrentExport?: boolean
  /** Prefer a healthy provider API result even when rendered DOM is longer. */
  preferApiDetailWhenComplete?: boolean
  /** Provider-specific user-facing error when authoritative detail is unavailable. */
  apiDetailUnavailableError?: string
  handleParseConversation?: BranchHandler<ParseRequest>
  handleFetchAllConversations?: BranchHandler<ListRequest>
  handleFetchConversationDetail?: BranchHandler<DetailRequest>
}

function apiDetailError(
  config: ParserRuntimeConfig,
  conversation: Conversation | null,
  apiConversation?: Conversation | null
): ParserResponse {
  const apiIntegrity = analyzeConversationIntegrity(apiConversation)
  return {
    error:
      config.apiDetailUnavailableError ||
      'The complete conversation could not be verified from the provider API, so export was stopped to avoid silent data loss.',
    meta: {
      source: 'dom',
      apiDetailRequired: true,
      domMessageCount: conversation?.messages?.length || 0,
      apiMessageCount: apiIntegrity.messageCount,
      apiIntegrityStatus: apiIntegrity.status,
      apiIntegrityReasons: apiIntegrity.reasons,
      verification: apiConversation?.verification ?? conversation?.verification
    }
  }
}

/** Register the shared popup-message listener for a platform parser. */
export function registerParserMessageHandler(config: ParserRuntimeConfig): void {
  const { platform, parser } = config
  // A background-tab hydration loop can ask PARSE_CONVERSATION repeatedly.
  // Cache deterministic authoritative-detail failures briefly so one provider
  // outage does not become an API request every 750 ms. User-triggered reads
  // can explicitly bypass this cache so the Retry button is a real retry.
  const detailFailureCache = new Map<
    string,
    { at: number; response: ParserResponse; retryAfterMs?: number }
  >()
  // Never longer than 30 s: an orchestrator that backs off >= 30 s after a
  // throttle must reach the provider again, not this cache.
  const DETAIL_FAILURE_COOLDOWN_MS = 30_000

  const getCachedFailure = (id: string): ParserResponse | null => {
    const cached = detailFailureCache.get(id)
    if (!cached) return null
    const age = Date.now() - cached.at
    if (age >= DETAIL_FAILURE_COOLDOWN_MS) {
      detailFailureCache.delete(id)
      return null
    }
    if (cached.retryAfterMs !== undefined) {
      // A throttled outcome keeps its shape, with what is left of Retry-After.
      return rateLimitedResponse({
        error: undefined,
        meta: { rateLimited: true, retryAfterMs: cached.retryAfterMs - age }
      })
    }
    return cached.response
  }

  const cacheFailure = (id: string, response: ParserResponse) => {
    const signal = readRateLimit(response)
    detailFailureCache.set(id, {
      at: Date.now(),
      response,
      ...(signal.rateLimited && signal.retryAfterMs !== undefined
        ? { retryAfterMs: signal.retryAfterMs }
        : {})
    })
  }

  chrome.runtime.onMessage.addListener((raw: unknown, _sender, sendResponse: SendResponse) => {
    if (!raw || typeof raw !== 'object') return
    const candidate = raw as { type: unknown; data?: unknown }
    if (typeof candidate.type !== 'string' || !REQUEST_TYPES.has(candidate.type)) return
    if (!isParserRequest(candidate)) {
      sendResponse({ error: 'Invalid provider request' })
      return
    }
    const message = candidate as ParserRequest
    if (message.type === 'PARSE_CONVERSATION') {
      if (config.handleParseConversation)
        return config.handleParseConversation(message, sendResponse)
      const id = config.extractConversationId?.(window.location.href)
      if (config.requireApiDetailForCurrentExport && !id) {
        sendResponse({ data: null, meta: { noConversation: true } })
        return
      }
      parser
        .parseCurrentConversation()
        .then(conversation => {
          if (!id) {
            if (!conversation) {
              sendResponse({ data: null, meta: { noConversation: true } })
              return
            }
            if (config.requireApiDetailForCurrentExport)
              sendResponse(apiDetailError(config, conversation))
            else sendResponse({ data: conversation })
            return
          }

          const forceVerify = message.data?.forceVerify === true
          if (config.requireApiDetailForCurrentExport && !forceVerify) {
            const cachedFailure = getCachedFailure(id)
            if (cachedFailure) {
              sendResponse(cachedFailure)
              return
            }
          }

          parser
            .fetchConversationDetail(id)
            .then(apiConv => {
              const apiIntegrity = analyzeConversationIntegrity(apiConv)
              const apiExportable = isConversationExportable(apiConv)
              if (config.requireApiDetailForCurrentExport && !apiExportable) {
                const response = apiDetailError(config, conversation, apiConv)
                cacheFailure(id, response)
                sendResponse(response)
                return
              }

              detailFailureCache.delete(id)
              const preferred =
                config.preferApiDetailWhenComplete && apiExportable
                  ? apiConv
                  : preferMoreCompleteConversation(conversation, apiConv)
              const renderedFallback = preferred === apiConv ? conversation : apiConv
              sendResponse({
                data: mergeRenderedImageAttachments(preferred, renderedFallback),
                meta: {
                  source: preferred === apiConv ? 'api' : 'dom',
                  sourceCompleteness: preferred?.sourceCompleteness,
                  verification: preferred?.verification,
                  domMessageCount: conversation?.messages?.length || 0,
                  apiMessageCount: apiIntegrity.messageCount,
                  apiIntegrityStatus: apiIntegrity.status
                }
              })
            })
            .catch(error => {
              config.logApiError?.(error)
              if (config.requireApiDetailForCurrentExport) {
                // A throttle is not "detail unavailable": answer the rate-limited
                // shape so a caller polling this tab can stop immediately.
                const response = isProviderRateLimitError(error)
                  ? rateLimitedResponse(error)
                  : apiDetailError(config, conversation)
                cacheFailure(id, response)
                sendResponse(response)
              } else {
                sendResponse({ data: conversation })
              }
            })
        })
        .catch(error => {
          config.logParseError?.(error)
          sendResponse({ error: error instanceof Error ? error.message : String(error) })
        })
      return true
    }

    // One image for a PDF/ZIP export. Always answers an outcome, never the
    // reference back, and never throws the export away.
    if (message.type === 'RESOLVE_ASSET') {
      const resolve = parser.resolveAsset
      if (!resolve || message.data.ref.provider !== platform) {
        sendResponse({ data: { status: 'failed', reason: 'unavailable' } })
        return
      }
      resolve
        .call(parser, message.data.ref)
        .then(outcome => sendResponse({ data: outcome }))
        .catch(() => sendResponse({ data: { status: 'failed', reason: 'network' } }))
      return true
    }

    // The rendered page only, for an explicitly unverified copy when the
    // provider cannot verify the transcript. Never routed through overrides.
    if (message.type === 'PARSE_PAGE') {
      parser
        .parseCurrentConversation()
        .then(conversation => sendResponse({ data: conversation }))
        .catch(() => sendResponse({ error: 'Page content could not be read.' }))
      return true
    }

    if (message.type === 'DETECT_PLATFORM') {
      sendResponse({
        data: {
          platform,
          isConversationPage: parser.isConversationPage(),
          title: parser.getConversationTitle()
        }
      })
    }

    if (message.type === 'FETCH_CONVERSATION_LIST') {
      try {
        const list = parser.getConversationList()
        sendResponse({ data: list })
      } catch (error) {
        sendResponse({ error: (error as Error).message })
      }
    }

    if (message.type === 'FETCH_ALL_CONVERSATIONS') {
      if (config.handleFetchAllConversations)
        return config.handleFetchAllConversations(message, sendResponse)
      const fetchAll = parser.fetchAllConversations
      if (!fetchAll) {
        sendResponse({ error: 'Full conversation history is unavailable for this provider.' })
        return
      }
      fetchAll
        .call(parser)
        .then(list => {
          sendResponse({
            data: list,
            meta: {
              ...(parser.getConversationListMeta?.() || {}),
              authRequired: parser.isAuthenticationRequired()
            }
          })
        })
        .catch(error => {
          if (isProviderRateLimitError(error)) {
            const limited = rateLimitedResponse(error)
            sendResponse({
              ...limited,
              meta: {
                ...(parser.getConversationListMeta?.() || {}),
                ...limited.meta,
                authRequired: parser.isAuthenticationRequired()
              }
            })
            return
          }
          try {
            const fallbackList = parser.getConversationList()
            sendResponse({
              data: fallbackList,
              meta: {
                source: 'sidebar',
                complete: false,
                authRequired: parser.isAuthenticationRequired()
              }
            })
          } catch {
            sendResponse({
              error: (error as Error).message,
              meta: { authRequired: parser.isAuthenticationRequired() }
            })
          }
        })
      return true
    }

    if (message.type === 'FETCH_CONVERSATION_DETAIL') {
      if (config.handleFetchConversationDetail)
        return config.handleFetchConversationDetail(message, sendResponse)
      const requestedId = message.data?.id
      parser
        .fetchConversationDetail(requestedId)
        .then(conversation => {
          if (config.requireApiDetailForCurrentExport && !isConversationExportable(conversation)) {
            const response = apiDetailError(config, null, conversation)
            if (typeof requestedId === 'string' && requestedId) cacheFailure(requestedId, response)
            sendResponse(response)
            return
          }
          if (typeof requestedId === 'string' && requestedId) detailFailureCache.delete(requestedId)
          sendResponse({
            data: conversation,
            meta: conversation
              ? {
                  source: conversation.source,
                  sourceCompleteness: conversation.sourceCompleteness,
                  verification: conversation.verification
                }
              : undefined
          })
        })
        .catch(error => {
          config.logApiError?.(error)
          if (isProviderRateLimitError(error)) {
            const response = rateLimitedResponse(error)
            if (
              config.requireApiDetailForCurrentExport &&
              typeof requestedId === 'string' &&
              requestedId
            )
              cacheFailure(requestedId, response)
            sendResponse(response)
          } else if (config.requireApiDetailForCurrentExport) {
            const response = apiDetailError(config, null)
            if (typeof requestedId === 'string' && requestedId) cacheFailure(requestedId, response)
            sendResponse(response)
          } else {
            sendResponse({ error: error instanceof Error ? error.message : String(error) })
          }
        })
      return true
    }
  })
}
