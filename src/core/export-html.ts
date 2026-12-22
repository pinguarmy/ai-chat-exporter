/** Safe HTML representation shared by preview and PDF rendering. */
import {
  collectArtifactReferences,
  collectInlineArtifacts,
  shouldIncludeAttachment
} from './export-assets'
import { activityHeading, activityViews, type ActivityOptions } from './activity'
import { toolSummary } from './execution-trace'
import { isoTimestamp } from './transcript-metadata'
import {
  continuesReply,
  conversationDetails,
  formatExportDate,
  formatMessageTimestamp,
  formatModelDisplayName,
  platformDisplayName,
  technicalDetails
} from './export-header'
import {
  hasNumberedSources,
  renderCitationContent,
  isPrivateReferenceUrl,
  renderableExportUrl,
  renderableMessageReferences,
  type CitedText
} from './message-references'
import type {
  ChatMessage,
  Conversation,
  ConversationArtifact,
  ExportOptions,
  PdfStyle
} from './types'
import { demoteHeadings, isDocumentArtifact, withoutRepeatedTitle } from './artifact-document'
import { escapeHtml, stripProviderArtifacts } from './dom-utils'
import {
  embedInlineImageAttachments,
  isInlineImageAttachment,
  removeInlineMarkdownCodeBlocks,
  removeInlineMarkdownImages,
  splitImageWidthHint
} from './inline-media'
import { splitFencedCode } from './markdown-fence'
import { t, type Locale } from './i18n'
import {
  diagramFenceKey,
  diagramFenceMatcher,
  fenceBareSvgBlocks,
  isDiagramFence,
  isSvgDocument,
  type RenderedDiagrams
} from './svg-diagram'
import { svgDiagramDataUrl } from './svg-sanitize'
import { isMermaidArtifact } from './mermaid-diagram'
import { sanitizePreviewHtml } from './preview-sanitize'
import { partialExportNotice } from './export-scope'
import { prepareShareCopy } from './share-copy'
import { unresolvedImageNoteKey } from './export-image-assets'
import { redactShareText } from './share-redaction'
import { renderToString as renderLatexToString } from 'katex'
import { splitStaticChatGptUi } from './static-chatgpt-ui'

export function safePdfLinkTarget(value: string): string | null {
  const trimmed = value.trim()
  return /^(https?:|mailto:)/i.test(trimmed) ? trimmed : null
}

export { platformDisplayName, formatModelDisplayName, formatMessageTimestamp }

/** Resolve the assistant heading without pretending a model slug is known. */
export function getAssistantDisplayName(
  conversation: Conversation,
  options: Pick<ExportOptions, 'assistantDisplayName'> = {}
): string {
  const override = options.assistantDisplayName?.trim()
  if (override) return override
  if (conversation.modelName?.trim()) return formatModelDisplayName(conversation.modelName)
  return platformDisplayName(conversation.platform)
}

/**
 * Generate HTML content from a conversation
 * @param conversation - The conversation to convert
 * @param options - Export options
 * @returns HTML string
 */
export function conversationToHtml(
  conversation: Conversation,
  options: ExportOptions,
  diagrams: HtmlDiagramOptions = {}
): string {
  if (options.safeShare) {
    conversation = prepareShareCopy(conversation, options.referenceExportMode)
    if (options.assistantDisplayName)
      options = {
        ...options,
        assistantDisplayName: redactShareText(options.assistantDisplayName).text
      }
  }
  const locale = options.locale ?? 'en'
  const title = escapeHtml(
    stripProviderArtifacts(conversation.title || t('Untitled Conversation', locale))
  )
  const platform = platformDisplayName(conversation.platform)
  const pdfStyle: PdfStyle = options.pdfStyle === 'classic' ? 'classic' : 'minimal'

  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${title}</title>
  <style>
    ${getPrintStyles(pdfStyle)}
  </style>
</head>
<body class="pdf-document-root pdf-style-${pdfStyle}">
  <div class="conversation">
    ${options.safeShare ? `<aside class="export-notice">${escapeHtml(t('Heuristic credential redaction only. Review names, private content and unrecognized secrets before sharing.', locale))}</aside>` : ''}
    ${generateHeaderSection(conversation, options)}
    ${partialExportNotice(conversation, locale) ? `<aside class="export-notice partial-export-notice">${escapeHtml(partialExportNotice(conversation, locale)!)}</aside>` : ''}

    <div class="messages">
      ${conversation.messages.map((msg, i) => generateMessageHtml(msg, conversation, options, diagrams, continuesReply(conversation.messages[i - 1], msg))).join('\n')}
    </div>

    ${options.exportArtifacts ? generateArtifactsHtml(conversation, options, diagrams) : ''}

    ${
      options.includeToolTrace
        ? `<section><h2>Tool activity</h2>${toolSummary(conversation.events)
            .map(line => `<p>${escapeHtml(line)}</p>`)
            .join(
              ''
            )}<p>Coverage: ${escapeHtml(conversation.traceCoverage || 'unavailable')}; provider-exposed events only.</p></section>`
        : ''
    }
    <footer>
      <hr>
      <p>${escapeHtml(
        t(
          'Exported from {0} on {1}',
          locale,
          platform,
          formatExportDate(options.exportedAt ?? Date.now(), locale)
        )
      )}</p>
    </footer>
  </div>
</body>
</html>`
}

/**
 * Title, then (with includeMetadata) one compact details line and the opt-in
 * technical details. Notices are rendered separately and never depend on this.
 */
function generateHeaderSection(conversation: Conversation, options: ExportOptions): string {
  const locale = options.locale ?? 'en'
  const title = `<h1>${escapeHtml(stripProviderArtifacts(conversation.title || t('Untitled Conversation', locale)))}</h1>`
  if (!options.includeMetadata)
    return `
    <header>
      ${title}
    </header>
    <hr>`

  const details = conversationDetails(conversation, {
    locale,
    includeMessageCount: options.includeMessageCount
  })
  const safeUrl = details.url ? safePdfLinkTarget(details.url) : null
  const parts = [
    escapeHtml(details.platform),
    details.model && escapeHtml(details.model),
    details.date && escapeHtml(details.date),
    details.messageCount && escapeHtml(details.messageCount),
    safeUrl && `<a href="${escapeHtml(safeUrl)}">${escapeHtml(t('Open original chat', locale))}</a>`
  ].filter(Boolean)
  const detailsLine = `<p class="details-line">${parts.join(' · ')}</p>`
  const technical = options.includeTechnicalDetails
    ? `<div class="technical-details"><p><strong>${escapeHtml(t('Technical Details', locale))}</strong></p>${technicalDetails(
        conversation,
        { locale, exportedAt: options.exportedAt }
      )
        .map(
          ([label, value]) => `<p><strong>${escapeHtml(label)}:</strong> ${escapeHtml(value)}</p>`
        )
        .join('')}</div>`
    : ''

  return `
    <header>
      ${title}
      <div class="metadata">
        ${detailsLine}
        ${technical}
      </div>
    </header>
    <hr>`
}

/**
 * Generate HTML for a single message
 * @param message - The message
 * @param options - Export options
 * @returns HTML string
 */
function generateMessageHtml(
  message: ChatMessage,
  conversation: Conversation,
  options: ExportOptions,
  diagrams: HtmlDiagramOptions = {},
  continued = false
): string {
  const locale = options.locale ?? 'en'
  const roleClass = message.role
  const roleLabel =
    message.authorName ||
    (message.role === 'user'
      ? t('User', locale)
      : message.role === 'system'
        ? t('System', locale)
        : getAssistantDisplayName(
            { ...conversation, modelName: message.modelName || conversation.modelName },
            options
          ))
  let content = ''
  let timestampHtml = ''

  // Keep the name and time in one compact heading. Separate stacked labels
  // looked sparse on a page and amplified letter-spacing at high zoom.
  if (
    isoTimestamp(message.timestamp) &&
    options.includeMetadata &&
    options.showMessageTimestamps !== false
  ) {
    const date = new Date(message.timestamp!)
    const iso = Number.isNaN(date.getTime()) ? '' : date.toISOString()
    const time = formatMessageTimestamp(date, locale)
    if (iso && time)
      timestampHtml = `<span class="meta-separator" aria-hidden="true">·</span><time class="timestamp" datetime="${iso}">${escapeHtml(time)}</time>`
  }

  const attachments = (message.attachments || []).filter(attachment =>
    shouldIncludeAttachment(attachment, options)
  )
  // An image returned as a provider handle must be placed where that handle
  // appeared in the transcript, not appended after the entire answer. DOM
  // parsers also emit Markdown images at their original node position.
  const inlineImages = embedInlineImageAttachments(
    renderCitationContent(message, options.referenceExportMode),
    attachments
  )
  // Bare SVG becomes a ```svg fence first, so the code/image toggles below see
  // one diagram representation. Diagrams follow includeImages, not code blocks.
  const diagramContent = fenceBareSvgBlocks(inlineImages.content)
  const includeDiagrams = options.includeImages !== false
  const contentWithImageSetting =
    options.includeCodeBlocks === false
      ? removeInlineMarkdownCodeBlocks(
          options.includeImages === false
            ? removeInlineMarkdownImages(diagramContent)
            : diagramContent,
          includeDiagrams ? diagramFenceMatcher(diagrams.renderedDiagrams) : undefined
        )
      : options.includeImages === false
        ? removeInlineMarkdownImages(diagramContent)
        : diagramContent

  content += activityHtml(message, options, locale)

  // Add content
  if (contentWithImageSetting) {
    content += `<div class="content">${formatHtmlContent(stripProviderArtifacts(contentWithImageSetting), conversation.platform === 'chatgpt' && message.role === 'assistant', { ...diagrams, includeDiagrams })}</div>\n`
  }

  content += sourcesHtml(message, options)

  // Add code blocks
  if (options.includeCodeBlocks && message.codeBlocks?.length) {
    message.codeBlocks.forEach(block => {
      const lang = block.language ? ` data-language="${escapeHtml(block.language)}"` : ''
      content += `<pre${lang}><code>${escapeHtml(block.code)}</code></pre>\n`
    })
  }

  // Add images
  if (attachments.length) {
    const images =
      options.includeImages !== false
        ? attachments.filter(
            attachment =>
              attachment.type === 'image' &&
              !!attachment.url &&
              !isInlineImageAttachment(attachment, inlineImages.usedImageUrls)
          )
        : []
    images.forEach(img => {
      content += `<figure class="image" data-pdf-block="image"><img src="${escapeHtml(img.url)}" alt="${escapeHtml(img.name || t('Image', locale))}" /></figure>\n`
    })

    if (options.includeImages !== false) {
      for (const image of attachments.filter(a => a.type === 'image' && !a.url)) {
        content += `<div class="attachments">${escapeHtml(image.name || t('Image', locale))} (${t(unresolvedImageNoteKey(image, 'image unavailable'), locale)})</div>\n`
      }
    }
    const otherAttachments = attachments.filter(a => a.type !== 'image')
    if (otherAttachments.length > 0) {
      content += `<div class="attachments"><strong>${escapeHtml(t('Attachments', locale))}:</strong><ul>`
      for (const attachment of otherAttachments) {
        const name = escapeHtml(attachment.name || attachment.url || t('Attachment', locale))
        const rendered = renderableExportUrl(
          attachment.name || attachment.url || t('Attachment', locale),
          attachment.url,
          options.referenceExportMode,
          { private: attachment.url ? isPrivateReferenceUrl(attachment.url) : true }
        )
        const rawUrl = String(rendered?.url || '').trim()
        const safeUrl = /^(https?:|mailto:)/i.test(rawUrl) ? escapeHtml(rawUrl) : ''
        content += safeUrl ? `<li><a href="${safeUrl}">${name}</a></li>` : `<li>${name}</li>`
      }
      content += '</ul></div>\n'
    }
  }

  const heading = continued
    ? ''
    : `<div class="message-meta"><span class="role">${escapeHtml(roleLabel)}</span>${timestampHtml}</div>\n      `
  return `\n    <div class="message ${roleClass}${continued ? ' continued' : ''}">\n      ${heading}${content}\n    </div>`
}

/** A document artifact as formatted text with its sources. */
export function documentArtifactHtml(
  artifact: ConversationArtifact,
  options: ExportOptions,
  diagrams: HtmlDiagramOptions = {}
): string {
  const body = renderCitationContent(artifact, options.referenceExportMode).trim()
  return (
    formatHtmlContent(
      demoteHeadings(withoutRepeatedTitle(body, artifact.title), 4),
      false,
      diagrams
    ) + sourcesHtml(artifact, options)
  )
}

/** The Sources list of a message or document; numbered when citations use it. */
export function sourcesHtml(
  cited: CitedText,
  options: Pick<ExportOptions, 'referenceExportMode' | 'locale'>
): string {
  const references = renderableMessageReferences(cited.references, options.referenceExportMode)
  if (!references.length) return ''
  const items = references
    .map(reference => {
      const title = escapeHtml(reference.title)
      const url = reference.url ? safePdfLinkTarget(reference.url) : null
      return `<li>${url ? `<a href="${escapeHtml(url)}">${title}</a>` : title}</li>`
    })
    .join('')
  const list = hasNumberedSources(cited) ? 'ol' : 'ul'
  return `<div class="attachments references"><strong>${escapeHtml(t('Sources', options.locale ?? 'en'))}:</strong><${list}>${items}</${list}></div>\n`
}

/**
 * Thinking and search steps of one message, or '' when none are wanted.
 * `collapsible` folds the block; print output shows it open.
 */
export function activityHtml(
  message: Pick<ChatMessage, 'activity'>,
  options: ActivityOptions,
  locale: Locale,
  collapsible = false
): string {
  const views = activityViews(message, options, locale)
  if (!views.length) return ''
  const steps = views.map(view => {
    const label = view.label ? `<span class="step-label">${escapeHtml(view.label)}</span>` : ''
    const detail =
      view.detail && view.kind !== 'thinking'
        ? `<span class="step-detail">${escapeHtml(view.detail)}</span>`
        : ''
    const text = view.text
      ? view.kind === 'thinking'
        ? formatHtmlContent(view.text)
        : `<pre><code>${escapeHtml(view.text)}</code></pre>`
      : ''
    const output = view.output ? `<pre><code>${escapeHtml(view.output)}</code></pre>` : ''
    const results = view.results
      .map(result => {
        const url = result.url ? safePdfLinkTarget(result.url) : null
        const host = url ? `<span class="step-host">${escapeHtml(sourceHost(url))}</span>` : ''
        const title = escapeHtml(result.title)
        return `<li>${url ? `<a href="${escapeHtml(url)}">${title}</a>${host}` : title}</li>`
      })
      .join('')
    return `<div class="step step-${view.kind}">${label || detail ? `<p class="step-head">${label}${detail}</p>` : ''}${text}${output}${results ? `<ul>${results}</ul>` : ''}</div>`
  })
  const heading = escapeHtml(activityHeading(message, views, locale))
  const html = collapsible
    ? `<details class="activity"><summary>${heading}</summary><div class="activity-body">${steps.join('')}</div></details>\n`
    : `<div class="activity"><p class="activity-title">${heading}</p>${steps.join('')}</div>\n`
  return sanitizePreviewHtml(html)
}

/** Host of a source without `www.`, for a quiet label beside its title. */
export function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

/**
 * Generate an "Artifacts" HTML section for PDF export (mirrors the markdown
 * "## Artifacts" block). Lists AI-generated artifacts and research-doc URLs
 * that parsers attached to `conversation.artifacts` or to individual messages.
 * User-uploaded document artifacts honor `includeUploadedFiles`.
 */
export function generateArtifactsHtml(
  conversation: Conversation,
  options: ExportOptions,
  diagrams: Pick<HtmlDiagramOptions, 'renderedDiagrams'> = {}
): string {
  const locale = options.locale ?? 'en'
  const refs = collectArtifactReferences(conversation, options)
  const inlineArtifacts = collectInlineArtifacts(conversation, options)

  if (refs.length === 0 && inlineArtifacts.length === 0) return ''

  const items = refs
    .map(ref => {
      const name = escapeHtml(ref.title)
      const safe = ref.url && /^(https?:|mailto:)/i.test(ref.url.trim()) ? ref.url.trim() : ''
      return safe ? `<li><a href="${escapeHtml(safe)}">${name}</a></li>` : `<li>${name}</li>`
    })
    .join('\n')

  const inline = inlineArtifacts
    .map(artifact => {
      const title = escapeHtml(artifact.title || t('Artifact', locale))
      const language = artifact.language ? ` data-language="${escapeHtml(artifact.language)}"` : ''
      const details = [
        `<h3>${title}</h3>`,
        (() => {
          const openLink = renderableExportUrl(
            artifact.url || artifact.title || t('Artifact', locale),
            artifact.url,
            options.referenceExportMode,
            { private: artifact.url ? isPrivateReferenceUrl(artifact.url) : true }
          )
          return openLink?.url && /^(https?:|mailto:)/i.test(openLink.url.trim())
            ? `<p><a href="${escapeHtml(openLink.url.trim())}">${escapeHtml(t('Open', locale))}</a></p>`
            : ''
        })(),
        isDocumentArtifact(artifact) ? documentArtifactHtml(artifact, options, diagrams) : '',
        options.includeImages !== false
          ? svgArtifactFigure(artifact) ||
            mermaidArtifactFigure(artifact, diagrams.renderedDiagrams)
          : '',
        artifact.content && !isDocumentArtifact(artifact)
          ? `<pre${language}><code>${escapeHtml(artifact.content)}</code></pre>`
          : ''
      ]
        .filter(Boolean)
        .join('\n')
      return `<section class="artifact">${details}</section>`
    })
    .join('\n')

  const referenceList = refs.length > 0 ? `<ul>\n${items}\n      </ul>` : ''
  // Artifact titles, URLs, and inline content all come from provider payloads,
  // so this fragment is sanitized here rather than at each consumer.
  return sanitizePreviewHtml(
    `\n    <div class="artifacts">\n      <h2>${escapeHtml(t('Artifacts', locale))}</h2>\n      <p><em>${escapeHtml(t('AI-generated artifacts and research documents referenced in this conversation:', locale))}</em></p>\n      ${referenceList}\n      ${inline}\n    </div>`
  )
}

/** Picture of an SVG artifact, shown above its source listing. */
function svgArtifactFigure(artifact: {
  content?: string
  mimeType?: string
  language?: string
}): string {
  const isSvg =
    /^image\/svg\+xml\b/i.test(artifact.mimeType || '') || /^svg$/i.test(artifact.language || '')
  if (!isSvg || !artifact.content || !isSvgDocument(artifact.content)) return ''
  return diagramFigure(svgDiagramDataUrl(artifact.content))
}

/** Picture of a Mermaid artifact rendered ahead of time, above its source listing. */
function mermaidArtifactFigure(
  artifact: { content?: string; mimeType?: string; language?: string },
  rendered?: RenderedDiagrams
): string {
  if (!rendered?.size || !artifact.content || !isMermaidArtifact(artifact)) return ''
  const svg = rendered.get(diagramFenceKey('mermaid', artifact.content))
  return svg ? diagramFigure(svgDiagramDataUrl(svg)) : ''
}

/** The figure markup shared by message diagrams and SVG artifacts. */
function diagramFigure(dataUrl: string | null): string {
  return dataUrl
    ? `<figure class="image diagram" data-pdf-block="image"><img src="${escapeHtml(dataUrl)}" alt="Diagram" /></figure>\n`
    : ''
}

/**
 * Convert a single line of markdown inline formatting to HTML.
 * Handles bold, italic, inline code, links, and inline LaTeX.
 */
function inlineMarkdownToHtml(line: string): string {
  // Code spans first, as placeholders: their content is literal, so emphasis,
  // links and backslash escapes never run inside them (`*args, **kwargs`).
  const codeTokens: string[] = []
  let result = line.replace(
    /(?<!`)(`+)([^`]|[^`][\s\S]*?[^`])\1(?!`)/g,
    (_match, _ticks, code: string) => {
      const content =
        code.length > 2 && code.startsWith(' ') && code.endsWith(' ') && code.trim()
          ? code.slice(1, -1)
          : code
      codeTokens.push(`<code>${content}</code>`)
      return `§§AI_CODE_${codeTokens.length - 1}§§`
    }
  )
  // A backslash before ASCII punctuation stands for the character itself.
  const escapedTokens: string[] = []
  result = result.replace(
    /\\([!"#$%&'()*+,\-./:;<=>?@[\]\\^_`{|}~])/g,
    (_match, character: string) => {
      escapedTokens.push(character)
      return `§§AI_ESC_${escapedTokens.length - 1}§§`
    }
  )
  const autoLinkTokens: string[] = []
  // Plain URLs are common in provider transcripts. Reserve them before the
  // Markdown emphasis pass so underscores in a URL cannot become formatting,
  // and so the later Markdown-link pass cannot create nested anchors.
  result = result.replace(
    /(^|[\s>])((?:https?:\/\/|mailto:)[^\s<>"'()§]+)/g,
    (_match, prefix, url) => {
      const token = `§§AI_URL_${autoLinkTokens.length}§§`
      autoLinkTokens.push(url)
      return `${prefix}${token}`
    }
  )
  // Markdown images. Keep only remote images or local data/blob image URLs;
  // arbitrary protocols must never become live image requests.
  result = result.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (_match, alt, url) => {
    const rawUrl = unescapeHtmlAttribute(String(url || '').trim())
    const hinted = splitImageWidthHint(rawUrl)
    if (!isUsefulMarkdownImageUrl(hinted.url)) return ''
    return `<img class="markdown-image" data-pdf-block="image"${imageWidthStyle(hinted.maxWidth)} src="${escapeHtml(hinted.url)}" alt="${escapeHtml(unescapeHtmlAttribute(String(alt || '')))}" />`
  })
  // Bold **text** or __text__
  result = result.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  result = result.replace(/__(.+?)__/g, '<strong>$1</strong>')
  // Strikethrough ~~text~~
  result = result.replace(/~~(?=\S)([\s\S]*?\S)~~/g, '<del>$1</del>')
  // Italic *text* or _text_ (but not inside ** or __). Require a non-word
  // boundary before underscore emphasis so URL slugs such as
  // `crescendo_heres_the_sources` cannot italicize the remainder of a page.
  result = result.replace(/(^|[^\w*])\*(?!\*)([^*\n]+)\*(?!\w)/g, '$1<em>$2</em>')
  result = result.replace(/(^|[^\w_])_(?!_)([^_\n]+)_(?!\w)/g, '$1<em>$2</em>')
  // Links [text](url) — block javascript:/data: URIs for safety
  result = result.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_match, text, url) => {
    const safeUrl = safePdfLinkTarget(unescapeHtmlAttribute(url.trim()))
    if (!safeUrl) {
      return text
    }
    // `[\[3\]](url)` is a citation: its number refers to the Sources list.
    const citation = /^§§AI_ESC_\d+§§(\d+)§§AI_ESC_\d+§§$/.exec(text)
    if (citation)
      return `<sup class="cite"><a href="${escapeHtml(safeUrl)}">${citation[1]}</a></sup>`
    return `<a href="${escapeHtml(safeUrl)}">${text}</a>`
  })
  result = result.replace(/§§AI_URL_(\d+)§§/g, (_match, index) => {
    const url = autoLinkTokens[Number(index)]
    const safeUrl = url ? safePdfLinkTarget(unescapeHtmlAttribute(url)) : null
    return safeUrl
      ? `<a href="${escapeHtml(safeUrl)}">${escapeHtml(unescapeHtmlAttribute(url))}</a>`
      : ''
  })
  result = result.replace(
    /§§AI_ESC_(\d+)§§/g,
    (_match, index) => escapedTokens[Number(index)] ?? ''
  )
  result = result.replace(/§§AI_CODE_(\d+)§§/g, (_match, index) => codeTokens[Number(index)] ?? '')
  return result
}

function unescapeHtmlAttribute(value: string): string {
  return value
    .replace(/&quot;/gi, '"')
    .replace(/&#039;|&#39;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&amp;/gi, '&')
}

/** Inline style for an image that carries a display-width hint (see inline-media.ts). */
function imageWidthStyle(maxWidth: number | undefined): string {
  return maxWidth ? ` style="max-width:min(100%,${maxWidth}px)"` : ''
}

function isUsefulMarkdownImageUrl(url: string): boolean {
  if (!/^(https?:|data:image\/|blob:)/i.test(url)) return false
  // Gemini Maps often appends decorative marker sprites/placeholders to an
  // answer. They are not content and otherwise become large blank boxes.
  return !/(?:default_geocode|(?:^|\/)star\.png(?:$|[?#]))/i.test(url)
}

/** Split a Markdown table row while preserving escaped pipe characters. */
function splitMarkdownTableRow(line: string): string[] {
  let value = line.trim()
  if (value.startsWith('|')) value = value.slice(1)
  if (value.endsWith('|') && !value.endsWith('\\|')) value = value.slice(0, -1)

  const cells: string[] = []
  let cell = ''
  let escaped = false
  for (const character of value) {
    if (escaped) {
      cell += character
      escaped = false
      continue
    }
    if (character === '\\') {
      escaped = true
      continue
    }
    if (character === '|') {
      cells.push(cell.trim())
      cell = ''
      continue
    }
    cell += character
  }
  if (escaped) cell += '\\'
  cells.push(cell.trim())
  return cells
}

function isMarkdownTableDelimiter(line: string): boolean {
  const cells = splitMarkdownTableRow(line)
  return cells.length >= 2 && cells.every(cell => /^:?-{1,}:?$/.test(cell.replace(/\s+/g, '')))
}

function tableAlignment(cell: string): 'left' | 'center' | 'right' | undefined {
  const value = cell.replace(/\s+/g, '')
  if (value.startsWith(':') && value.endsWith(':')) return 'center'
  if (value.endsWith(':')) return 'right'
  if (value.startsWith(':')) return 'left'
  return undefined
}

function renderMarkdownTable(lines: string[], start: number): { html: string; nextIndex: number } {
  const headers = splitMarkdownTableRow(lines[start])
  const delimiters = splitMarkdownTableRow(lines[start + 1])
  const alignments = headers.map((_header, index) => tableAlignment(delimiters[index] || ''))
  const rows: string[][] = []
  let index = start + 2

  while (index < lines.length) {
    const line = lines[index].trim()
    if (!line || !line.includes('|')) break
    const row = splitMarkdownTableRow(line)
    if (row.length === 0) break
    rows.push(row)
    index++
  }

  // `<br>` is the Markdown-table convention for a line break inside a cell.
  const cellHtml = (value: string) =>
    inlineMarkdownToHtml(escapeHtml(value))
      .replace(/&lt;br\s*\/?&gt;/gi, '<br>')
      // An image is its own block; a break after it would add an empty line.
      .replace(/(<img\b[^>]*>)\s*<br>/g, '$1')
  const renderCell = (value: string, cellIndex: number) => {
    const alignment = alignments[cellIndex]
    const style = alignment ? ` style="text-align:${alignment}"` : ''
    return `<td${style}>${cellHtml(value)}</td>`
  }
  const renderHeader = (value: string, cellIndex: number) => {
    const alignment = alignments[cellIndex]
    const style = alignment ? ` style="text-align:${alignment}"` : ''
    return `<th${style}>${cellHtml(value)}</th>`
  }

  // A table without any header text is a layout grid (side-by-side cards from
  // ChatGPT Intelligent UI): no header row and no cell borders.
  const layoutGrid = rows.length > 0 && headers.every(header => !header)
  const html = [
    layoutGrid ? '<table class="layout-grid">' : '<table>',
    layoutGrid ? '' : '<thead>',
    layoutGrid ? '' : `<tr>${headers.map(renderHeader).join('')}</tr>`,
    layoutGrid ? '' : '</thead>',
    rows.length > 0 ? '<tbody>' : '',
    ...rows.map(
      row =>
        `<tr>${headers.map((_header, cellIndex) => renderCell(row[cellIndex] || '', cellIndex)).join('')}</tr>`
    ),
    rows.length > 0 ? '</tbody>' : '',
    '</table>\n'
  ]
    .filter(Boolean)
    .join('\n')

  return { html, nextIndex: index }
}

/** GitHub task-list items: `[ ]` and `[x]` become ballot boxes. */
function taskListMarker(text: string): string {
  return text
    .trim()
    .replace(/^\[([ xX])\]\s+/, (_match, mark: string) => (mark === ' ' ? '☐ ' : '☑ '))
}

/**
 * Convert markdown text segment to HTML, handling headings, lists, blockquotes, HRs, paragraphs.
 */
function markdownTextToHtml(text: string): string {
  const lines = text.split('\n')
  let html = ''
  // Open lists, innermost last; `indent` is the column of their item markers.
  // Each open list has an open <li>, so a nested list stays inside its item.
  const listStack: Array<{ type: 'ul' | 'ol'; indent: number }> = []
  let inBlockquote = false
  let blockquoteLines: string[] = []

  function closeBlockquote() {
    if (inBlockquote) {
      // Quoted content is Markdown too, so nested quotes, lists and blank `>`
      // lines (paragraph breaks) render inside the quote.
      html += `<blockquote>${markdownTextToHtml(blockquoteLines.join('\n'))}</blockquote>\n`
      blockquoteLines = []
      inBlockquote = false
    }
  }

  function closeList(depth = 0) {
    while (listStack.length > depth) {
      html += listStack.pop()?.type === 'ol' ? '</li>\n</ol>\n' : '</li>\n</ul>\n'
    }
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index]
    const trimmed = line.trim()

    // Empty line = paragraph break
    if (!trimmed) {
      closeBlockquote()
      continue
    }

    // GitHub-style tables need to be recognised before the horizontal-rule
    // check, because their delimiter row is made of dashes. Rendering the
    // table here keeps PDF/preview output semantic instead of showing raw
    // pipes and `---` markers.
    if (
      index + 1 < lines.length &&
      trimmed.includes('|') &&
      isMarkdownTableDelimiter(lines[index + 1])
    ) {
      closeBlockquote()
      closeList()
      const table = renderMarkdownTable(lines, index)
      html += table.html
      index = table.nextIndex - 1
      continue
    }

    // Horizontal rule: ---, ***, ___
    if (/^[-*_]{3,}$/.test(trimmed)) {
      closeBlockquote()
      closeList()
      html += '<hr>\n'
      continue
    }

    // Standalone Markdown images become figures so they can be centered and
    // kept together during pagination rather than showing the literal `![]`.
    const imageMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/)
    if (imageMatch) {
      const hinted = splitImageWidthHint(imageMatch[2].trim())
      const safeUrl = hinted.url
      if (isUsefulMarkdownImageUrl(safeUrl)) {
        closeBlockquote()
        closeList()
        html += `<figure class="image" data-pdf-block="image"><img class="markdown-image"${imageWidthStyle(hinted.maxWidth)} src="${escapeHtml(safeUrl)}" alt="${escapeHtml(imageMatch[1])}" /></figure>\n`
      }
      // Decorative or unsafe image references are omitted rather than
      // rendered as literal alt text or an empty paragraph.
      continue
    }

    // Headings: # ## ### etc.
    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/)
    if (headingMatch) {
      closeBlockquote()
      closeList()
      const level = headingMatch[1].length
      html += `<h${level}>${inlineMarkdownToHtml(escapeHtml(headingMatch[2]))}</h${level}>\n`
      continue
    }

    // Blockquote: `> text`, also `>` alone and `>text`
    const quoteMatch = line.match(/^\s*>\s?(.*)$/)
    if (quoteMatch) {
      closeList()
      inBlockquote = true
      blockquoteLines.push(quoteMatch[1])
      continue
    }

    // List items: `-` `*` `+` bullets and `1.` / `1)` numbers; indentation nests.
    const listMatch = line.match(/^(\s*)(?:([-*+])|(\d{1,9})[.)])\s+(\S.*)$/)
    const indent = (line.match(/^\s*/)?.[0] ?? '').replace(/\t/g, '    ').length
    if (listMatch) {
      closeBlockquote()
      const type = listMatch[2] ? 'ul' : 'ol'
      while (listStack.length > 0 && listStack[listStack.length - 1].indent > indent) {
        closeList(listStack.length - 1)
      }
      const top = listStack[listStack.length - 1]
      if (top && top.indent === indent && top.type !== type) closeList(listStack.length - 1)
      const current = listStack[listStack.length - 1]
      if (current && current.indent === indent) {
        html += '</li>\n'
      } else {
        // Keep the source number: a list split by a code block or a nested
        // list must not restart at 1.
        const start = type === 'ol' ? Number(listMatch[3]) : 1
        html += type === 'ul' ? '<ul>\n' : start === 1 ? '<ol>\n' : `<ol start="${start}">\n`
        listStack.push({ type, indent })
      }
      html += `<li>${inlineMarkdownToHtml(escapeHtml(taskListMarker(listMatch[4])))}`
      continue
    }

    // An indented line under a list item continues that item.
    if (listStack.length > 0 && indent > listStack[listStack.length - 1].indent) {
      html += `<br>\n${inlineMarkdownToHtml(escapeHtml(trimmed))}`
      continue
    }

    // Regular text — close list/blockquote if open, then paragraph
    closeBlockquote()
    closeList()
    html += `<p>${inlineMarkdownToHtml(escapeHtml(trimmed))}</p>\n`
  }

  closeBlockquote()
  closeList()
  return html
}

/**
 * How diagrams render in `formatHtmlContent` / `conversationToHtml`.
 *
 * - `includeDiagrams` (default true): SVG diagram fences (and bare SVG, which
 *   is fenced first) render as `<figure class="image diagram">` pictures.
 *   False keeps them as code listings; callers pass `includeImages` here.
 * - `renderedDiagrams`: SVG produced ahead of time for other fences (the seam
 *   for asynchronously rendered Mermaid), keyed by `diagramFenceKey(lang,
 *   code)`. It is sanitized like any SVG; if that fails the fence stays code.
 */
export interface HtmlDiagramOptions {
  includeDiagrams?: boolean
  renderedDiagrams?: RenderedDiagrams
}

/** Figure for a fence that renders as a diagram, or null to keep it as code. */
function renderDiagramFence(
  lang: string,
  code: string,
  diagrams: HtmlDiagramOptions
): string | null {
  if (diagrams.includeDiagrams === false) return null
  const source =
    diagrams.renderedDiagrams?.get(diagramFenceKey(lang, code)) ??
    (isDiagramFence(lang, code) ? code : null)
  if (source === null) return null
  return diagramFigure(svgDiagramDataUrl(source)) || null
}

/**
 * Format content with HTML, preserving LaTeX notation and converting markdown
 * @param content - Markdown content
 * @returns HTML formatted content
 */
export function formatHtmlContent(
  content: string,
  staticChatGptUi = false,
  diagrams: HtmlDiagramOptions = {}
): string {
  if (staticChatGptUi) {
    return sanitizePreviewHtml(
      splitStaticChatGptUi(content)
        .map(segment =>
          segment.type === 'ui'
            ? segment.content
            : segment.type === 'source'
              ? `<pre class="ace-static-ui-source"><code>${escapeHtml(segment.content)}</code></pre>`
              : formatHtmlContent(segment.content, false, diagrams)
        )
        .join('\n')
    )
  }
  // The preview path calls this function directly (without the PDF message
  // wrapper), so provider-only citation markup must be removed here as well.
  // Bare SVG markup is fenced so it never reaches the prose renderer.
  content = fenceBareSvgBlocks(stripProviderArtifacts(content))

  // Split into segments: code blocks, display LaTeX, and regular text. Inline
  // formulas stay in their sentence as placeholders and are rendered after the
  // Markdown pass, so their source is never HTML-escaped or reformatted.
  const inlineMath: string[] = []
  const segments = splitHtmlContentSegments(content, inlineMath)
  let html = ''

  for (const segment of segments) {
    if (segment.type === 'code') {
      const diagram = renderDiagramFence(segment.lang, segment.content, diagrams)
      if (diagram) {
        html += diagram
        continue
      }
      // Preserve code blocks
      const langAttr = segment.lang ? ` data-language="${escapeHtml(segment.lang)}"` : ''
      html += `<pre${langAttr}><code>${escapeHtml(segment.content)}</code></pre>\n`
    } else if (segment.type === 'latex') {
      html += renderLatexSegment(segment.content)
    } else {
      // Regular text: convert markdown to HTML
      html += markdownTextToHtml(segment.content)
    }
  }
  html = html.replace(/§§AI_MATH_(\d+)§§/g, (_match, index) => inlineMath[Number(index)] ?? '')

  // Single sanitization point for provider text turned into HTML. Both
  // consumers — the preview page's innerHTML and the offscreen PDF render
  // container — receive already-sanitized message bodies, so neither has to
  // remember to do it.
  return sanitizePreviewHtml(html)
}

function unwrapLatexSegment(value: string): { source: string; displayMode: boolean } {
  const trimmed = value.trim()
  const wrappers: Array<[string, string, boolean]> = [
    ['\\[', '\\]', true],
    ['$$', '$$', true],
    ['\\(', '\\)', false],
    ['$', '$', false]
  ]
  for (const [open, close, displayMode] of wrappers) {
    if (
      trimmed.startsWith(open) &&
      trimmed.endsWith(close) &&
      trimmed.length >= open.length + close.length
    ) {
      return {
        source: trimmed.slice(open.length, trimmed.length - close.length).trim(),
        displayMode
      }
    }
  }
  return { source: trimmed, displayMode: true }
}

function renderLatexSegment(value: string): string {
  const { source, displayMode } = unwrapLatexSegment(value)
  if (!source) return ''

  try {
    // MathML keeps the result self-contained: it does not depend on a remote
    // stylesheet or a bundled webfont, and Chrome/Preview can still expose
    // the equation as selectable/searchable semantic text.
    // Display formulas only; inline ones go through renderInlineLatex.
    const rendered = renderLatexToString(source, {
      displayMode: true,
      output: 'mathml',
      throwOnError: false,
      errorColor: '#374151'
    })
    return `<div class="latex${displayMode ? ' latex-display' : ''}" data-latex-source="${escapeHtml(source)}">${rendered}</div>\n`
  } catch {
    // A malformed provider formula should remain readable rather than abort
    // the entire export. Keep only the source, without raw delimiters.
    return `<div class="latex${displayMode ? ' latex-display' : ''}">${escapeHtml(source)}</div>\n`
  }
}

/**
 * Inline formula inside a sentence. html2canvas paints nothing for inline-level
 * MathML, so the math box itself is block-level (see `.latex-inline math`) in an
 * inline-block wrapper that keeps it on the line of text.
 */
function renderInlineLatex(value: string): string {
  const { source } = unwrapLatexSegment(value)
  if (!source) return ''
  try {
    const rendered = renderLatexToString(source, {
      displayMode: false,
      output: 'mathml',
      throwOnError: false,
      errorColor: '#374151'
    })
    return `<span class="latex latex-inline" data-latex-source="${escapeHtml(source)}">${rendered}</span>`
  } catch {
    return `<span class="latex latex-inline">${escapeHtml(source)}</span>`
  }
}

type HtmlContentSegment =
  { type: 'text' | 'latex'; content: string } | { type: 'code'; content: string; lang: string }

/**
 * Split content into code, LaTeX, and text segments for HTML generation. Fences
 * are recognized line by line first, so LaTeX and Markdown rules never run inside
 * code, and longer or tilde fences keep nested fences as code.
 */
function splitHtmlContentSegments(content: string, inlineMath: string[]): HtmlContentSegment[] {
  const segments: HtmlContentSegment[] = []
  for (const part of splitFencedCode(content)) {
    if (part.type === 'code') {
      const lang = /^\w*/.exec(part.info)?.[0] ?? ''
      segments.push({ type: 'code', content: part.code, lang })
    } else {
      pushLatexAndTextSegments(part.content, segments, inlineMath)
    }
  }

  // If no segments found, treat as text
  if (segments.length === 0 && content.trim()) {
    segments.push({ type: 'text', content })
  }

  return segments
}

/**
 * A `$…$` formula that starts with a digit: either one token without spaces
 * (`$40$`, `$20X$`), or text holding a math sign and neither CJK text nor a
 * plain word (`$20 \\times 1 = 20$`). Prices such as `$60M / $40M` match neither.
 */
const NUMERIC_FORMULA = [
  String.raw`\$\d(?:[\d.,A-Za-z+\-*/()%]*[\dA-Za-z)%])?\$(?![\dA-Za-z])`,
  String.raw`\$(?=\d[^$\n]*[\\^_=<>≤≥×÷])(?![^$\n]*(?:[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]|(?<![\\A-Za-z])[A-Za-z]{4,}))[^$\n]*[^\s$]\$(?!\d)`
].join('|')

/**
 * Split prose into display LaTeX blocks and text. Inline formulas become
 * `§§AI_MATH_n§§` placeholders in the text, rendered into `inlineMath`.
 * Delimiters inside inline code spans are ignored, so `$HOME` stays code.
 */
function pushLatexAndTextSegments(
  content: string,
  segments: HtmlContentSegment[],
  inlineMath: string[]
): void {
  // Match display LaTeX ($$...$$ or \[...\]) and inline LaTeX ($...$ or \(...\)).
  // Do not treat currency such as `$60M / $40M` as LaTeX: a dollar sign before
  // a digit opens a formula only when what follows looks like one, see
  // `NUMERIC_FORMULA`. Other formulas (`$x^2$`) start with a non-digit.
  const combinedRegex = new RegExp(
    `(\\$\\$[\\s\\S]*?\\$\\$|\\\\\\([\\s\\S]*?\\\\\\)|\\\\\\[[\\s\\S]*?\\\\\\]|${NUMERIC_FORMULA}|\\$(?![\\d\\s])[^$\\n]+?\\$(?!\\d))`,
    'g'
  )
  // Same-length mask of inline code spans, so match positions still index into
  // `content`. A span never crosses a blank line.
  const masked = content
    .replace(/(`+)(?:(?!\n[ \t]*\n)[\s\S])*?[^`]\1(?!`)/g, span => ' '.repeat(span.length))
    .replace(/\\\$/g, '  ') // an escaped dollar is a literal one
  let text = ''
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = combinedRegex.exec(masked)) !== null) {
    const matched = content.slice(match.index, match.index + match[1].length)
    text += content.slice(lastIndex, match.index)
    if (matched.startsWith('$$') || matched.startsWith('\\[')) {
      if (text.trim()) segments.push({ type: 'text', content: text })
      text = ''
      segments.push({ type: 'latex', content: matched })
    } else {
      text += `§§AI_MATH_${inlineMath.length}§§`
      inlineMath.push(renderInlineLatex(matched))
    }
    lastIndex = match.index + matched.length
  }

  text += content.slice(lastIndex)
  if (text.trim()) segments.push({ type: 'text', content: text })
}

/**
 * Get print-specific CSS styles
 * @returns CSS string
 */
function getPrintStyles(_pdfStyle: PdfStyle = 'minimal'): string {
  return `
    @page {
      margin: 10mm;
      size: A4;
    }

    *, *::before, *::after {
      box-sizing: border-box;
      print-color-adjust: exact;
      -webkit-print-color-adjust: exact;
    }

    .pdf-document-root {
      font-family: 'Iowan Old Style', 'Palatino Linotype', Palatino, Georgia, 'Times New Roman', 'Songti SC', 'Songti TC', 'Hiragino Mincho ProN', 'Yu Mincho', 'Noto Serif CJK SC', 'Noto Serif CJK JP', 'Noto Serif CJK KR', Batang, 'AppleMyungjo', serif;
      font-size: 11pt;
      line-height: 1.75;
      color: #202124;
      background: #fff;
      max-width: 760px;
      margin: 0 auto;
      padding: 28px 24px 40px;
    }

    .conversation {
      width: 100%;
      max-width: 720px;
      margin: 0 auto;
    }

    header {
      max-width: 720px;
      margin: 0 auto 30px;
      text-align: center;
    }

    h1 {
      color: #202124;
      font-size: 26px;
      font-weight: 650;
      /* Any letter-spacing breaks Arabic/Persian joining and overlaps glyphs. */
      letter-spacing: 0;
      margin: 0 auto 12px;
      line-height: 1.25;
      overflow-wrap: anywhere;
      word-break: break-word;
    }

    .metadata {
      padding: 0;
      color: #6b7280;
      font-size: 10px;
      overflow-wrap: anywhere;
    }

    .metadata p {
      margin: 2px 0;
    }

    .metadata strong {
      color: #4b5563;
      font-weight: 600;
    }

    hr {
      border: none;
      border-top: 1px solid #e5e7eb;
      margin: 0 0 2px;
    }

    .message {
      max-width: 720px;
      margin: 0 auto;
      padding: 18px 0 22px;
      background: transparent;
      border: 0;
      border-bottom: 1px solid #e5e7eb;
      border-radius: 0;
      break-inside: auto;
      page-break-inside: auto;
    }

    .export-notice { margin: 16px auto; max-width: 680px; padding: 12px 16px; border-left: 3px solid #6b7280; background: #f3f4f6; color: #374151; overflow-wrap: anywhere; }

    .messages .message:first-child {
      padding-top: 14px;
    }

    .message-meta {
      display: flex;
      align-items: baseline;
      justify-content: center;
      gap: 7px;
      line-height: 1.3;
      margin: 0 0 11px;
      text-align: center;
      break-after: avoid;
      page-break-after: avoid;
    }

    .role {
      color: #4f5661;
      font-size: 10.5px;
      font-weight: 600;
      letter-spacing: normal;
      margin: 0;
      text-align: center;
      text-transform: none;
    }

    .message.user .role {
      color: #69707b;
    }

    .message.system {
      background: #fffaf0;
      border-bottom-color: #eadfc8;
      padding-left: 14px;
      padding-right: 14px;
    }

    .message.system .role {
      color: #8a5a16;
    }

    .content {
      max-width: 680px;
      margin: 0 auto;
      white-space: normal;
      overflow-wrap: anywhere;
      word-break: break-word;
    }

    .content h2, .content h3, .content h4, .content h5, .content h6 {
      color: #202124;
      line-height: 1.35;
      margin: 20px 0 8px;
      break-after: avoid;
      page-break-after: avoid;
    }

    .content h2 { font-size: 18px; }
    .content h3 { font-size: 15px; }

    .content p {
      margin: 10px 0;
    }

    .content ul, .content ol {
      margin: 10px 0;
      padding-inline-start: 24px;
    }

    .content li {
      margin: 4px 0;
    }

    .content blockquote {
      margin: 14px 0;
      padding: 2px 0;
      padding-inline-start: 14px;
      border-inline-start: 2px solid #b8bdc5;
      color: #5f6368;
      background: transparent;
    }

    .activity {
      max-width: 680px;
      margin: 0 auto 16px;
      padding: 2px 0;
      padding-inline-start: 14px;
      border-inline-start: 2px solid #d9dde3;
      color: #6b7280;
      font-size: 0.86em;
      line-height: 1.6;
    }

    .activity-title {
      margin: 0 0 6px;
      color: #4b5563;
      font-weight: 600;
    }

    .activity .step { margin: 0 0 8px; }
    .activity .step p { margin: 3px 0; }
    .activity .step-label { font-weight: 600; }
    .activity .step-detail::before { content: ' · '; }
    .activity .step-host { margin-inline-start: 6px; color: #9aa0a8; }
    .activity ul { margin: 3px 0; padding-inline-start: 18px; }
    .activity pre { margin: 6px 0; padding: 8px 10px; font-size: 0.95em; }

    .cite {
      font-size: 0.72em;
      line-height: 0;
      vertical-align: super;
      margin-inline-start: 1px;
    }

    .cite a { text-decoration: none; }

    .references {
      max-width: 680px;
      margin: 18px auto 0;
      color: #5f6368;
      font-size: 0.86em;
      line-height: 1.55;
    }

    .references ol, .references ul {
      margin: 4px 0 0;
      padding-inline-start: 26px;
    }

    .message.continued { padding-top: 0; }
    .message:has(+ .message.continued) { border-bottom: 0; padding-bottom: 6px; }

    .timestamp {
      color: #8a8f98;
      font-size: 10px;
      display: inline;
      margin: 0;
      text-align: center;
      font-variant-numeric: tabular-nums;
    }

    .meta-separator {
      color: #b1b5bc;
      font-size: 11px;
      line-height: 1;
    }

    pre {
      background: #f3f4f6;
      border: 1px solid #e5e7eb;
      color: #202124;
      padding: 13px 15px;
      border-radius: 4px;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      margin: 14px auto;
      max-width: 680px;
      page-break-inside: avoid;
      break-inside: avoid;
    }

    code {
      font-family: 'Monaco', 'Menlo', 'Ubuntu Mono', monospace;
      font-size: 0.88em;
    }

    :not(pre) > code {
      background: #f3f4f6;
      border: 1px solid #e5e7eb;
      border-radius: 3px;
      padding: 1px 4px;
    }

    .latex {
      max-width: 680px;
      margin: 14px auto;
      overflow-x: auto;
      color: #202124;
      font-family: 'Times New Roman', 'STIX Two Math', 'Cambria Math', serif;
      line-height: 1.35;
      text-align: left;
    }

    .latex-display {
      margin: 20px auto;
      text-align: center;
    }

    .latex math {
      font-size: 1.08em;
      max-width: 100%;
    }

    .latex.latex-inline {
      display: inline-block;
      max-width: 100%;
      margin: 0 0.14em;
      overflow: visible;
      line-height: 1;
      vertical-align: middle;
    }

    .latex-inline math {
      display: block;
      display: block math;
      math-style: compact;
      font-size: 1.04em;
    }

    .image {
      width: min(680px, 100%);
      margin: 18px auto 22px;
      text-align: center;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    .image img {
      max-width: 100%;
      max-height: 1040px;
      width: auto;
      height: auto;
      object-fit: contain;
      display: block;
      margin: 0 auto;
      border: 1px solid #e5e7eb;
      border-radius: 4px;
      image-rendering: auto;
    }

    .markdown-image {
      max-width: 100%;
      max-height: 1040px;
      width: auto;
      height: auto;
      display: block;
      margin: 18px auto 22px;
      object-fit: contain;
      border: 1px solid #e5e7eb;
      border-radius: 4px;
      break-inside: avoid;
      page-break-inside: avoid;
    }

    table {
      max-width: 680px;
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
      margin: 14px auto;
      break-inside: auto;
      page-break-inside: auto;
    }

    thead {
      display: table-header-group;
    }

    th, td {
      border: 1px solid #d9dde3;
      padding: 8px 10px;
      text-align: start;
      vertical-align: top;
      overflow-wrap: anywhere;
      word-break: break-word;
    }

    th {
      background: #f7f7f7;
      font-weight: 600;
    }

    tr {
      break-inside: avoid;
      page-break-inside: avoid;
    }

    table.layout-grid td {
      border: 0;
      padding: 6px 12px 6px 0;
    }

    table.layout-grid .markdown-image {
      margin: 0 0 8px;
    }

    table.layout-grid td:has(> .markdown-image:only-child) {
      width: 172px;
      vertical-align: middle;
    }

    table.layout-grid td:has(> .markdown-image:only-child) + td {
      vertical-align: middle;
    }

    footer {
      margin-top: 40px;
      text-align: center;
      color: #6b7280;
      font-size: 10px;
    }

    .pdf-style-minimal footer {
      display: none;
    }

    .artifacts {
      max-width: 680px;
      margin: 24px auto 0;
      padding-top: 18px;
      border-top: 1px solid #e5e7eb;
    }

    a {
      color: #4b5563;
      text-decoration: underline;
      text-decoration-thickness: 1px;
      text-underline-offset: 2px;
    }

    /* Opt-in legacy card treatment for users who need the old conversation look. */
    .pdf-document-root.pdf-style-classic {
      max-width: 800px;
      padding: 20px;
      line-height: 1.6;
      color: #333;
    }

    .pdf-document-root.pdf-style-classic .conversation {
      max-width: none;
    }

    .pdf-document-root.pdf-style-classic header {
      margin-bottom: 30px;
      text-align: left;
    }

    .pdf-document-root.pdf-style-classic h1 {
      color: #1a1a1a;
      font-size: 2em;
      margin-bottom: 10px;
      text-align: left;
    }

    .pdf-document-root.pdf-style-classic .metadata {
      background: #f5f5f5;
      padding: 15px;
      border-radius: 8px;
      font-size: 0.9em;
    }

    .pdf-document-root.pdf-style-classic .message {
      margin-bottom: 25px;
      padding: 15px;
      border: 0;
      border-radius: 8px;
    }

    .pdf-document-root.pdf-style-classic .message.user {
      background: #e3f2fd;
      border-left: 4px solid #2196f3;
    }

    .pdf-document-root.pdf-style-classic .message.assistant {
      background: #f5f5f5;
      border-left: 4px solid #4caf50;
    }

    .pdf-document-root.pdf-style-classic .message.system {
      background: #fff8e1;
      border-left: 4px solid #ff9800;
    }

    .pdf-document-root.pdf-style-classic .role {
      color: #555;
      font-size: inherit;
      letter-spacing: normal;
      margin: 0;
      text-align: left;
      text-transform: none;
    }

    .pdf-document-root.pdf-style-classic .message-meta {
      justify-content: flex-start;
      margin-bottom: 10px;
      text-align: left;
    }

    .pdf-document-root.pdf-style-classic .content,
    .pdf-document-root.pdf-style-classic pre,
    .pdf-document-root.pdf-style-classic .image,
    .pdf-document-root.pdf-style-classic table,
    .pdf-document-root.pdf-style-classic .artifacts {
      max-width: none;
    }

    .pdf-document-root.pdf-style-classic .image {
      margin: 15px 0;
      text-align: left;
    }

    .pdf-document-root.pdf-style-classic .image img {
      margin: 0;
      border: 0;
    }

    .pdf-document-root.pdf-style-classic .markdown-image {
      margin: 15px 0;
      border: 0;
    }

    .pdf-document-root.pdf-style-classic pre {
      background: #1e1e1e;
      color: #d4d4d4;
      border: 0;
      border-radius: 6px;
    }

    .pdf-document-root.pdf-style-classic a {
      color: #2196f3;
      text-decoration: none;
    }

    @media print {
      .pdf-document-root {
        padding: 0;
      }

      .message {
        break-inside: auto;
      }

      .role {
        break-after: avoid;
        page-break-after: avoid;
      }
    }
  `
}
