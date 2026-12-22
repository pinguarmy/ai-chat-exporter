/**
 * The HTML download: one self-contained page that keeps what a PDF or Markdown
 * file cannot, such as working Intelligent UI controls, live previews of HTML
 * artifacts, and folded thinking and sources.
 *
 * Message bodies come from the same renderer as the PDF and the preview
 * (`export-html.ts`). Provider text is sanitized before it enters the page. The
 * two scripts are the extension's own (`src/html-runtime`); provider code runs
 * only inside sandboxed frames without access to the page.
 */
import interactiveScript from 'virtual:html-runtime/interactive'
import pageScript from 'virtual:html-runtime/page'
import DOMPurify from 'dompurify'
import { isDocumentArtifact } from './artifact-document'
import { renderDilHtml, type DilState } from './dil-html'
import { figureKey, type InteractiveData } from './dil-html-data'
import { dilImageTableResolver } from './dil-images'
import { parseDilMarkup } from './dil-markup'
import { rememberFormula } from './dil-math'
import { escapeHtml, stripProviderArtifacts } from './dom-utils'
import { collectArtifactReferences, collectInlineArtifacts } from './export-assets'
import {
  continuesReply,
  conversationDetails,
  formatExportDate,
  platformDisplayName,
  technicalDetails
} from './export-header'
import {
  documentArtifactHtml,
  generateMessageHtml,
  mermaidArtifactFigure,
  renderDiagramFence,
  renderLatex,
  svgArtifactFigure,
  type HtmlDiagramOptions
} from './export-html'
import { HTML_FILE_STYLES } from './export-html-styles'
import { partialExportNotice } from './export-scope'
import { toolSummary } from './execution-trace'
import { t, type Locale } from './i18n'
import { codeListing } from './markdown-html'
import { isPrivateReferenceUrl, referenceNumbers, renderableExportUrl } from './message-references'
import { sanitizePreviewHtml } from './preview-sanitize'
import { prepareShareCopy } from './share-copy'
import { redactShareText } from './share-redaction'
import type { ChatMessage, Conversation, ConversationArtifact, ExportOptions } from './types'

/** Outline entries are useful from this many questions on. */
const OUTLINE_FROM = 3
/** Longer listings start folded. */
const OPEN_LINES = 40

export function conversationToHtmlFile(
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
  const title = stripProviderArtifacts(conversation.title || t('Untitled Conversation', locale))
  const page = new HtmlFile(conversation, options, diagrams, locale)
  const messages = page.messages()
  const rest = page.remainingArtifacts()
  const outline = page.outline()
  const attribute = (name: string, value: string) => ` data-${name}="${escapeHtml(value)}"`

  return `<!DOCTYPE html>
<html lang="${locale}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)}</title>
<style>${HTML_FILE_STYLES}</style>
</head>
<body${attribute('copy', t('Copy', locale))}${attribute('copied', t('Copied', locale))}${attribute('close', t('Close', locale))}${attribute('offline', t('Saved offline copy. Sending or loading more data is not possible here.', locale))}>
<div class="tools"><button type="button" class="print">${escapeHtml(t('Print', locale))}</button><button type="button" class="theme-toggle" aria-label="${escapeHtml(t('Switch theme', locale))}" title="${escapeHtml(t('Switch theme', locale))}"><svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor"/></svg></button></div>
${outline}
<main>
${page.header(title)}
${page.notices()}
<div class="messages">${messages}
</div>
${rest}
${page.toolActivity()}
<footer>${escapeHtml(
    t(
      'Exported from {0} on {1}',
      locale,
      platformDisplayName(conversation.platform),
      formatExportDate(options.exportedAt ?? Date.now(), locale)
    )
  )}</footer>
</main>
<script>${scriptText(pageScript)}</script>
${page.interactive ? `<script>${scriptText(interactiveScript)}</script>\n` : ''}</body>
</html>
`
}

/** Script source that cannot end its own element. */
const scriptText = (code: string) => code.replace(/<(?=\/script|!--)/gi, '\\x3C')

/** JSON inside a script element. */
const jsonText = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

let purifier: ReturnType<typeof DOMPurify> | undefined
/** Like `sanitizePreviewHtml`, for markup that contains controls. */
function sanitizeControls(html: string): string {
  purifier ??= DOMPurify(window)
  return purifier.sanitize(html, {
    ADD_TAGS: ['semantics', 'annotation'],
    ADD_ATTR: ['target', 'referrerpolicy', 'loading'],
    FORBID_TAGS: ['form', 'textarea', 'select', 'style']
  })
}

const isWebPage = (code: string) => /^\s*(?:<!doctype html\b|<html[\s>])/i.test(code)

/** An artifact that a browser can show as it is. */
function isHtmlArtifact(artifact: ConversationArtifact): boolean {
  if (artifact.uploaded || !artifact.content.trim()) return false
  return (
    isWebPage(artifact.content) ||
    artifact.type === 'html' ||
    /^html?$/i.test(artifact.language || '') ||
    /^text\/html\b/i.test(artifact.mimeType || '')
  )
}

/**
 * Appended to an embedded page: reports its height, once per change. The frame
 * has an opaque origin, so this message is all the two pages share.
 */
const HEIGHT_REPORT = `<script>(()=>{let last=0;const report=()=>{const b=document.body;if(!b)return;const h=Math.max(b.scrollHeight,b.offsetHeight);if(Math.abs(h-last)>8){last=h;parent.postMessage({aceHeight:h},'*')}};addEventListener('load',report);new ResizeObserver(report).observe(document.documentElement);setTimeout(report,300)})()</script>`

class HtmlFile {
  interactive = false
  private readonly shown = new Set<ConversationArtifact>()
  private readonly artifacts: ConversationArtifact[]
  private readonly diagrams: HtmlDiagramOptions
  /** Frames wait here while the text around them is sanitized. */
  private readonly frames: string[] = []
  private readonly prompts: Array<{ id: string; text: string }> = []

  constructor(
    private readonly conversation: Conversation,
    private readonly options: ExportOptions,
    diagrams: HtmlDiagramOptions,
    private readonly locale: Locale
  ) {
    this.artifacts = options.exportArtifacts ? collectInlineArtifacts(conversation, options) : []
    this.diagrams = {
      ...diagrams,
      includeDiagrams: options.includeImages !== false,
      codeBlock: (lang, code) => this.listing(lang, code)
    }
  }

  private t(key: Parameters<typeof t>[0], ...args: Array<string | number>): string {
    return escapeHtml(t(key, this.locale, ...args))
  }

  header(title: string): string {
    const { conversation, options, locale } = this
    const heading = `<h1>${escapeHtml(title)}</h1>`
    if (!options.includeMetadata) return `<header>${heading}</header>`
    const details = conversationDetails(conversation, {
      locale,
      includeMessageCount: options.includeMessageCount
    })
    const parts = [details.platform, details.model, details.date, details.messageCount]
      .filter((part): part is string => Boolean(part))
      .map(escapeHtml)
    if (details.url)
      parts.push(`<a href="${escapeHtml(details.url)}">${this.t('Open original chat')}</a>`)
    const technical = options.includeTechnicalDetails
      ? `<details class="technical"><summary>${this.t('Technical Details')}</summary>${technicalDetails(
          conversation,
          { locale, exportedAt: options.exportedAt }
        )
          .map(([name, value]) => `<p><b>${escapeHtml(name)}</b> ${escapeHtml(value)}</p>`)
          .join('')}</details>`
      : ''
    return `<header>${heading}<p class="details-line">${parts.join(' · ')}</p>${technical}</header>`
  }

  notices(): string {
    const partial = partialExportNotice(this.conversation, this.locale)
    return [
      this.options.safeShare
        ? t(
            'Heuristic credential redaction only. Review names, private content and unrecognized secrets before sharing.',
            this.locale
          )
        : '',
      partial ?? ''
    ]
      .filter(Boolean)
      .map(text => `<aside class="notice">${escapeHtml(text)}</aside>`)
      .join('\n')
  }

  messages(): string {
    const { messages } = this.conversation
    return messages
      .map((message, i) => {
        const id = `m${i + 1}`
        if (message.role === 'user') {
          const text = stripProviderArtifacts(message.content)
            .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
            .replace(/[#*_`>|]+/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
          this.prompts.push({ id, text: text.slice(0, 120) || `${i + 1}` })
        }
        const own = this.artifacts.filter(
          artifact => artifact.messageId && artifact.messageId === message.id
        )
        let html = generateMessageHtml(message, this.conversation, this.options, this.diagrams, {
          id,
          continued: continuesReply(messages[i - 1], message),
          foldable: true,
          body: this.controls(message),
          after: own
            .filter(artifact => !artifact.inline)
            .map(artifact => this.artifact(artifact))
            .join('')
        })
        for (const artifact of own) if (artifact.inline) html = this.placeInline(html, artifact)
        return this.placeFrames(html)
      })
      .join('\n')
  }

  /** An interactive figure takes the place of the quote that stands for it. */
  private placeInline(html: string, artifact: ConversationArtifact): string {
    const mark = `<strong>${escapeHtml(artifact.title || '')}</strong> (interactive)`
    const at = html.indexOf(mark)
    const start = html.lastIndexOf('<blockquote', at)
    const end = html.indexOf('</blockquote>', at)
    // A changed text keeps its quote; the figure then follows the conversation.
    if (at < 0 || start < 0 || end < 0) return html
    return html.slice(0, start) + this.artifact(artifact) + html.slice(end + '</blockquote>'.length)
  }

  outline(): string {
    if (this.prompts.length < OUTLINE_FROM) return ''
    const links = this.prompts
      .map(prompt => `<li><a href="#${prompt.id}">${escapeHtml(prompt.text)}</a></li>`)
      .join('')
    return `<nav class="toc" aria-label="${this.t('Contents')}"><p>${this.t('Contents')}</p><ol>${links}</ol></nav>`
  }

  toolActivity(): string {
    if (!this.options.includeToolTrace) return ''
    const lines = toolSummary(this.conversation.events)
    return `<details class="technical"><summary>Tool activity</summary>${lines
      .map(line => `<p>${escapeHtml(line)}</p>`)
      .join('')}<p>Coverage: ${escapeHtml(
      this.conversation.traceCoverage || 'unavailable'
    )}; provider-exposed events only.</p></details>`
  }

  /** Artifacts no message claims, after the conversation. */
  remainingArtifacts(): string {
    const { options } = this
    const rest = this.artifacts.filter(artifact => !this.shown.has(artifact) && artifact.content)
    // Files attached to messages are already listed there.
    const links = options.exportArtifacts
      ? collectArtifactReferences({ ...this.conversation, messages: [] }, options)
      : []
    if (!rest.length && !links.length) return ''
    const list = links
      .map(link => {
        const url = /^(?:https?:|mailto:)/i.test(link.url ?? '') ? link.url : undefined
        const name = escapeHtml(link.title)
        return `<li>${url ? `<a href="${escapeHtml(url)}">${name}</a>` : name}</li>`
      })
      .join('')
    return this.placeFrames(
      `<section class="artifacts"><h2>${this.t('Artifacts')}</h2>${list ? `<ul>${list}</ul>` : ''}${rest
        .map(artifact => this.artifact(artifact))
        .join('')}</section>`
    )
  }

  private frame(code: string): string {
    // `allow-scripts` without `allow-same-origin`: the page runs isolated.
    this.frames.push(
      `<iframe sandbox="allow-scripts allow-popups allow-forms allow-modals" loading="lazy" referrerpolicy="no-referrer" title="${this.t('Interactive')}" srcdoc="${escapeHtml(code + HEIGHT_REPORT)}"></iframe>`
    )
    return `<div data-frame="${this.frames.length - 1}"></div>`
  }

  private placeFrames(html: string): string {
    return html.replace(
      /<div data-frame="(\d+)"><\/div>/g,
      (_match, index: string) => this.frames[Number(index)] ?? ''
    )
  }

  private preview(title: string, code: string): string {
    return `<section class="artifact"><div class="artifact-bar"><span>${escapeHtml(title)}</span><button type="button" class="enlarge">${this.t('Open full size')}</button></div>${this.frame(code)}<details class="source"><summary>${this.t('Source code')}</summary>${codeListing('html', code, t('Copy', this.locale))}</details></section>`
  }

  private listing(lang: string, code: string): string {
    if (/^html?$/i.test(lang.trim()) && isWebPage(code))
      return this.preview(
        /<title>([^<]{1,120})<\/title>/i.exec(code)?.[1].trim() || t('HTML', this.locale),
        code
      )
    return codeListing(lang, code, t('Copy', this.locale))
  }

  private artifact(artifact: ConversationArtifact): string {
    if (this.shown.has(artifact)) return ''
    this.shown.add(artifact)
    const { options, locale } = this
    const title = artifact.title || t('Artifact', locale)
    if (artifact.content && isHtmlArtifact(artifact)) return this.preview(title, artifact.content)
    const link = renderableExportUrl(title, artifact.url, options.referenceExportMode, {
      private: artifact.url ? isPrivateReferenceUrl(artifact.url) : true
    })
    const open =
      link?.url && /^(?:https?:|mailto:)/i.test(link.url)
        ? `<a href="${escapeHtml(link.url)}">${this.t('Open')}</a>`
        : ''
    const bar = `<div class="artifact-bar"><span>${escapeHtml(title)}</span>${open}</div>`
    if (!artifact.content)
      return open ? `<section class="artifact">${sanitizePreviewHtml(bar)}</section>` : ''
    if (isDocumentArtifact(artifact))
      return `<section class="artifact document">${sanitizePreviewHtml(bar)}<div class="content">${documentArtifactHtml(artifact, options, this.diagrams, true)}</div></section>`
    const picture =
      options.includeImages !== false
        ? svgArtifactFigure(artifact) ||
          mermaidArtifactFigure(artifact, this.diagrams.renderedDiagrams)
        : ''
    const folded = Boolean(picture) || artifact.content.split('\n').length > OPEN_LINES
    const code = codeListing(artifact.language || '', artifact.content, t('Copy', locale))
    return `<section class="artifact">${sanitizePreviewHtml(
      `${bar}${picture}<details class="source"${folded ? '' : ' open'}><summary>${this.t('Source code')}</summary>${code}</details>`
    )}</section>`
  }

  /** An Intelligent UI reply with working controls, or undefined for plain text. */
  private controls(message: ChatMessage): string | undefined {
    const { interactive } = message
    const { options, locale } = this
    // The static text already honours these switches.
    if (!interactive || options.includeImages === false || options.includeCodeBlocks === false)
      return undefined
    const cite = referenceNumbers(message.references, options.referenceExportMode)
    const cites: InteractiveData['cites'] = {}
    for (const [id, index] of Object.entries(interactive.citations ?? {})) {
      const reference = cite(index)
      if (reference) cites[id] = reference
    }
    // Downloaded pictures replace their web address.
    const embedded = new Map(
      (message.attachments ?? [])
        .filter(item => item.inlineKey && item.url.startsWith('data:'))
        .map(item => [item.inlineKey!, item.url] as const)
    )
    const local = <T extends { title: string; url: string } | null>(image: T): T =>
      image && {
        ...image,
        url: embedded.get(image.url.replace(/\)/g, '%29').replace(/\s/g, '%20')) ?? image.url
      }
    const data: InteractiveData = {
      source: interactive.source,
      state: { ...interactive.state },
      images: {
        byQuery: Object.fromEntries(
          Object.entries(interactive.images.byQuery).map(([query, image]) => [query, local(image)])
        ),
        ordered: interactive.images.ordered.map(local)
      },
      cites,
      formulas: {},
      figures: {},
      copy: t('Copy', locale)
    }
    try {
      const { html } = renderDilHtml(parseDilMarkup(data.source), data.state as DilState, {
        hooks: {
          latex: (source, display) =>
            rememberFormula(data.formulas, source, display, renderLatex(source, display)),
          code: (lang, code) => {
            const figure = renderDiagramFence(lang, code, this.diagrams)
            if (figure) data.figures[figureKey(lang, code)] = figure
            return figure ?? codeListing(lang, code, data.copy)
          }
        },
        images: dilImageTableResolver(data.images),
        cite: id => (Object.hasOwn(cites, id) ? cites[id] : null)
      })
      const body = sanitizeControls(html)
      if (!body.trim()) return undefined
      this.interactive = true
      return `<div class="ui">${body}</div><script type="application/json" class="ui-data">${jsonText(data)}</script>`
    } catch {
      // The static rendering of the same reply is shown instead.
      return undefined
    }
  }
}
