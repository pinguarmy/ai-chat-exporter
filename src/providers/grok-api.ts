import { extractGrokActivity } from './grok-activity'
import type {
  ChatMessage,
  Conversation,
  ConversationListItem,
  MessageReference
} from '../core/types'
import { createVerificationEvidence, syncSourceCompleteness } from '../core/verification'
import { stripProviderArtifacts } from '../core/dom-utils'
import {
  isProviderRateLimitError,
  isProviderThrottleResponse,
  readJsonOrThrottle,
  rateLimitErrorFromResponse
} from '../core/provider-rate-limit'
import {
  dedupeMessageReferences,
  sanitizeReferenceUrl,
  normalizeReferenceTitle,
  isPrivateReferenceUrl
} from '../core/message-references'
import { retryThrottledListPage } from './throttle-retry'
import { extractGrokResponseMedia, markGrokCitations, placeGrokCitations } from './grok-media'

type JsonRecord = Record<string, unknown>

type FetchResponse = {
  ok: boolean
  status?: number
  headers?: unknown
  json: () => Promise<unknown>
}

type FetchLike = (input: string, init?: RequestInit) => Promise<FetchResponse>

const GROK_LIST_PAGE_SIZE = 100
const MAX_GROK_LIST_PAGES = 200

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

function timestamp(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value < 10_000_000_000 ? value * 1000 : value
  }
  const date = nonEmptyString(value)
  if (!date) return undefined

  const numeric = Number(date)
  if (Number.isFinite(numeric)) return numeric < 10_000_000_000 ? numeric * 1000 : numeric

  const result = new Date(date).getTime()
  return Number.isNaN(result) ? undefined : result
}

function responseRole(sender: unknown): ChatMessage['role'] | null {
  const normalized = nonEmptyString(sender)?.toLowerCase()
  if (normalized === 'human' || normalized === 'user') return 'user'
  if (normalized === 'assistant' || normalized === 'bot' || normalized === 'grok')
    return 'assistant'
  return null
}

function listRecords(payload: unknown): JsonRecord[] {
  if (!isRecord(payload)) return []

  return Object.values(payload).flatMap(value =>
    Array.isArray(value) ? value.filter(isRecord) : []
  )
}

/**
 * Extract public web source references from Grok's webSearchResults.
 * Only HTTP(S) URLs with titles are included; private connectors are flagged.
 */
function extractGrokWebReferences(response: JsonRecord): MessageReference[] {
  const items = Array.isArray(response.webSearchResults) ? response.webSearchResults : []
  const references: MessageReference[] = []
  for (const item of items) {
    if (!isRecord(item)) continue
    const url = sanitizeReferenceUrl(item.url)
    if (!url) continue
    const title = normalizeReferenceTitle(item.title, '')
    if (!title) continue
    references.push({
      type: 'web',
      title,
      url,
      private: isPrivateReferenceUrl(url)
    })
  }
  return dedupeMessageReferences(references)
}

/**
 * Fetch the conversations exposed by Grok's current same-origin web API.
 * The response envelope has changed over time, so we accept only direct
 * top-level record arrays and require an explicit conversation identifier.
 */
export async function fetchGrokConversationList(
  baseFetch: FetchLike = fetch
): Promise<ConversationListItem[]> {
  const result = await fetchGrokConversationListWithStatus(baseFetch)
  // This plain form has no way to flag a partial list, so a partial one fails.
  if (result.throttled) throw result.throttled
  return result.conversations
}

/**
 * Like {@link fetchGrokConversationList}, but a throttle after at least one
 * page succeeded returns the pages read so far plus the rate-limit error
 * instead of throwing. A throttle before any page succeeded still throws.
 */
export async function fetchGrokConversationListWithStatus(
  fetchFn: FetchLike = fetch,
  sleep?: (ms: number) => Promise<void>
): Promise<{ conversations: ConversationListItem[]; throttled?: Error }> {
  const seenConversationIds = new Set<string>()
  const seenPageTokens = new Set<string>()
  const conversations: ConversationListItem[] = []
  let pageToken: string | null = null

  try {
    for (let page = 0; page < MAX_GROK_LIST_PAGES; page++) {
      const url =
        `https://grok.com/rest/app-chat/conversations?pageSize=${GROK_LIST_PAGE_SIZE}` +
        (pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '')
      let payload: unknown
      try {
        // A throttled page is retried (same pageToken) a few times before giving up.
        payload = await retryThrottledListPage(
          async () => {
            const response = await fetchFn(url, {
              credentials: 'include',
              headers: { Accept: 'application/json' }
            })
            if (isProviderThrottleResponse(response)) throw rateLimitErrorFromResponse(response)
            if (response.status === 401 || response.status === 403)
              throw new Error('Authentication required')
            if (!response.ok) throw new Error('Grok history request failed')
            return await readJsonOrThrottle(response as unknown as Response)
          },
          { sleep }
        )
      } catch (error) {
        if (isProviderRateLimitError(error) && conversations.length > 0) {
          return { conversations, throttled: error as Error }
        }
        throw error
      }
      if (!isRecord(payload)) throw new Error('Grok history request failed')
      for (const record of listRecords(payload)) {
        const id = nonEmptyString(record.conversationId) || nonEmptyString(record.id)
        if (!id || seenConversationIds.has(id)) continue

        seenConversationIds.add(id)
        conversations.push({
          id,
          title:
            nonEmptyString(record.title) || nonEmptyString(record.name) || 'Untitled Conversation',
          url: `https://grok.com/c/${encodeURIComponent(id)}`,
          platform: 'grok',
          createdAt:
            timestamp(record.createTime) ??
            timestamp(record.createdAt) ??
            timestamp(record.created_at),
          updatedAt: timestamp(record.modifyTime)
        })
      }

      const nextPageToken = nonEmptyString(payload.nextPageToken)
      if (!nextPageToken) return { conversations }
      if (seenPageTokens.has(nextPageToken)) throw new Error('Grok history pagination loop')

      seenPageTokens.add(nextPageToken)
      pageToken = nextPageToken
    }
  } catch (error) {
    if (isProviderRateLimitError(error)) throw error
    if (error instanceof Error && error.message === 'Authentication required') throw error
    throw error instanceof Error ? error : new Error('Grok history request failed')
  }

  throw new Error('Grok history pagination exceeded safe page limit')
}

/**
 * Load a Grok conversation by ID without navigating the browser. Grok exposes
 * metadata, response-node IDs, and message bodies as separate same-origin API
 * calls; keeping that sequence here prevents bulk export from reading the open
 * chat's DOM for every selected row.
 */
export async function fetchGrokConversationDetail(
  id: string,
  fetchFn: FetchLike = fetch
): Promise<Conversation | null> {
  if (!id.trim()) return null

  const encodedId = encodeURIComponent(id)
  const requestInit: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json' }
  }

  try {
    const detailResponse = await fetchFn(
      `https://grok.com/rest/app-chat/conversations_v2/${encodedId}`,
      requestInit
    )
    if (isProviderThrottleResponse(detailResponse)) throw rateLimitErrorFromResponse(detailResponse)
    if (!detailResponse.ok) return null

    const detailPayload = await readJsonOrThrottle(detailResponse as unknown as Response)
    const detail =
      isRecord(detailPayload) && isRecord(detailPayload.conversation)
        ? detailPayload.conversation
        : null
    const conversationId =
      detail && (nonEmptyString(detail.conversationId) || nonEmptyString(detail.id))
    if (!detail || conversationId !== id) return null

    const nodeResponse = await fetchFn(
      `https://grok.com/rest/app-chat/conversations/${encodedId}/response-node`,
      requestInit
    )
    if (isProviderThrottleResponse(nodeResponse)) throw rateLimitErrorFromResponse(nodeResponse)
    if (!nodeResponse.ok) return null

    const nodePayload = await readJsonOrThrottle(nodeResponse as unknown as Response)
    const nodes =
      isRecord(nodePayload) && Array.isArray(nodePayload.responseNodes)
        ? nodePayload.responseNodes.filter(isRecord)
        : []
    // Detect in-flight streaming responses from the response-node payload.
    const inflightResponses =
      isRecord(nodePayload) && Array.isArray(nodePayload.inflightResponses)
        ? nodePayload.inflightResponses
        : []
    const hasInflight = inflightResponses.length > 0
    const responseIds = Array.from(
      new Set(
        nodes
          .map(node => nonEmptyString(node.responseId))
          .filter((responseId): responseId is string => responseId !== null)
      )
    )
    if (responseIds.length === 0) return null

    const messagesResponse = await fetchFn(
      `https://grok.com/rest/app-chat/conversations/${encodedId}/load-responses`,
      {
        ...requestInit,
        method: 'POST',
        headers: {
          ...requestInit.headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ responseIds })
      }
    )
    if (isProviderThrottleResponse(messagesResponse))
      throw rateLimitErrorFromResponse(messagesResponse)
    if (!messagesResponse.ok) return null

    const messagesPayload = await readJsonOrThrottle(messagesResponse as unknown as Response)
    const responseRecords =
      isRecord(messagesPayload) && Array.isArray(messagesPayload.responses)
        ? messagesPayload.responses.filter(isRecord)
        : []
    const responseById = new Map(
      responseRecords
        .map(record => [nonEmptyString(record.responseId), record] as const)
        .filter((entry): entry is readonly [string, JsonRecord] => entry[0] !== null)
    )
    const messages: ChatMessage[] = []
    let missingResponses = 0
    let hasPartialResponse = false

    for (const responseId of responseIds) {
      const response = responseById.get(responseId)
      if (!response) {
        missingResponses += 1
        continue
      }

      // A response still being streamed is not a verified terminal state.
      if (response.partial === true) {
        hasPartialResponse = true
      }

      const role = responseRole(response.sender)
      if (!role) {
        missingResponses += 1
        continue
      }
      const rawMessage = typeof response.message === 'string' ? response.message : ''
      // Place generated images at their render tags before provider-only
      // markup is stripped, then keep every image as an attachment once.
      const cited = markGrokCitations(response, rawMessage)
      const media = extractGrokResponseMedia(response, cited.text, role)

      // Grok's API sometimes embeds citation-card XML in the message body.
      // Keep the Markdown, but remove provider-only UI markup before the
      // conversation reaches any export format.
      const { content, spans } = placeGrokCitations(stripProviderArtifacts(media.content).trim())
      // A response is real when it has text or images; neither means the body
      // is missing and the transcript cannot be verified.
      if (!content && media.imageCount === 0) {
        missingResponses += 1
        continue
      }

      const found = extractGrokWebReferences(response)
      // With citations in the text the sources are the cited pages; everything
      // else Grok only looked at stays with its search steps.
      const references = cited.urls.length
        ? cited.urls.map(
            url =>
              found.find(reference => reference.url === url) ?? {
                type: 'web' as const,
                title: new URL(url).hostname,
                url,
                private: isPrivateReferenceUrl(url)
              }
          )
        : found
      const activity = role === 'assistant' ? extractGrokActivity(response) : undefined

      messages.push({
        id: responseId,
        role,
        content,
        timestamp: timestamp(response.createTime),
        ...(media.attachments.length ? { attachments: media.attachments } : {}),
        ...(references.length ? { references } : {}),
        ...(spans.length ? { citationSpans: spans } : {}),
        ...(activity ? { activity } : {})
      })
    }

    if (messages.length === 0) return null
    // Only verify when all responses are present and none are partial/inflight.
    const complete = missingResponses === 0 && !hasPartialResponse && !hasInflight
    const incompleteReasons: string[] = []
    if (missingResponses > 0) incompleteReasons.push('missing_response_bodies')
    if (hasPartialResponse) incompleteReasons.push('partial_response')
    if (hasInflight) incompleteReasons.push('inflight_responses')

    return syncSourceCompleteness({
      id,
      title: nonEmptyString(detail.title) || 'Untitled Conversation',
      url: `https://grok.com/c/${encodedId}`,
      messages,
      createdAt: timestamp(detail.createTime),
      modelName:
        nonEmptyString(detail.modelName) ||
        nonEmptyString(detail.model) ||
        nonEmptyString(detail.model_name) ||
        undefined,
      platform: 'grok',
      source: 'api',
      sourceCompleteness: complete ? 'verified' : 'unverified',
      verification: createVerificationEvidence({
        provider: 'grok',
        source: 'api',
        transcript: {
          verified: complete,
          method: complete ? 'provider-api-complete' : 'provider-api-incomplete',
          reasons: complete ? ['source_verified'] : incompleteReasons
        }
      }),
      rawProviderPayload: JSON.stringify({
        conversation: detailPayload,
        responseNodes: nodePayload,
        responses: messagesPayload
      })
    })
  } catch (error) {
    if (isProviderRateLimitError(error)) throw error
    return null
  }
}
