/**
 * Conversation header shared by the Markdown, PDF/HTML and preview renderers:
 * title, one compact details line, and the optional technical details block.
 * The ZIP manifest stays the complete machine-readable record; this module only
 * decides what a person reading the document sees.
 */
import type { ChatMessage, Conversation } from './types'
import { isLocaleLoaded, localeTag, t, type Locale } from './i18n'
import { isTranscriptVerified } from './conversation-integrity'
import { transcriptMetadata, visibleMessageTimes } from './transcript-metadata'

/** Stable human-facing platform labels used by both the PDF and preview. */
export function platformDisplayName(platform: Conversation['platform']): string {
  switch (platform) {
    case 'chatgpt':
      return 'ChatGPT'
    case 'gemini':
      return 'Google Gemini'
    case 'claude':
      return 'Claude'
    case 'deepseek':
      return 'DeepSeek'
    case 'grok':
      return 'Grok'
    case 'google-ai-mode':
      return 'Google AI Mode'
    default:
      return platform
  }
}

/**
 * Turn the common provider model slugs into a compact document label. Keep
 * custom labels verbatim: they are a deliberate user setting, not a slug to
 * reinterpret.
 */
export function formatModelDisplayName(value: string): string {
  const model = value.trim()
  if (!model) return ''

  // `gpt-5-6-thinking` is what the ChatGPT API commonly returns. It is useful
  // as data, but its kebab-case form looks like a build identifier in a PDF.
  const gptTokens = model.split(/[-_]+/)
  if (gptTokens[0]?.toLowerCase() === 'gpt' && gptTokens.length > 1) {
    const tokens = gptTokens.slice(1)
    const version: string[] = []
    while (tokens.length > 0 && /^(?:\d+(?:\.\d+)?|\d+[a-z]+)$/i.test(tokens[0])) {
      version.push(tokens.shift()!)
      if (version.length === 3) break
    }
    if (version.length > 0) {
      // `-wm` marks a web build of the same model, not another model.
      if (tokens.at(-1)?.toLowerCase() === 'wm') tokens.pop()
      const suffix = tokens
        .map(token => (token ? `${token.slice(0, 1).toUpperCase()}${token.slice(1)}` : ''))
        .filter(Boolean)
        .join(' ')
      return `GPT-${version.join('.')}${suffix ? ` ${suffix}` : ''}`
    }
  }

  // `claude-opus-4-5-20251101` → `Claude Opus 4.5`; a date is a build, not a name.
  const claude = /^claude((?:-(?:[a-z]+|\d{1,2}))+?)(?:-(?:\d{8}|latest))?$/i.exec(model)
  if (claude)
    return `Claude${claude[1]
      .replace(/(\d)-(?=\d)/g, '$1.')
      .replace(/-([a-z]?)/gi, (_, letter: string) => ` ${letter.toUpperCase()}`)}`

  return model
}

/** Compact message time for a quiet conversation header. */
export function formatMessageTimestamp(value: number | Date, locale: Locale = 'en'): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  if (locale !== 'en') {
    return date.toLocaleString(localeTag(locale), {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    })
  }
  const pad = (part: number) => String(part).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} · ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Dates follow the language the labels are actually rendered in. */
const dateLocaleTag = (locale: Locale) => localeTag(isLocaleLoaded(locale) ? locale : 'en')

/** Local calendar date, e.g. "December 1, 2026" or "2026年12月1日". */
export function formatConversationDate(value: number | Date, locale: Locale = 'en'): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(dateLocaleTag(locale), {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  })
}

/** Local date and minute-precision time used by the "Exported from" footer. */
export function formatExportDate(value: number | Date, locale: Locale = 'en'): string {
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleString(dateLocaleTag(locale), {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })
}

const hasText = (value: string | undefined): value is string => Boolean(value?.trim())

/**
 * The conversation-level model: the provider's value, else the first message
 * that names one. Per-message model lines are shown only when they differ.
 */
export function conversationModelName(conversation: Conversation): string | undefined {
  if (hasText(conversation.modelName)) return conversation.modelName.trim()
  return conversation.messages.find(message => hasText(message.modelName))?.modelName?.trim()
}

/**
 * True when a message goes on with the reply above it: ChatGPT sends short
 * progress notes (channel `commentary`) as messages of their own before the
 * answer, and the page shows them as one reply.
 */
export function continuesReply(previous: ChatMessage | undefined, message: ChatMessage): boolean {
  return (
    previous?.role === 'assistant' &&
    message.role === 'assistant' &&
    previous.channel === 'commentary' &&
    previous.authorName === message.authorName &&
    (!message.modelName || !previous.modelName || previous.modelName === message.modelName)
  )
}

/** A message's model, only when it differs from the conversation-level model. */
export function messageModelChange(
  message: ChatMessage,
  conversation: Conversation
): string | undefined {
  if (!hasText(message.modelName)) return undefined
  const model = message.modelName.trim()
  return model === conversationModelName(conversation) ? undefined : model
}

/** Only absolute web links are offered as "Open original chat". */
export function originalChatUrl(conversation: Conversation): string | undefined {
  const url = String(conversation.url || '').trim()
  return /^https?:\/\//i.test(url) ? url : undefined
}

export interface ConversationDetails {
  platform: string
  model?: string
  date?: string
  messageCount?: string
  url?: string
}

/**
 * Parts of the compact details line under the title. Unknown parts are left
 * out, so renderers can join what remains without dangling separators.
 */
export function conversationDetails(
  conversation: Conversation,
  options: { locale?: Locale; includeMessageCount?: boolean } = {}
): ConversationDetails {
  const locale = options.locale ?? 'en'
  const model = conversationModelName(conversation)
  const startedAt =
    typeof conversation.createdAt === 'number' && Number.isFinite(conversation.createdAt)
      ? conversation.createdAt
      : visibleMessageTimes(conversation).first
  const date = startedAt === undefined ? '' : formatConversationDate(new Date(startedAt), locale)
  return {
    platform: platformDisplayName(conversation.platform),
    ...(model ? { model: formatModelDisplayName(model) } : {}),
    ...(date ? { date } : {}),
    ...(options.includeMessageCount
      ? { messageCount: t('{0} messages', locale, conversation.messages.length) }
      : {}),
    ...(originalChatUrl(conversation) ? { url: originalChatUrl(conversation) } : {})
  }
}

/**
 * The archival field list (opt-in "technical details"). Labels of the
 * `transcriptMetadata` fields stay the manifest's keys so the two can be
 * compared directly.
 */
export function technicalDetails(
  conversation: Conversation,
  options: { locale?: Locale; exportedAt?: number; collapsedDraftsCount?: number } = {}
): Array<[label: string, value: string]> {
  const locale = options.locale ?? 'en'
  const rows: Array<[string, string]> = []
  if (options.collapsedDraftsCount && options.collapsedDraftsCount > 0)
    rows.push([t('Progress drafts merged', locale), String(options.collapsedDraftsCount)])
  if (conversation.source)
    rows.push([
      t('Transcript source', locale),
      t(
        conversation.source === 'api'
          ? 'Provider API'
          : conversation.source === 'dom'
            ? 'Rendered page'
            : 'Provider API + rendered media',
        locale
      )
    ])
  if (conversation.sourceCompleteness || conversation.verification)
    rows.push([
      t('Source verification', locale),
      t(
        isTranscriptVerified(conversation) === true
          ? 'Verified by provider structure'
          : 'Not verified',
        locale
      )
    ])
  const metadata = transcriptMetadata(conversation, options.exportedAt)
  for (const [key, value] of Object.entries(metadata)) {
    if (value && (!Array.isArray(value) || value.length))
      rows.push([key, Array.isArray(value) ? value.join(', ') : String(value)])
  }
  rows.push([
    'validation_scope',
    'visible transcript structure; not authenticity or complete execution history'
  ])
  return rows
}
