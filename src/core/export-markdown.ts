import {
  collectArtifactReferences,
  collectInlineArtifacts,
  shouldIncludeAttachment
} from './export-assets'
import { activityMarkdown } from './activity'
import { toolSummary } from './execution-trace'
import { isoTimestamp } from './transcript-metadata'
import {
  continuesReply,
  conversationDetails,
  formatExportDate,
  formatMessageTimestamp,
  formatModelDisplayName,
  messageModelChange,
  technicalDetails
} from './export-header'
import { hasNumberedSources, renderCitationContent, type CitedText } from './message-references'
import { demoteHeadings, isDocumentArtifact, withoutRepeatedTitle } from './artifact-document'
/**
 * Markdown export functionality for conversations
 */

import type { Conversation, ExportOptions, ChatMessage, CodeBlock, Attachment } from './types'
import { stripProviderArtifacts } from './dom-utils'
import {
  isPrivateReferenceUrl,
  renderableExportUrl,
  renderableMessageReferences
} from './message-references'
import { sanitizeFilename } from './filename'
import {
  embedInlineImageAttachments,
  isInlineImageAttachment,
  removeInlineMarkdownCodeBlocks,
  removeInlineMarkdownImages,
  stripImageWidthHints
} from './inline-media'
import { t } from './i18n'
import {
  diagramFenceMatcher,
  fenceBareSvgBlocks,
  linkDiagramAssets,
  type DiagramAssetWriter
} from './svg-diagram'
import { partialExportNotice } from './export-scope'
import { prepareShareCopy } from './share-copy'
import { unresolvedImageNoteKey, withoutDownloadedBytes } from './export-image-assets'
import { redactShareText } from './share-redaction'

/** Platform display name lookup */
const platformLabels: Record<string, string> = {
  chatgpt: 'ChatGPT',
  gemini: 'Google Gemini',
  claude: 'Claude',
  deepseek: 'DeepSeek',
  grok: 'Grok',
  'google-ai-mode': 'Google AI Mode'
}

/**
 * Convert a conversation to Markdown format
 * @param conversation - The conversation to convert
 * @param options - Export options
 * @param writeDiagramAsset - Archive mode: stores a sanitized diagram file and
 *   returns its relative path; a link to it is placed before the SVG fence.
 * @returns Markdown string
 */
export function conversationToMarkdown(
  conversation: Conversation,
  options: ExportOptions,
  writeDiagramAsset?: DiagramAssetWriter
): string {
  if (options.safeShare) {
    if (!options.archiveBundle)
      conversation = prepareShareCopy(conversation, options.referenceExportMode)
    if (options.assistantDisplayName)
      options = {
        ...options,
        assistantDisplayName: redactShareText(options.assistantDisplayName).text
      }
  }
  const lines: string[] = []
  const locale = options.locale ?? 'en'
  const exportedAt = options.exportedAt ?? Date.now()
  const shouldMergeProgress = !conversation.selection && options.mergeProgressUpdates !== false
  const { messages, collapsedCount } = shouldMergeProgress
    ? collapseProgressUpdates(conversation.messages)
    : { messages: conversation.messages, collapsedCount: 0 }

  // The title is always rendered; the details line follows includeMetadata.
  lines.push(...generateHeader(conversation, options, exportedAt, collapsedCount))

  if (options.safeShare)
    lines.push(
      `> ${t('Heuristic credential redaction only. Review names, private content and unrecognized secrets before sharing.', locale)}`,
      ''
    )
  const partialNotice = partialExportNotice(conversation, locale)
  if (partialNotice) lines.push(`> ${partialNotice}`, '')

  // Process each message
  messages.forEach((message, index) => {
    lines.push(
      ...formatMessage(
        message,
        conversation,
        options,
        writeDiagramAsset,
        continuesReply(messages[index - 1], message)
      )
    )
    lines.push('')
  })

  // Separate "Artifacts" section when requested. Real artifacts are stored on
  // `conversation.artifacts` (populated by parsers — e.g. Claude's tool_use
  // blocks). We ALSO surface any artifact/research-document URLs that parsers
  // attached to individual messages, so the toggle is never silently dead.
  if (options.exportArtifacts) {
    const artifactRefs = collectArtifactReferences(conversation, options)
    const inlineArtifacts = collectInlineArtifacts(conversation, options)
    if (artifactRefs.length > 0 || inlineArtifacts.length > 0) {
      lines.push(`## ${t('Artifacts', locale)}`)
      lines.push('')
      lines.push(
        `_${t('AI-generated artifacts and research documents referenced in this conversation:', locale)}_`
      )
      lines.push('')
      artifactRefs.forEach(ref => {
        const name = escapeMarkdownLinkText(ref.title)
        const url = ref.url ? sanitizeUrl(ref.url) : ''
        lines.push(url ? `- [${name}](${url})` : `- ${name}`)
      })
      for (const artifact of inlineArtifacts) {
        lines.push('')
        lines.push(
          `### ${escapeMarkdownLinkText(artifact.title || t('Artifact', locale)).replace(/[\r\n]+/g, ' ')}`
        )
        const openLink = renderableExportUrl(
          artifact.url || artifact.title || t('Artifact', locale),
          artifact.url,
          options.referenceExportMode,
          { private: artifact.url ? isPrivateReferenceUrl(artifact.url) : true }
        )
        if (openLink?.url && sanitizeUrl(openLink.url)) {
          lines.push('', `[${t('Open', locale)}](${sanitizeUrl(openLink.url)})`)
        }
        if (isDocumentArtifact(artifact)) {
          const body = renderCitationContent(artifact, options.referenceExportMode)
          lines.push('', demoteHeadings(withoutRepeatedTitle(body.trim(), artifact.title), 4))
          lines.push(...sourceLines(artifact, options))
        } else if (artifact.content) {
          const fence = markdownFence(artifact.content)
          const language = artifact.language || (artifact.type === 'html' ? 'html' : '')
          lines.push('')
          lines.push(`${fence}${language}`)
          lines.push(artifact.content)
          lines.push(fence)
        }
      }
      lines.push('')
    }
  }

  if (options.includeToolTrace) {
    lines.push(
      '## Tool activity',
      '',
      ...toolSummary(conversation.events).map(line => `- ${line}`),
      '',
      `Coverage: ${conversation.traceCoverage || 'unavailable'}. Only provider-exposed events are represented.`,
      ''
    )
  }
  // Add footer
  lines.push('---')
  lines.push(
    `*${t(
      'Exported from {0} on {1}',
      locale,
      platformLabels[conversation.platform] || conversation.platform,
      formatExportDate(exportedAt, locale)
    )}*`
  )
  lines.push('')

  return lines.join('\n')
}

/**
 * Title, then (with includeMetadata) one compact details line and the opt-in
 * technical details. Scope and redaction notices are added by the caller.
 */
function generateHeader(
  conversation: Conversation,
  options: ExportOptions,
  exportedAt: number,
  collapsedDraftsCount: number
): string[] {
  const locale = options.locale ?? 'en'
  const lines = [
    `# ${stripProviderArtifacts(conversation.title || t('Untitled Conversation', locale))}`,
    ''
  ]
  if (!options.includeMetadata) return lines

  const details = conversationDetails(conversation, {
    locale,
    includeMessageCount: options.includeMessageCount
  })
  const url = details.url ? sanitizeUrl(details.url) : ''
  const parts = [
    details.platform,
    details.model,
    details.date,
    details.messageCount,
    url && `[${t('Open original chat', locale)}](${url})`
  ].filter(Boolean)
  lines.push(parts.join(' · ').replace(/[\r\n]+/g, ' '), '')

  if (options.includeTechnicalDetails) {
    lines.push(`**${t('Technical Details', locale)}**`, '')
    for (const [label, value] of technicalDetails(conversation, {
      locale,
      exportedAt,
      collapsedDraftsCount
    }))
      lines.push(`- **${label}:** ${value.replace(/[\r\n]+/g, ' ')}`)
    lines.push('')
  }
  return lines
}

/** Role, model change and time of a message. */
function messageHeading(
  message: ChatMessage,
  conversation: Conversation,
  options: ExportOptions
): string[] {
  const lines: string[] = []
  const roleLabel = formatRoleLabel(message.role, conversation, options)
  const authorInfo = message.authorName ? ` (${message.authorName})` : ''
  lines.push(`### ${roleLabel}${authorInfo}`)
  const modelChange = options.includeMetadata ? messageModelChange(message, conversation) : ''
  if (modelChange)
    lines.push(
      `*${t('Model', options.locale ?? 'en')}: ${formatModelDisplayName(modelChange).replace(/[\r\n]/g, ' ')}*`
    )
  lines.push('')

  // Add timestamp if available
  if (
    isoTimestamp(message.timestamp) &&
    options.includeMetadata &&
    options.showMessageTimestamps !== false
  ) {
    const time = formatMessageTimestamp(message.timestamp!, options.locale ?? 'en')
    if (time) {
      lines.push(`*${time}*`)
      lines.push('')
    }
  }
  return lines
}

/**
 * Format a single message
 * @param message - The message to format
 * @param options - Export options
 * @returns Array of formatted lines
 */
function formatMessage(
  message: ChatMessage,
  conversation: Conversation,
  options: ExportOptions,
  writeDiagramAsset?: DiagramAssetWriter,
  continued = false
): string[] {
  const lines: string[] = continued ? [] : messageHeading(message, conversation, options)

  const attachments = (message.attachments || [])
    .filter(attachment => shouldIncludeAttachment(attachment, options))
    // Downloaded bytes belong in archive assets only, never in a standalone .md.
    .map(attachment => (options.archiveBundle ? attachment : withoutDownloadedBytes(attachment)))
  const inlineImages = embedInlineImageAttachments(
    renderCitationContent(message, options.referenceExportMode),
    attachments
  )

  // What the assistant did before answering comes first, as on the page.
  const activity = activityMarkdown(message, options, options.locale ?? 'en')
  if (activity.length) lines.push(...activity, '')

  // Add main content. Provider image handles are converted before generic
  // artifact stripping, so the Markdown transcript keeps images in turn order.
  // Bare SVG markup is wrapped in a ```svg fence; diagram fences are images,
  // so they survive includeCodeBlocks=false while includeImages is on.
  // Width hints are for the HTML/PDF renderer only.
  const diagramContent = fenceBareSvgBlocks(stripImageWidthHints(inlineImages.content))
  const strippedContent = stripProviderArtifacts(
    options.includeCodeBlocks === false
      ? removeInlineMarkdownCodeBlocks(
          options.includeImages === false
            ? removeInlineMarkdownImages(diagramContent)
            : diagramContent,
          options.includeImages === false ? undefined : diagramFenceMatcher()
        )
      : options.includeImages === false
        ? removeInlineMarkdownImages(diagramContent)
        : diagramContent
  )
  const exportContent =
    writeDiagramAsset && options.includeImages !== false
      ? linkDiagramAssets(strippedContent, writeDiagramAsset)
      : strippedContent
  if (exportContent) {
    // The transcript is already Markdown. Re-segmenting it changes fence
    // lengths, inline backtick spans and whitespace (issue #30).
    lines.push(exportContent)
  }

  const sources = sourceLines(message, options)
  if (sources.length) lines.push(...(exportContent ? sources : sources.slice(1)))

  // Add code blocks if enabled (avoid duplicates with content)
  if (options.includeCodeBlocks && message.codeBlocks?.length) {
    const contentLower = exportContent.toLowerCase()
    const newBlocks = message.codeBlocks.filter(block => {
      const blockCode = block.code.trim().toLowerCase()
      return blockCode.length > 10 && !contentLower.includes(blockCode.slice(0, 50))
    })
    if (newBlocks.length > 0) {
      lines.push('')
      newBlocks.forEach(block => {
        lines.push(...formatCodeBlock(block))
        lines.push('')
      })
    }
  }

  // Add images if enabled
  if (attachments.length) {
    // When includeUploadedFiles is OFF, drop references to FILES the user
    // uploaded into the chat — but NEVER strip genuine images, which are
    // conversational content (fixes the previous bug where every image was
    // removed when the toggle was off). Images are only excluded if they are
    // explicitly flagged as `uploaded` AND typed as an image by the parser.
    const images =
      options.includeImages !== false
        ? attachments.filter(
            attachment =>
              attachment.type === 'image' &&
              !!attachment.url &&
              !isInlineImageAttachment(attachment, inlineImages.usedImageUrls)
          )
        : []
    if (images.length > 0) {
      lines.push('')
      images.forEach(img => {
        lines.push(
          `![${escapeMarkdownLinkText(img.name || t('Image', options.locale ?? 'en'))}](${img.url})`
        )
        lines.push('')
      })
    }

    if (options.includeImages !== false) {
      for (const image of attachments.filter(a => a.type === 'image' && !a.url)) {
        lines.push(
          `- ${escapeMarkdownLinkText(image.name || t('Image attachment', options.locale ?? 'en'))} (${t(unresolvedImageNoteKey(image, 'Image unavailable', { archive: options.archiveBundle === true }), options.locale ?? 'en')})`
        )
      }
    }
    const otherAttachments = attachments.filter(a => a.type !== 'image')
    if (otherAttachments.length > 0) {
      lines.push(`**${t('Attachments', options.locale ?? 'en')}:**`)
      otherAttachments.forEach(att => {
        const locale = options.locale ?? 'en'
        // Do not leave an unsafe scheme as plain Markdown either: some
        // renderers autolink it even without explicit [label](target) syntax.
        const name = escapeMarkdownLinkText(
          att.name ||
            (att.type === 'link' ? t('Attachment', locale) : att.url) ||
            t('Attachment', locale)
        )
        const rendered = renderableExportUrl(
          att.name || att.url || t('Attachment', locale),
          att.url,
          options.referenceExportMode,
          { private: att.url ? isPrivateReferenceUrl(att.url) : true }
        )
        const safeUrl = rendered?.url ? sanitizeUrl(rendered.url) : ''
        lines.push(safeUrl ? `- [${name}](${safeUrl})` : `- ${name}`)
      })
    }
  }

  return lines
}

/** An empty line, then the Sources list; numbered when citations refer to it. */
function sourceLines(cited: CitedText, options: ExportOptions): string[] {
  const references = renderableMessageReferences(cited.references, options.referenceExportMode)
  if (!references.length) return []
  const numbered = hasNumberedSources(cited)
  return [
    '',
    `**${t('Sources', options.locale ?? 'en')}:**`,
    ...references.map((reference, index) => {
      const title = escapeMarkdownLinkText(reference.title)
      const url = reference.url ? sanitizeUrl(reference.url) : ''
      const marker = numbered ? `${index + 1}.` : '-'
      return url ? `${marker} [${title}](${url})` : `${marker} ${title}`
    })
  ]
}

function markdownFence(content: string): string {
  const longestRun = Math.max(...Array.from(content.matchAll(/`+/g), match => match[0].length), 2)
  return '`'.repeat(Math.max(3, longestRun + 1))
}

/**
 * Escape characters that would break or inject into a markdown link label.
 * Specifically `]` and `\`. A crafted title like `[click](x)` would otherwise
 * corrupt the link or inject a second link.
 */
function escapeMarkdownLinkText(text: string): string {
  return String(text)
    .replace(/\\/g, '\\\\')
    .replace(/\]/g, '\\]')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)')
}

/**
 * Reject non-http(s) schemes (javascript:, data:, vbscript:) to prevent
 * markdown link injection. Falls back to an empty string when unsafe.
 */
function sanitizeUrl(url: string): string {
  const trimmed = String(url).trim()
  if (/^(https?:|mailto:)/i.test(trimmed)) {
    // Escape spaces and parens so the link target stays well-formed.
    return trimmed.replace(/\s/g, '%20').replace(/\)/g, '%29')
  }
  return ''
}

/**
 * Format role label for display
 * @param role - The message role
 * @returns Formatted role label
 */
function formatRoleLabel(
  role: ChatMessage['role'],
  conversation: Conversation,
  options: ExportOptions
): string {
  const locale = options.locale ?? 'en'
  switch (role) {
    case 'user':
      // Keep astral emoji out of the source literal. The previous Plasmo 0.90.5 build's production
      // optimizer can otherwise emit only the high surrogate ("\ud83d"), which
      // downloads as the replacement character �.
      return `${String.fromCodePoint(0x1f464)} ${t('User', locale)}`
    case 'assistant':
      return `${String.fromCodePoint(0x1f916)} ${options.assistantDisplayName?.trim() || formatModelDisplayName(conversation.modelName ?? '') || t('Assistant', locale)}`
    case 'system':
      return `⚙️ ${t('System', locale)}`
    default:
      return role
  }
}

/**
 * Format a code block
 * @param block - The code block
 * @returns Array of formatted lines
 */
function formatCodeBlock(block: CodeBlock): string[] {
  const lines: string[] = []
  const language = block.language || ''

  lines.push(`\`\`\`${language}`)
  lines.push(block.code)
  lines.push('```')

  return lines
}
/**
 * Check if message m's trimmed content is a prefix of or equal to n's trimmed content.
 * Empty or non-string content on m is considered a prefix (eligible for collapsing into n).
 */
function isPrefixOrEqual(m: ChatMessage, n: ChatMessage): boolean {
  const mText = normalizeContent(m.content)
  const nText = normalizeContent(n.content)
  if (mText === '') {
    return true
  }
  return nText.startsWith(mText)
}

function normalizeContent(content: unknown): string {
  if (typeof content !== 'string') {
    return ''
  }
  return content.trim()
}

/**
 * Merge source attachments into target attachments without duplicates.
 * Deduplication is performed by attachment URL or display name.
 */
function mergeAttachments(
  targetAttachments: Attachment[] | undefined,
  sourceAttachments: Attachment[] | undefined
): Attachment[] | undefined {
  if (!sourceAttachments || sourceAttachments.length === 0) {
    return targetAttachments
  }
  const result: Attachment[] = targetAttachments ? [...targetAttachments] : []
  const seenUrls = new Set<string>()
  const seenNames = new Set<string>()

  for (const att of result) {
    if (att.url) seenUrls.add(att.url)
    if (att.name) seenNames.add(att.name)
  }

  for (const att of sourceAttachments) {
    const duplicateByUrl = att.url ? seenUrls.has(att.url) : false
    const duplicateByName = att.name ? seenNames.has(att.name) : false
    if (!duplicateByUrl && !duplicateByName) {
      result.push(att)
      if (att.url) seenUrls.add(att.url)
      if (att.name) seenNames.add(att.name)
    }
  }

  return result.length > 0 ? result : undefined
}

function mergeUnique<T>(target: T[] | undefined, source: T[] | undefined): T[] | undefined {
  if (!source?.length) return target
  const result = [...(target || [])]
  const seen = new Set(result.map(value => JSON.stringify(value)))
  for (const value of source) {
    const key = JSON.stringify(value)
    if (!seen.has(key)) {
      result.push(value)
      seen.add(key)
    }
  }
  return result
}

function mergeDraftMetadata(target: ChatMessage, source: ChatMessage): void {
  target.modelName ??= source.modelName
  target.channel ??= source.channel
  target.authorName ??= source.authorName
  target.attachments = mergeAttachments(target.attachments, source.attachments)
  target.activity = mergeUnique(source.activity, target.activity)
  target.codeBlocks = mergeUnique(target.codeBlocks, source.codeBlocks)
  target.referenceDiagnostics = mergeUnique(
    target.referenceDiagnostics,
    source.referenceDiagnostics
  )

  // Citation spans index into the message's references. Remap them after
  // merging references, and only reuse offsets when the draft is an exact
  // prefix of the final content (trimmed-prefix matches can shift offsets).
  const references = [...(target.references || [])]
  const indexes = (source.references || []).map(reference => {
    const key = JSON.stringify(reference)
    let index = references.findIndex(existing => JSON.stringify(existing) === key)
    if (index < 0) index = references.push(reference) - 1
    return index
  })
  if (references.length) target.references = references
  if (typeof source.content === 'string' && target.content.startsWith(source.content)) {
    const spans = (source.citationSpans || [])
      .filter(
        span =>
          span.start >= 0 &&
          span.end >= span.start &&
          span.end <= source.content.length &&
          span.referenceIndexes.every(
            index => Number.isInteger(index) && index >= 0 && index < indexes.length
          )
      )
      .map(span => ({
        ...span,
        referenceIndexes: span.referenceIndexes.map(index => indexes[index])
      }))
    target.citationSpans = mergeUnique(target.citationSpans, spans)
  }
}

/**
 * Collapse only explicitly identified drafts of the same provider response.
 * A textual prefix alone is not evidence that two assistant turns are drafts.
 */
function collapseAssistantRun(run: ChatMessage[]): {
  collapsedRun: ChatMessage[]
  count: number
} {
  if (run.length <= 1) {
    return { collapsedRun: [...run], count: 0 }
  }

  const k = run.length
  const mergedSourceIndices = new Set<number>()
  const absorbedMap = new Map<number, number[]>()

  for (let mIdx = 0; mIdx < k - 1; mIdx++) {
    const m = run[mIdx]
    if (!m.progressGroupId?.trim()) continue
    // A different or unmarked turn is a boundary, even if a later draft
    // happens to reuse the same group identifier.
    let latestCoveringIndex = -1
    for (let nIdx = mIdx + 1; nIdx < k; nIdx++) {
      const n = run[nIdx]
      if (n.progressGroupId !== m.progressGroupId) break
      if (isPrefixOrEqual(m, n)) latestCoveringIndex = nIdx
    }
    if (latestCoveringIndex >= 0) {
      mergedSourceIndices.add(mIdx)
      if (!absorbedMap.has(latestCoveringIndex)) absorbedMap.set(latestCoveringIndex, [])
      absorbedMap.get(latestCoveringIndex)!.push(mIdx)
    }
  }

  const collapsedRun: ChatMessage[] = []
  const mergedByIndex = new Map<number, ChatMessage>()
  for (let idx = 0; idx < k; idx++) {
    const current = run[idx]
    const absorbedIndices = absorbedMap.get(idx)
    if (!absorbedIndices || absorbedIndices.length === 0) {
      mergedByIndex.set(idx, current)
    } else {
      const target: ChatMessage = { ...current }
      const sources = absorbedIndices.map(i => mergedByIndex.get(i) || run[i])

      for (const src of sources) {
        mergeDraftMetadata(target, src)
      }

      // If target lacks a timestamp while earlier absorbed drafts have one, use earliest (min)
      if (target.timestamp == null || Number.isNaN(target.timestamp)) {
        const timestamps = sources
          .map(s => s.timestamp)
          .filter((ts): ts is number => typeof ts === 'number' && !Number.isNaN(ts))
        if (timestamps.length > 0) {
          target.timestamp = Math.min(...timestamps)
        }
      }

      mergedByIndex.set(idx, target)
    }
    if (!mergedSourceIndices.has(idx)) collapsedRun.push(mergedByIndex.get(idx)!)
  }

  return {
    collapsedRun,
    count: mergedSourceIndices.size
  }
}

/**
 * Collapse consecutive assistant streaming updates across the conversation.
 * Only provider-confirmed drafts covered as prefixes by later messages in the
 * same contiguous group are merged. Unmarked messages remain separate turns.
 */
export function collapseProgressUpdates(messages: ChatMessage[]): {
  messages: ChatMessage[]
  collapsedCount: number
} {
  if (!messages || messages.length <= 1) {
    return {
      messages: messages ? [...messages] : [],
      collapsedCount: 0
    }
  }

  const result: ChatMessage[] = []
  let totalCollapsed = 0
  let i = 0

  while (i < messages.length) {
    const current = messages[i]
    if (current.role !== 'assistant') {
      result.push(current)
      i++
      continue
    }

    // Collect contiguous assistant messages
    const assistantRun: ChatMessage[] = []
    let j = i
    while (j < messages.length && messages[j].role === 'assistant') {
      assistantRun.push(messages[j])
      j++
    }

    const { collapsedRun, count } = collapseAssistantRun(assistantRun)
    result.push(...collapsedRun)
    totalCollapsed += count

    i = j
  }

  return {
    messages: result,
    collapsedCount: totalCollapsed
  }
}

/**
 * Generate a filename for the markdown export
 * @param conversation - The conversation
 * @returns Sanitized filename
 */
export function generateMarkdownFilename(conversation: Conversation): string {
  const sanitized = sanitizeFilename(conversation.title || 'conversation')

  return sanitized ? `${sanitized}.md` : 'conversation.md'
}
