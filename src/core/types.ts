/**
 * Shared TypeScript interfaces for AI Chat Exporter
 */

import type { Locale, MessageKey } from './i18n'

/**
 * Represents a single message in a conversation
 */
export type MessageReferenceType = 'file' | 'web' | 'memory' | 'unknown'

/** Provider-neutral citation/source metadata attached to one visible turn. */
export interface MessageReference {
  type: MessageReferenceType
  /** Human-readable source title. May itself be private, so export policy applies. */
  title: string
  /** Sanitized HTTP(S) URL only; omitted when unsafe or unavailable. */
  url?: string
  /** True for account-scoped connectors such as Gmail, Drive, Docs or SharePoint. */
  private?: boolean
  /** Optional public attribution such as a publisher or hostname. */
  source?: string
}

export interface ChatMessage {
  modelName?: string
  channel?: string
  /** Provider-confirmed identity shared only by successive drafts of one response.
   * Never infer this from text, timestamps, or adjacency. */
  progressGroupId?: string
  citationSpans?: { start: number; end: number; referenceIndexes: number[] }[]
  referenceDiagnostics?: { code: 'unresolved_provider_reference'; marker: string }[]
  /** Unique identifier for the message */
  id: string
  /** Role of the message sender */
  role: 'user' | 'assistant' | 'system'
  /** Text content of the message */
  content: string
  /** Optional author name */
  authorName?: string
  /** Optional timestamp (Unix milliseconds) */
  timestamp?: number
  /** Optional attachments (images, files, links) */
  attachments?: Attachment[]
  /** Optional code blocks extracted from the message */
  codeBlocks?: CodeBlock[]
  /** Structured citations and source references for this visible turn. */
  references?: MessageReference[]
  /**
   * What the provider showed the assistant doing before this answer: thinking,
   * searches, opened pages, tools. Always collected when exposed, exported only
   * when the user turns it on (`includeThinking`, `includeSearchDetails`).
   */
  activity?: ActivityStep[]
  /**
   * Source of an interactive reply, in document order with `content` as its
   * static rendering. Only the HTML export can run it; share copies drop it.
   */
  interactive?: InteractiveReply
}

/** One step the provider itself displays. Never inferred, never hidden reasoning. */
export interface ActivityStep {
  kind: 'thinking' | 'search' | 'open' | 'tool'
  /** The provider's own heading: a thought summary, or a tool's name. */
  title?: string
  /** Thinking as Markdown, or the input given to a code tool. */
  text?: string
  /** Output of a code tool. */
  output?: string
  /** Search queries. */
  queries?: string[]
  /** Pages found by a search, or the page that was opened. */
  results?: MessageReference[]
  /** Time the provider reports for a thinking step. */
  durationMs?: number
}

/** A ChatGPT Intelligent UI reply that `core/dil-render.ts` could render. */
export interface InteractiveReply {
  kind: 'chatgpt-dil'
  source: string
  /** Saved values of the reply's controls, by name. */
  state?: Record<string, string | number | boolean>
  /** Resolved images: by search query, and by position in the document. */
  images: {
    byQuery: Record<string, { title: string; url: string }>
    ordered: Array<{ title: string; url: string } | null>
  }
  /** Sources of each `<Cite>` id: indexes into the message's `references`. */
  citations?: Record<string, number>
}

/**
 * Represents an attachment
 */
export interface Attachment {
  /** Type of attachment */
  type: 'image' | 'file' | 'link'
  /** URL of the attachment */
  url: string
  /** Optional display name */
  name?: string
  /** True when the attachment originated in a user turn. Exporters use this
   *  provenance to hide uploaded non-image files without removing images. */
  uploaded?: boolean
  /**
   * Opaque provider reference to bytes the exporter may download at export
   * time (PDF/ZIP only), kept alongside `url: ''`. In-memory only: exporters
   * never render it, and share copies drop it.
   */
  assetRef?: AttachmentAssetRef
  /**
   * Outcome of the export-time download, set only on the copy rendered into a
   * PDF or ZIP: `embedded` (url now holds the bytes) or `failed`.
   */
  assetStatus?: 'embedded' | 'failed'
  /** Why the download failed: a fixed code for the archive manifest, never a URL. */
  assetFailure?: string
  /**
   * The URL of the Markdown image in the message content that marks where
   * this image appears (Grok and ChatGPT web images: their remote URL, any
   * `#ace-max-width` hint ignored; Gemini: an internal `provider-image:`
   * marker). Exporters swap it for the image's current
   * `url`, or drop it when the image has none. Share copies drop it.
   */
  inlineKey?: string
}

/** ChatGPT file reference (the id after `sediment://` or `file-service://`). */
export interface ChatGptAssetRef {
  provider: 'chatgpt'
  fileId: string
  conversationId?: string
}

/**
 * Grok image on https://assets.grok.com. The URL is already public in the
 * transcript; the bytes are fetched through the grok.com page at export time.
 */
export interface GrokAssetRef {
  provider: 'grok'
  url: string
}

/**
 * Gemini generated image on lh3.googleusercontent.com / lh3.google.com. The
 * URL needs the user's Google cookies and is never written into an export;
 * the extension background downloads it at export time.
 */
export interface GeminiAssetRef {
  provider: 'gemini'
  url: string
}

/**
 * Web-search image of a ChatGPT Intelligent UI reply on https://images.openai.com.
 * The URL is public and already in the transcript, but the host sends no CORS
 * headers, so the extension background downloads it (without cookies) at
 * export time.
 */
export interface ChatGptWebImageRef {
  provider: 'chatgpt'
  kind: 'web-image'
  url: string
}

/** References the extension background downloads (it holds the optional host permissions). */
export type BackgroundAssetRef = GeminiAssetRef | ChatGptWebImageRef

/** Provider asset references; other providers add their own variant here. */
export type AttachmentAssetRef =
  ChatGptAssetRef | ChatGptWebImageRef | GrokAssetRef | GeminiAssetRef

/**
 * Represents a code block in a message
 */
export interface CodeBlock {
  /** Programming language (if detected) */
  language?: string
  /** The actual code content */
  code: string
}

/**
 * Represents an artifact extracted from a conversation
 */
export interface ConversationArtifact {
  /** Type of artifact */
  type: 'code' | 'document' | 'image' | 'html'
  /** Optional title/name for the artifact */
  title?: string
  /** The content of the artifact */
  content: string
  /** Programming language (for code artifacts) */
  language?: string
  /** MIME type (for document artifacts) */
  mimeType?: string
  /** Optional URL the artifact/research doc is hosted at (when it is a
   *  viewable document rather than inline content). Used by the markdown
   *  "## Artifacts" section so the toggle has real data to list. */
  url?: string
  /** True when this artifact is a user-uploaded file rather than model output. */
  uploaded?: boolean
  /** The message this artifact belongs to, when the provider tells. */
  messageId?: string
  /**
   * An interactive figure shown inside the message, where the text holds a quote
   * starting with `**title** (interactive)`. The HTML export runs it in place and
   * an archive stores it as a file; text formats keep only the quote.
   */
  inline?: boolean
  /** Sources a research report cites, and where, as on a message. */
  references?: MessageReference[]
  citationSpans?: ChatMessage['citationSpans']
}

/** Supported chat platforms. */
export type ConversationPlatform =
  'chatgpt' | 'gemini' | 'claude' | 'deepseek' | 'grok' | 'google-ai-mode'

/** Where the exported conversation body came from. */
export type ConversationSource = 'api' | 'dom' | 'mixed'

/**
 * Whether the provider source itself proved that the returned transcript is
 * complete. This is deliberately separate from message-shape heuristics: a
 * verified one-sided conversation can be legitimate, while a virtualized DOM
 * snapshot can look balanced and still be truncated.
 *
 * Compatibility field: when `verification` is present, `syncSourceCompleteness`
 * derives this from `verification.transcript.verified`.
 */
export type ConversationSourceCompleteness = 'verified' | 'unverified'

/** How the exporter proved (or failed to prove) that a transcript is complete. */
export type TranscriptVerificationMethod =
  | 'active-branch-root-chain'
  | 'provider-detail-terminal'
  | 'provider-api-complete'
  | 'provider-api-incomplete'
  | 'dom-unverified'

/**
 * Structured, non-private explanation of why a conversation is verified or not.
 * Reasons are machine codes such as `missing_parent` or `cycle`. Never put
 * conversation text, cookies, or tokens here.
 */
export interface VerificationEvidence {
  provider: ConversationPlatform
  source: ConversationSource
  transcript: {
    verified: boolean
    method: TranscriptVerificationMethod
    reasons: string[]
  }
  history?: {
    complete: boolean
    pagesFetched?: number
    terminalCursorObserved?: boolean
  }
  capturedAt: number
}

/**
 * Represents a complete conversation
 */
export interface ExecutionEvent {
  id: string
  parentId?: string
  kind: 'tool_call' | 'tool_result'
  toolName: string
  callId?: string
  timestamp?: number
  status: 'unknown' | 'success' | 'error'
  content: string
}

export interface MessageSelection {
  kind: 'message-selection'
  mode: 'selected' | 'last-answer'
  originalMessageCount: number
  /** Stable source-array positions; provider IDs need not be unique. */
  selectedMessageIndexes: number[]
  selectedMessageIds: string[]
}

export interface Conversation {
  /** A deliberately partial reading copy, never a complete archive. */
  selection?: MessageSelection
  /** Preview hand-off only; never part of archival metadata. */
  previewSettings?: Partial<ExtensionSettings>
  schemaVersion?: 2
  activeBranchId?: string
  events?: ExecutionEvent[]
  traceCoverage?: 'provider-exposed' | 'unavailable'

  /** Unique identifier for the conversation */
  id: string
  /** Title of the conversation */
  title: string
  /** URL of the conversation page */
  url: string
  /** Array of messages in order */
  messages: ChatMessage[]
  /** Optional creation timestamp */
  createdAt?: number
  /** Optional model identifier supplied by the provider API */
  modelName?: string
  /** Platform where the conversation originates */
  platform: ConversationPlatform
  /** Optional artifacts extracted from the conversation */
  artifacts?: ConversationArtifact[]
  /** Parser/source that supplied the transcript body. */
  source?: ConversationSource
  /** Explicit provider-level completeness verification when available. */
  sourceCompleteness?: ConversationSourceCompleteness
  /** Structured verification evidence. Authoritative over sourceCompleteness. */
  verification?: VerificationEvidence
  /**
   * Serialized raw provider response payload (JSON text).
   * 仅供本地归档使用，不得写入浏览器扩展存储、不得随消息发送到后台/第三方。
   */
  rawProviderPayload?: string
}

/**
 * Supported export formats
 */
export type ExportFormat = 'pdf' | 'markdown' | 'html'

/** Visual treatment for PDF and rendered preview output. */
export type PdfStyle = 'minimal' | 'classic'

/** Privacy policy for source/citation references in exported files. */
export type ReferenceExportMode = 'off' | 'titles' | 'safe-links' | 'all-links'

/**
 * Options for exporting a conversation
 */
export interface ExportOptions {
  /** Fixed export instant shared across an archive manifest and renderers. */
  exportedAt?: number
  archiveBundle?: boolean
  includeToolTrace?: boolean
  safeShare?: boolean
  /** Whether to include raw provider payload (gzipped) in forensic archive. */
  includeRawPayload?: boolean
  /** Add the assistant's thinking, as far as the provider shows it. */
  includeThinking?: boolean
  /** Add search queries, their results, opened pages and tool runs. */
  includeSearchDetails?: boolean
  /** Export format */
  format: ExportFormat
  /** Whether to add the compact details line (platform, model, date, link)
   *  under the title and per-message times. The title is always rendered. */
  includeMetadata: boolean
  /** Add the visible message count to the details line. */
  includeMessageCount?: boolean
  /** Add the archival field list (source, verification, timestamp coverage). */
  includeTechnicalDetails?: boolean
  /** Whether to preserve code blocks */
  includeCodeBlocks: boolean
  /** Whether to include images */
  includeImages: boolean
  /** When true, AI-generated artifacts / research docs are emitted as a
   *  separate "## Artifacts" section (the markdown equivalent of saving them
   *  as separate files). When false, they stay inline only. */
  exportArtifacts?: boolean
  /** When true, references to files the USER uploaded into the chat are kept.
   *  When false, uploaded-file references are stripped from the export. */
  includeUploadedFiles?: boolean
  /** Citation/reference privacy policy. Defaults to titles only. */
  referenceExportMode?: ReferenceExportMode
  /** Filename pattern template (e.g., '{date}-{title}') */
  filenamePattern?: string
  /** Use bounded lower-cost rendering when exporting many PDFs. */
  pdfRenderMode?: 'quality' | 'bulk'
  /** Add a selectable Unicode text layer to PDF pages for sharp search/copy. */
  pdfTextLayer?: boolean
  /** PDF visual treatment. Defaults to the centered, neutral minimal layout. */
  pdfStyle?: PdfStyle
  /** Optional assistant heading override; blank means provider/model label. */
  assistantDisplayName?: string
  /** Show per-message timestamps when the provider supplied them. */
  showMessageTimestamps?: boolean
  /** Locale for generated export labels and date formatting. */
  locale?: Locale
  /** When true (default), collapse only provider-confirmed drafts with the same progressGroupId. */
  mergeProgressUpdates?: boolean
}

/**
 * Represents an item in the conversation list for bulk export
 */
export interface ConversationListItem<P extends ConversationPlatform = ConversationPlatform> {
  id: string
  title: string
  url: string
  platform: P
  /** Optional: number of messages */
  messageCount?: number
  /** Optional: creation timestamp */
  createdAt?: number
  /**
   * Provider list timestamp for the most recent activity. Kept separate from
   * createdAt so a provider's list ordering metadata is never presented as an
   * exact conversation-start date.
   */
  updatedAt?: number
}

/**
 * Tracks progress of a bulk export operation
 */
export interface BulkExportProgress {
  total: number
  completed: number
  failed: number
  current: string // title of current conversation being exported
  status: 'idle' | 'fetching' | 'exporting' | 'waiting' | 'done' | 'cancelled' | 'error'
  /** While `waiting`: epoch ms when the run resumes by itself (countdown target). */
  resumeAt?: number
  /** While `waiting`: the provider that is limiting requests. */
  waitingPlatform?: ConversationPlatform
}

/**
 * A single filename variable option
 */
export interface FilenameOption {
  key: string // e.g. "date", "title", "platform", "index"
  label: MessageKey // catalogue key, e.g. "Conversation Date (start)"
  example: string // e.g. "2026-06-11"
}

/**
 * Available filename template variables
 */
export const FILENAME_OPTIONS: FilenameOption[] = [
  { key: 'id', label: 'Conversation ID', example: 'a1b2c3d4' },
  {
    key: 'full_id',
    label: 'Conversation ID (full)',
    example: 'a1b2c3d4-1234-4567-89ab-123456789abc'
  },
  { key: 'date', label: 'Conversation Date (start)', example: '2026-05-20' },
  { key: 'datetime', label: 'Conversation Date & Time (start)', example: '2026-05-20T093000' },
  { key: 'end_date', label: 'Export Date (YYYY-MM-DD)', example: '2026-06-11' },
  { key: 'last_message_date', label: 'Last visible message date (local)', example: '2026-06-11' },
  {
    key: 'last_message_datetime',
    label: 'Last visible message date & time (local, with offset)',
    example: '2026-06-11T093000+0900'
  },
  { key: 'conv_date', label: 'Conversation Date (start, alias)', example: '2026-05-20' },
  {
    key: 'conv_datetime',
    label: 'Conversation Date & Time (start, alias)',
    example: '2026-05-20T093000'
  },
  { key: 'title', label: 'Conversation Title', example: 'my-chat-about-python' },
  { key: 'platform', label: 'Platform', example: 'chatgpt' },
  { key: 'index', label: 'Number (for bulk)', example: '001' },
  { key: 'msgcount', label: 'Message Count', example: '24' }
]

/**
 * Download folder options
 */
export type DownloadFolderOption = 'default' | 'by-platform' | 'custom'

/**
 * Shape of the `settings` entry read from `chrome.storage.local`. Stored values
 * are untrusted partials and must pass through `mergeExtensionSettings`.
 */
export interface SettingsStorage {
  settings?: Partial<ExtensionSettings>
}

/**
 * Extension settings persisted through the platform storage adapter
 */
export interface ExtensionSettings {
  archiveBundle?: boolean
  includeToolTrace?: boolean
  /** When true, the archive also contains the gzip-compressed raw provider
   *  response for long-term preservation and re-parsing. */
  includeRawPayload?: boolean
  safeShare?: boolean
  /** Add the assistant's thinking, as far as the provider shows it. */
  includeThinking?: boolean
  /** Add search queries, their results, opened pages and tool runs. */
  includeSearchDetails?: boolean
  /** Default export format */
  defaultFormat: ExportFormat
  /** Whether to add the details line under the title by default */
  includeMetadata: boolean
  /** Add the visible message count to the details line. */
  includeMessageCount: boolean
  /** Add the archival technical details below the details line. */
  includeTechnicalDetails: boolean
  /** Whether to include code blocks by default */
  includeCodeBlocks: boolean
  /** Whether to include images by default */
  includeImages: boolean
  /** UI theme */
  theme: 'light' | 'dark'
  /** Filename pattern template */
  filenamePattern: string
  /** Download folder strategy */
  downloadFolder: DownloadFolderOption
  /** Custom folder name (used when downloadFolder is 'custom') */
  customFolderName: string
  /** Open the browser's Save As chooser for interactive exports. */
  askForSaveLocation: boolean
  /** In bulk mode, omit conversations already recorded as exported. */
  skipAlreadyExported: boolean
  /** Whether to export artifacts as separate files */
  exportArtifacts: boolean
  /** Whether to include uploaded file references */
  includeUploadedFiles: boolean
  /** Citation/reference privacy policy for all export formats. */
  referenceExportMode: ReferenceExportMode
  /** Default visual treatment for PDF exports and the rendered preview */
  pdfStyle: PdfStyle
  /** Whether PDF exports include a Unicode searchable/copyable text layer */
  pdfTextLayer: boolean
  /** Optional assistant heading override; blank means provider/model label. */
  assistantDisplayName: string
  /** Whether per-message timestamps are shown when available. */
  showMessageTimestamps: boolean
  /** UI language */
  locale: Locale
  /** Scheduled export configuration */
  scheduledExport?: ScheduledExportSettings
}

/** Updates one extension setting; the value type follows the key. */
export type OptionChangeHandler = <K extends keyof ExtensionSettings>(
  key: K,
  value: ExtensionSettings[K]
) => void

/**
 * Default settings values
 */
export const DEFAULT_SETTINGS: ExtensionSettings = {
  archiveBundle: false,
  includeToolTrace: false,
  includeRawPayload: false,
  safeShare: false,
  includeThinking: false,
  includeSearchDetails: false,
  defaultFormat: 'markdown',
  includeMetadata: true,
  includeMessageCount: false,
  includeTechnicalDetails: false,
  includeCodeBlocks: true,
  includeImages: true,
  theme: 'light',
  locale: 'en',
  filenamePattern: '{date}-{title}-{id}',
  downloadFolder: 'default',
  customFolderName: 'AI Chat Exports',
  askForSaveLocation: false,
  skipAlreadyExported: true,
  exportArtifacts: true,
  includeUploadedFiles: true,
  // Sources stay clickable; private, account-scoped and unknown links (Gmail,
  // Drive, connectors) are still reduced to their titles.
  referenceExportMode: 'safe-links',
  pdfStyle: 'minimal',
  pdfTextLayer: true,
  assistantDisplayName: '',
  showMessageTimestamps: true
}

/**
 * Merge persisted settings with defaults so older records receive newly added
 * export preferences.
 */
export function mergeExtensionSettings(settings?: Partial<ExtensionSettings>): ExtensionSettings {
  return { ...DEFAULT_SETTINGS, ...(settings || {}) }
}

/**
 * Platforms the background worker can read in a tab of its own: scheduled
 * exports, background queues and export history. Google AI Mode is not one, its
 * page is only reachable in the tab where the user opened the popup.
 */
export type ExportablePlatform = Exclude<ConversationPlatform, 'google-ai-mode'>

/** A listed conversation the background worker may be asked to read. */
export type BackgroundListItem = ConversationListItem<ExportablePlatform>

/** Scheduled export configuration for a single platform */
export interface PlatformScheduleConfig {
  enabled: boolean
  /** Skip conversations exported before and not active since. */
  skipAlreadyExported: boolean
  /** Replace same-name scheduled downloads instead of adding numbered copies. */
  overwriteExistingFiles: boolean
  /** Max conversations to export per run. */
  maxPerRun: number
}

/** Scheduled export settings. Scheduled files are always Markdown. */
export interface ScheduledExportSettings {
  enabled: boolean
  /** Minutes between runs for each enabled platform. */
  intervalMinutes: number
  /** Minimum gap between provider detail reads. */
  requestDelayMs: number
  platforms: Record<ExportablePlatform, PlatformScheduleConfig>
}

/** Record of a single exported conversation (for dedup tracking) */
export interface ExportedConversationRecord {
  /** Conversation ID */
  id: string
  /** Platform it was exported from */
  platform: ExportablePlatform
  /** Title at time of export */
  title: string
  /** Unix timestamp of when it was exported */
  exportedAt: number
  /** The provider's last-activity time, listed before the exported copy was read */
  sourceUpdatedAt?: number
  /** Filename used for the export */
  filename: string
}

/** Safe provider-level state from the most recent scheduled check. */
export type ScheduledExportPlatformState = 'ready' | 'auth_required' | 'rate_limited' | 'error'

export interface ScheduledExportPlatformStatus {
  state: ScheduledExportPlatformState
  checkedAt: number
  /** Rate limited: automatic runs skip this platform until then. */
  retryAt?: number
}

/**
 * Status of the last scheduled export run. Never stores conversation titles,
 * IDs, text or raw provider errors.
 */
export interface ScheduledExportStatus {
  isRunning: boolean
  currentPlatform?: ExportablePlatform
  lastRunAt?: number
  lastRunFinishedAt?: number
  lastRunExported: number
  lastRunFailed: number
  lastRunError?: string
  /** A user stopped the run before its queue was exhausted. */
  lastRunCancelled?: boolean
  platformStatuses?: Partial<Record<ExportablePlatform, ScheduledExportPlatformStatus>>
}

/**
 * Message payload interface
 */
export interface MessagePayload<T = unknown> {
  type: string
  data?: T
  error?: string
}
