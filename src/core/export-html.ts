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
  removeInlineMarkdownImages
} from './inline-media'
import { codeBlockHtml, renderMarkdownBody, safePdfLinkTarget } from './markdown-html'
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

export { platformDisplayName, safePdfLinkTarget, formatModelDisplayName, formatMessageTimestamp }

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
      ${conversation.messages.map((msg, i) => generateMessageHtml(msg, conversation, options, diagrams, { continued: continuesReply(conversation.messages[i - 1], msg) })).join('\n')}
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

/** What the HTML file shows differently from the printed document. */
export interface MessageLayout {
  /** Part of the reply above: no heading of its own. */
  continued?: boolean
  /** Fold thinking and search steps, and long source lists. */
  foldable?: boolean
  /** Finished, sanitized HTML shown in place of the message text. */
  body?: string
  /** Finished HTML placed after the message, such as its artifacts. */
  after?: string
  id?: string
}

/**
 * Generate HTML for a single message
 * @param message - The message
 * @param options - Export options
 * @returns HTML string
 */
export function generateMessageHtml(
  message: ChatMessage,
  conversation: Conversation,
  options: ExportOptions,
  diagrams: HtmlDiagramOptions = {},
  layout: MessageLayout = {}
): string {
  const { continued = false } = layout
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

  // A finished body places its own pictures.
  const attachments = (message.attachments || []).filter(
    attachment =>
      shouldIncludeAttachment(attachment, options) && !(layout.body && attachment.inlineKey)
  )
  // An image returned as a provider handle must be placed where that handle
  // appeared in the transcript, not appended after the entire answer. DOM
  // parsers also emit Markdown images at their original node position.
  const inlineImages = embedInlineImageAttachments(
    renderCitationContent(message, options.referenceExportMode, { forHtml: true }),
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

  content += activityHtml(message, options, locale, layout.foldable)

  // Add content
  if (layout.body) content += `<div class="content">${layout.body}</div>\n`
  else if (contentWithImageSetting) {
    content += `<div class="content">${formatHtmlContent(stripProviderArtifacts(contentWithImageSetting), conversation.platform === 'chatgpt' && message.role === 'assistant', { ...diagrams, includeDiagrams })}</div>\n`
  }

  content += sourcesHtml(message, options, layout.foldable)

  // Add code blocks
  if (options.includeCodeBlocks && message.codeBlocks?.length) {
    message.codeBlocks.forEach(block => {
      content += (diagrams.codeBlock ?? codeBlockHtml)(block.language || '', block.code)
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
  const id = layout.id ? ` id="${escapeHtml(layout.id)}"` : ''
  return `\n    <div class="message ${roleClass}${continued ? ' continued' : ''}"${id}>\n      ${heading}${content}${layout.after ?? ''}\n    </div>`
}

/** A document artifact as formatted text with its sources. */
export function documentArtifactHtml(
  artifact: ConversationArtifact,
  options: ExportOptions,
  diagrams: HtmlDiagramOptions = {},
  foldable = false
): string {
  const body = renderCitationContent(artifact, options.referenceExportMode, {
    forHtml: true
  }).trim()
  return (
    formatHtmlContent(
      demoteHeadings(withoutRepeatedTitle(body, artifact.title), 4),
      false,
      diagrams
    ) + sourcesHtml(artifact, options, foldable)
  )
}

/** Longer source lists start folded in the HTML file. */
const OPEN_SOURCES = 6

/** The Sources list of a message or document; numbered when citations use it. */
export function sourcesHtml(
  cited: CitedText,
  options: Pick<ExportOptions, 'referenceExportMode' | 'locale'>,
  foldable = false
): string {
  const references = renderableMessageReferences(cited.references, options.referenceExportMode)
  if (!references.length) return ''
  const items = references
    .map(reference => {
      const title = escapeHtml(reference.title)
      const url = reference.url ? safePdfLinkTarget(reference.url) : null
      const host =
        foldable && url && sourceHost(url) !== reference.title
          ? `<span class="step-host">${escapeHtml(sourceHost(url))}</span>`
          : ''
      return `<li>${url ? `<a href="${escapeHtml(url)}">${title}</a>${host}` : title}</li>`
    })
    .join('')
  const list = hasNumberedSources(cited) ? 'ol' : 'ul'
  if (foldable) {
    const open = references.length <= OPEN_SOURCES ? ' open' : ''
    return `<details class="references"${open}><summary>${escapeHtml(t('Sources', options.locale ?? 'en'))} <span class="count">${references.length}</span></summary><${list}>${items}</${list}></details>\n`
  }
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
export function svgArtifactFigure(artifact: {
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
export function mermaidArtifactFigure(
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
  /** Draws code listings; the HTML file adds a language label and a copy button. */
  codeBlock?: (lang: string, code: string) => string
}

/** Figure for a fence that renders as a diagram, or null to keep it as code. */
export function renderDiagramFence(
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

  const html = renderMarkdownBody(content, {
    latex: renderLatex,
    code: (lang, code) =>
      renderDiagramFence(lang, code, diagrams) ?? (diagrams.codeBlock ?? codeBlockHtml)(lang, code)
  })

  // Single sanitization point for provider text turned into HTML. Both
  // consumers — the preview page's innerHTML and the offscreen PDF render
  // container — receive already-sanitized message bodies, so neither has to
  // remember to do it.
  return sanitizePreviewHtml(html)
}

/**
 * A formula as MathML, which keeps the result self-contained: it needs no remote
 * stylesheet or webfont, and stays selectable and searchable.
 *
 * Inline: html2canvas paints nothing for inline-level MathML, so the math box
 * itself is block-level (see `.latex-inline math`) in an inline-block wrapper
 * that keeps it on the line of text.
 */
export function renderLatex(source: string, display: boolean): string {
  const [tag, className, end] = display
    ? ['div', 'latex latex-display', '\n']
    : ['span', 'latex latex-inline', '']
  try {
    const rendered = renderLatexToString(source, {
      displayMode: display,
      output: 'mathml',
      throwOnError: false,
      errorColor: '#374151'
    })
    return `<${tag} class="${className}" data-latex-source="${escapeHtml(source)}">${rendered}</${tag}>${end}`
  } catch {
    // A malformed provider formula should remain readable rather than abort
    // the entire export. Keep only the source, without raw delimiters.
    return `<${tag} class="${className}">${escapeHtml(source)}</${tag}>${end}`
  }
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
