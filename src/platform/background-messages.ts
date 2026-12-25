/**
 * Typed contract for `chrome.runtime.sendMessage` requests that target the
 * background service worker.
 *
 * - `BackgroundMessageSpec` is the single source of truth: one entry per
 *   message type, with the `data` payload a sender supplies and the `data`
 *   payload the worker answers with.
 * - `isBackgroundRequest` is the runtime envelope check used by the worker.
 *   It is intentionally lenient about `data`: every handler already validates
 *   its own payload and answers with a specific, user-visible error string,
 *   and those answers (and their ordering relative to the sender checks) are
 *   part of the extension's behavior.
 * - `sendBackgroundMessage` is the typed sender used by extension pages.
 *
 * This module only has type-level dependencies on feature modules so it can
 * be imported from any extension context without pulling in worker code.
 */
import type {
  Conversation,
  BackgroundListItem,
  ConversationListItem,
  ExportablePlatform,
  ExtensionSettings,
  BackgroundAssetRef
} from '../core/types'
import type { AssetFetchOutcome } from '../core/asset-resolution'
import type { ManualExportJob } from './manual-export-job'

/** A conversation as it crosses the process boundary: archive-only payload removed. */
export type TransferableConversation = Omit<Conversation, 'rawProviderPayload'>

export interface BackgroundConversationDetailRequest {
  item: BackgroundListItem
  requestId?: string
}

export interface StartManualExportData {
  items?: BackgroundListItem[]
  settings?: ExtensionSettings
  /** Resume the persisted job; `items` and `settings` are then ignored. */
  resume?: boolean
}

export interface ExportRequestData {
  conversation: TransferableConversation
  format: string
  filename?: string
  /** Last-activity time from the list the conversation was chosen in. */
  sourceUpdatedAt?: number
}

export interface ExportedConversationIdsRequest {
  platform: ExportablePlatform
  conversations: Pick<ConversationListItem, 'id' | 'updatedAt'>[]
}

/** The shape every message answers with: a payload or an error string. */
export interface BackgroundResponse<D = unknown> {
  data?: D
  error?: string
}

type Spec<Data, Response> = { data: Data; response: Response }
type NoData = undefined

/** One entry per background message: `data` the sender supplies, `response` the data it receives. */
export interface BackgroundMessageSpec {
  START_MANUAL_EXPORT: Spec<StartManualExportData, ManualExportJob>
  STOP_MANUAL_EXPORT: Spec<NoData, true>
  PATCH_SETTINGS: Spec<Partial<ExtensionSettings>, ExtensionSettings>
  EXPORT_REQUEST: Spec<ExportRequestData, string>
  FETCH_CONVERSATION_DETAIL_IN_BACKGROUND_TAB: Spec<
    BackgroundListItem | BackgroundConversationDetailRequest,
    Conversation
  >
  CANCEL_BACKGROUND_CONVERSATION_FETCH: Spec<{ requestId?: string }, boolean>
  SCHEDULED_EXPORT_RUN: Spec<NoData, true>
  SCHEDULED_EXPORT_CLEAR_HISTORY: Spec<NoData, true>
  SCHEDULED_EXPORT_STOP: Spec<NoData, boolean>
  /** The listed conversations whose exported file is still current. */
  GET_EXPORTED_CONVERSATION_IDS: Spec<ExportedConversationIdsRequest, string[]>
  /** Download one Gemini or ChatGPT web image for a PDF/ZIP export (extension pages only). */
  RESOLVE_BACKGROUND_ASSET: Spec<{ ref: BackgroundAssetRef }, AssetFetchOutcome>
}

export type BackgroundRequestType = keyof BackgroundMessageSpec

/** Discriminated union of every request the worker understands. */
export type BackgroundRequest = {
  [T in BackgroundRequestType]: BackgroundMessageSpec[T]['data'] extends undefined
    ? { type: T; data?: undefined }
    : { type: T; data: BackgroundMessageSpec[T]['data'] }
}[BackgroundRequestType]

/** The request variant for one message type. */
export type BackgroundRequestOf<T extends BackgroundRequestType> = Extract<
  BackgroundRequest,
  { type: T }
>

/** The `data` a successful response to `T` carries. */
export type BackgroundResponseData<T extends BackgroundRequestType> =
  BackgroundMessageSpec[T]['response']

// Declaring the table as a total Record makes a new message type a compile
// error until it is registered here, which keeps the validator exhaustive.
const REQUEST_TYPE_TABLE: Record<BackgroundRequestType, true> = {
  START_MANUAL_EXPORT: true,
  STOP_MANUAL_EXPORT: true,
  PATCH_SETTINGS: true,
  EXPORT_REQUEST: true,
  FETCH_CONVERSATION_DETAIL_IN_BACKGROUND_TAB: true,
  CANCEL_BACKGROUND_CONVERSATION_FETCH: true,
  SCHEDULED_EXPORT_RUN: true,
  SCHEDULED_EXPORT_CLEAR_HISTORY: true,
  SCHEDULED_EXPORT_STOP: true,
  GET_EXPORTED_CONVERSATION_IDS: true,
  RESOLVE_BACKGROUND_ASSET: true
}

export const BACKGROUND_REQUEST_TYPES = Object.freeze(
  Object.keys(REQUEST_TYPE_TABLE) as BackgroundRequestType[]
)

export function isBackgroundRequestType(value: unknown): value is BackgroundRequestType {
  // hasOwnProperty: 'toString', '__proto__' and friends must not count as message types.
  return (
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(REQUEST_TYPE_TABLE, value)
  )
}

/**
 * Envelope validation: an object whose `type` names a known message. Payload
 * shape is checked by each handler (see the module comment for why).
 */
export function isBackgroundRequest(message: unknown): message is BackgroundRequest {
  return (
    Boolean(message) &&
    typeof message === 'object' &&
    isBackgroundRequestType((message as { type?: unknown }).type)
  )
}

/** Send a typed request to the background worker; the response type follows the request type. */
export function sendBackgroundMessage<T extends BackgroundRequest>(
  request: T
): Promise<BackgroundResponse<BackgroundResponseData<T['type']>> | undefined> {
  return chrome.runtime.sendMessage(request)
}
