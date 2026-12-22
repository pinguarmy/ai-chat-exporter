/**
 * Markdown to HTML for conversation text, without a DOM and without heavy
 * dependencies: formulas and code listings are drawn by the caller's hooks. The
 * preview, the PDF, the HTML file and the script inside that HTML file share it.
 *
 * All text is escaped before markup is added. Pages that insert provider text
 * still sanitize the result (see preview-sanitize.ts).
 */
import { escapeHtml } from './dom-utils'
import { splitImageWidthHint } from './inline-media'
import { splitFencedCode } from './markdown-fence'

export interface MarkdownHooks {
  /** A formula without its delimiters; `display` puts it on its own line. */
  latex(source: string, display: boolean): string
  /** A fenced code block. */
  code(lang: string, code: string): string
}

export function safePdfLinkTarget(value: string): string | null {
  const trimmed = value.trim()
  return /^(https?:|mailto:)/i.test(trimmed) ? trimmed : null
}

/** Convert a whole message body. */
export function renderMarkdownBody(content: string, hooks: MarkdownHooks): string {
  // Split into segments: code blocks, display LaTeX, and regular text. Inline
  // formulas stay in their sentence as placeholders and are rendered after the
  // Markdown pass, so their source is never HTML-escaped or reformatted.
  const inlineMath: string[] = []
  let html = ''
  for (const segment of splitHtmlContentSegments(content, inlineMath, hooks)) {
    if (segment.type === 'code') html += hooks.code(segment.lang, segment.content)
    else if (segment.type === 'latex') {
      const { source } = unwrapLatexSegment(segment.content)
      if (source) html += hooks.latex(source, true)
    } else html += markdownTextToHtml(segment.content)
  }
  return html.replace(/§§AI_MATH_(\d+)§§/g, (_match, index) => inlineMath[Number(index)] ?? '')
}

export function codeBlockHtml(lang: string, code: string): string {
  const langAttr = lang ? ` data-language="${escapeHtml(lang)}"` : ''
  return `<pre${langAttr}><code>${escapeHtml(code)}</code></pre>\n`
}

/** A code block with its language and a copy button, for the HTML file. */
export function codeListing(lang: string, code: string, copyLabel: string): string {
  const label = lang.replace(/[^\w+#. -]/g, '').slice(0, 30)
  return `<div class="code"><div class="code-bar"><span>${escapeHtml(label)}</span><button type="button" class="copy">${escapeHtml(copyLabel)}</button></div>${codeBlockHtml(lang, code).trim()}</div>\n`
}

/**
 * Convert a single line of markdown inline formatting to HTML.
 * Handles bold, italic, inline code, links, and inline LaTeX.
 */
export function inlineMarkdownToHtml(line: string): string {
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
    /(^|[\s>])((?:https?:\/\/|mailto:)[^\s<>"'()§\uE000]+)/g,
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
    // `[\[3\]](url)` is a citation: its number refers to the Sources list.
    const citation = /^§§AI_ESC_\d+§§(\d+)§§AI_ESC_\d+§§$/.exec(text)
    if (!safeUrl) return citation ? `<sup class="cite"><span>${citation[1]}</span></sup>` : text
    if (citation)
      return `<sup class="cite"><a href="${escapeHtml(safeUrl)}">${citation[1]}</a></sup>`
    return `<a href="${escapeHtml(safeUrl)}">${text}</a>`
  })
  // Neighbouring numbers must not read as one: 1,2 rather than 12.
  result = result.replace(
    /<\/sup>(?=<sup class="cite">)/g,
    '</sup><sup class="cite cite-gap">,</sup>'
  )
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

type HtmlContentSegment =
  { type: 'text' | 'latex'; content: string } | { type: 'code'; content: string; lang: string }

/**
 * Split content into code, LaTeX, and text segments for HTML generation. Fences
 * are recognized line by line first, so LaTeX and Markdown rules never run inside
 * code, and longer or tilde fences keep nested fences as code.
 */
function splitHtmlContentSegments(
  content: string,
  inlineMath: string[],
  hooks: MarkdownHooks
): HtmlContentSegment[] {
  const segments: HtmlContentSegment[] = []
  for (const part of splitFencedCode(content)) {
    if (part.type === 'code') {
      const lang = /^\w*/.exec(part.info)?.[0] ?? ''
      segments.push({ type: 'code', content: part.code, lang })
    } else {
      pushLatexAndTextSegments(part.content, segments, inlineMath, hooks)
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
  inlineMath: string[],
  hooks: MarkdownHooks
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
    // A linked citation, `[\[3\]](url)`, is not the formula `\[3\]`.
    .replace(/\[\\\[\d+\\\]\](?=\()/g, citation => ' '.repeat(citation.length))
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
      const { source } = unwrapLatexSegment(matched)
      inlineMath.push(source ? hooks.latex(source, false) : '')
    }
    lastIndex = match.index + matched.length
  }

  text += content.slice(lastIndex)
  if (text.trim()) segments.push({ type: 'text', content: text })
}
