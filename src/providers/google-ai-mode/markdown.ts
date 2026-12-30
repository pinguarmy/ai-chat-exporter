/**
 * AI Mode's rendered reply as Markdown.
 *
 * The page offers no transcript of its own, so headings, lists, tables, code
 * and formulas are read back from the markup. Selectors rely on attributes and
 * tag names seen in a real capture; Google's generated class names are used
 * only where nothing else marks the element.
 */
import type { ChatMessage, MessageReference } from '../../core/types'
import { extractImage } from '../../core/dom-utils'
import {
  isPrivateReferenceUrl,
  normalizeReferenceTitle,
  sanitizeReferenceUrl
} from '../../core/message-references'

// Private-use characters that stand for structure until the text is final.
const CITE_OPEN = '\uE100'
const CITE_CLOSE = '\uE101'
const BOLD_OPEN = '\uE102'
const BOLD_CLOSE = '\uE103'
const MARKERS = /[\uE100-\uE103]/g

/** Feedback bar, disclaimer and share buttons after the reply. */
const REPLY_FOOTER = '[data-xid="Gd7Hsc"]'
/** One citation chip; `nCd0md` is the component name, a uuid follows. */
const CITATION = '[data-suuid^="nCd0md"]'
const LATEX = '[data-xpm-latex]'
/** `data-rfsp` marks text for screen readers, such as "[Highlight start]". */
const CHROME = `${REPLY_FOOTER}, [data-ignore-copy], [data-rfsp], button, [role="button"], script, style, svg, noscript`

const BLOCK_TAGS =
  'address, article, blockquote, div, dl, figure, h1, h2, h3, h4, h5, h6, hr, ol, p, pre, section, table, ul, [role="heading"]'

/**
 * Signed out, Google links a source through its own redirect, which names the
 * page only by an opaque token. The redirect also works outside the page.
 */
const SOURCE_REDIRECT = /^\/goto\?url=/

/** A page address without Google's own parameter and text-highlight fragment. */
export function cleanSourceUrl(value: unknown): string | undefined {
  const redirect = typeof value === 'string' && SOURCE_REDIRECT.test(value)
  const url = sanitizeReferenceUrl(redirect ? `https://www.google.com${value}` : value)
  if (!url) return undefined
  const parsed = new URL(url)
  if (parsed.searchParams.has('googsrc')) parsed.searchParams.delete('googsrc')
  parsed.hash = parsed.hash.replace(/:~:.*$/, '').replace(/^#$/, '')
  return parsed.href
}

/** The sources of one reply, each address once, in the order they were met. */
export class SourceList {
  readonly references: MessageReference[] = []

  constructor(private readonly titles: ReadonlyMap<string, string> = new Map()) {}

  add(rawUrl: unknown, label: unknown): number | null {
    const url = cleanSourceUrl(rawUrl)
    if (!url) return null
    const known = this.references.findIndex(reference => reference.url === url)
    if (known >= 0) return known
    return (
      this.references.push({
        type: 'web',
        title:
          normalizeReferenceTitle(this.titles.get(url), '') ||
          normalizeReferenceTitle(label, '') ||
          new URL(url).hostname,
        url,
        private: isPrivateReferenceUrl(url)
      }) - 1
    )
  }
}

const escapeText = (text: string) =>
  text
    .replace(MARKERS, '')
    .replace(/[\u2060\u200B]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[\\`*$]/g, '\\$&')
    .replace(/<(?=[a-z/!])/gi, '\\<')

function inlineCode(text: string): string {
  const code = text.replace(/\s+/g, ' ')
  if (!code.trim()) return ''
  const longest = Math.max(0, ...(code.match(/`+/g) ?? []).map(run => run.length))
  const ticks = '`'.repeat(longest + 1)
  const pad = /^`|`$/.test(code) ? ' ' : ''
  return `${ticks}${pad}${code}${pad}${ticks}`
}

const linkUrl = (url: string) =>
  url.replace(/[()\s]/g, c => (c === '(' ? '%28' : c === ')' ? '%29' : '%20'))

function inlineNode(node: Node, breakAs: string): string {
  if (node.nodeType === 3) {
    const text = node.textContent ?? ''
    return (node.parentNode as Element | null)?.localName === 'ace-raw' ? text : escapeText(text)
  }
  if (node.nodeType !== 1) return ''
  const element = node as Element
  const children = () => inlineChildren(element, breakAs)
  switch (element.localName) {
    case 'br':
      return breakAs
    case 'strong':
    case 'b':
      return `${BOLD_OPEN}${children()}${BOLD_CLOSE}`
    case 'em':
    case 'i': {
      const text = children()
      return text.trim() ? `*${text.trim()}*` : text
    }
    case 'code':
      return inlineCode(element.textContent ?? '')
    case 'a': {
      const text = children()
      const url = cleanSourceUrl(element.getAttribute('href'))
      return url && text.trim()
        ? `[${text.trim().replace(/[[\]]/g, '\\$&')}](${linkUrl(url)})`
        : text
    }
    case 'img': {
      const image = extractImage(element as HTMLImageElement)
      // A blob address only works inside the page it came from.
      if (!image || image.url.startsWith('blob:')) return ''
      const alt = image.alt.replace(/[\r\n[\]]+/g, ' ').trim() || 'Image'
      return `![${alt}](${linkUrl(image.url)})`
    }
    default:
      return children()
  }
}

const inlineChildren = (element: Element, breakAs = '\n') =>
  Array.from(element.childNodes, child => inlineNode(child, breakAs)).join('')

/** Turn the bold markers into `**`, which must touch the text they enclose. */
function settleBold(text: string): string {
  let result = text
  for (let previous = ''; previous !== result;) {
    previous = result
    result = result
      // Google splits one bold phrase over neighbouring or nested elements.
      .replace(/\uE103(\uE100\d+\uE101)*\uE102/g, (_match, cite: string | undefined) => cite ?? '')
      .replace(/\uE102(\s*)\uE103/g, '$1')
      .replace(/\uE102(\s+)/g, '$1\uE102')
      .replace(/(\s+)\uE103/g, '\uE103$1')
  }
  let depth = 0
  result = result.replace(/[\uE102\uE103]/g, marker => {
    if (marker === BOLD_OPEN) return depth++ === 0 ? marker : ''
    return --depth === 0 ? marker : ''
  })
  return (
    result
      // CommonMark ignores `**` between punctuation and a letter: `**“a”**b`.
      .replace(/([\p{P}\p{S}])\uE103(?=[\p{L}\p{N}])/gu, '$1\uE103 ')
      .replace(/([\p{L}\p{N}])\uE102(?=[\p{P}\p{S}])/gu, '$1 \uE102')
      .replace(/[\uE102\uE103]/g, '**')
  )
}

const inlineText = (element: Element, breakAs = '\n') =>
  settleBold(inlineChildren(element, breakAs))
    .replace(/[^\S\n]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim()

const indent = (text: string, width: number) =>
  text.replace(/\n(?=[^\n])/g, `\n${' '.repeat(width)}`)

function listMarkdown(list: Element): string {
  const ordered = list.localName === 'ol'
  let number = Number(list.getAttribute('start') ?? 1) || 1
  return Array.from(list.children)
    .filter(item => item.localName === 'li')
    .map(item => blockChildren(item, true))
    .filter(Boolean)
    .map(text => {
      const marker = ordered ? `${number++}. ` : '- '
      return marker + indent(text, marker.length)
    })
    .join('\n')
}

function tableMarkdown(table: Element): string {
  const rows = Array.from(table.querySelectorAll('tr'))
    .map(row =>
      Array.from(row.children, cell =>
        inlineText(cell, '<br>').replace(/\n+/g, '<br>').replace(/\|/g, '\\|')
      )
    )
    .filter(row => row.length > 0)
  if (!rows.length) return ''
  const width = Math.max(...rows.map(row => row.length))
  const line = (row: string[]) =>
    `| ${Array.from({ length: width }, (_, i) => row[i] ?? '').join(' | ')} |`
  return [line(rows[0]), line(Array(width).fill('---')), ...rows.slice(1).map(line)].join('\n')
}

function codeMarkdown(pre: Element): string {
  const code = (pre.textContent ?? '').replace(/\n$/, '')
  if (!code.trim()) return ''
  // The language is a short label in the bar above the code.
  const label = pre
    .closest('[class*="CodeBlock"]')
    ?.textContent?.split(pre.textContent ?? '')[0]
    ?.trim()
  const language = label && /^[\w+#.-]{1,20}$/.test(label) ? label.toLowerCase() : ''
  const longest = Math.max(2, ...(code.match(/`{3,}/g) ?? []).map(run => run.length))
  const fence = '`'.repeat(longest + 1)
  return `${fence}${language}\n${code}\n${fence}`
}

function blockMarkdown(element: Element, inList = false): string {
  if (element.getAttribute('role') === 'heading' || /^h[1-6]$/.test(element.localName)) {
    const level = Number(element.getAttribute('aria-level') ?? element.localName.slice(1)) || 3
    const text = inlineText(element, ' ')
    // Replies start at level 4 on the page; the message is its own document here.
    return text ? `${'#'.repeat(Math.min(6, Math.max(2, level - 1)))} ${text}` : ''
  }
  switch (element.localName) {
    case 'hr':
      return '---'
    case 'ul':
    case 'ol':
      return listMarkdown(element)
    case 'table':
      return tableMarkdown(element)
    case 'pre':
      return codeMarkdown(element)
    case 'blockquote':
      return blockChildren(element).replace(/^/gm, '> ').replace(/^> $/gm, '>')
    default:
      if (element.querySelector('pre') && element.matches('[class*="CodeBlock"]'))
        return Array.from(element.querySelectorAll('pre'), codeMarkdown).join('\n\n')
      return blockChildren(element, inList)
  }
}

/**
 * Runs of inline content become paragraphs between the block children. Inside a
 * list item, a nested list follows its text without a blank line.
 */
function blockChildren(element: Element, inList = false): string {
  const parts: string[] = []
  let run: Element | null = null
  const flush = () => {
    const text = run ? inlineText(run) : ''
    if (text) parts.push(text)
    run = null
  }
  for (const child of Array.from(element.childNodes)) {
    const block =
      child.nodeType === 1 &&
      ((child as Element).matches(BLOCK_TAGS) || (child as Element).querySelector(BLOCK_TAGS))
    if (block) {
      flush()
      const text = blockMarkdown(child as Element, inList)
      if (text) parts.push(text)
    } else {
      run ??= element.ownerDocument.createElement('span')
      run.append(child.cloneNode(true))
    }
  }
  flush()
  return parts
    .reduce(
      (text, part) => text + (inList && /^(?:- |\d+\. )/.test(part) ? '\n' : '\n\n') + part,
      ''
    )
    .trim()
}

const raw = (document: Document, text: string) => {
  const element = document.createElement('ace-raw')
  element.textContent = text
  return element
}

/** Formulas carry their LaTeX; the drawn copies beside it are dropped. */
function replaceFormulas(root: Element): void {
  for (const formula of Array.from(root.querySelectorAll(`[data-xpm-copy-root], ${LATEX}`))) {
    if (!root.contains(formula)) continue
    const own = formula.getAttribute('data-xpm-latex')
    const latex = (
      own ??
      Array.from(formula.querySelectorAll(LATEX))
        // The parts drawn inside a formula repeat its LaTeX in pieces.
        .filter(part => !part.parentElement?.closest(LATEX))
        .map(part => part.getAttribute('data-xpm-latex') ?? '')
        .join(' ')
    ).trim()
    if (!latex) continue
    const alone =
      formula.getAttribute('data-xpm-math-type') === 'block' &&
      formula.parentElement?.textContent?.trim() === formula.textContent?.trim()
    formula.replaceWith(raw(root.ownerDocument, alone ? `\n$$${latex}$$\n` : `$${latex}$`))
  }
}

function replaceCitations(root: Element, sources: SourceList): void {
  for (const citation of Array.from(root.querySelectorAll(CITATION))) {
    const indexes = Array.from(citation.querySelectorAll('a[href]'), link =>
      sources.add(link.getAttribute('href'), link.getAttribute('aria-label') ?? link.textContent)
    ).filter((index): index is number => index !== null)
    citation.replaceWith(
      raw(
        root.ownerDocument,
        [...new Set(indexes)].map(index => `${CITE_OPEN}${index}${CITE_CLOSE}`).join('')
      )
    )
  }
}

/** One reply's text with its citation positions. The live page is not changed. */
export function replyMarkdown(
  reply: Element,
  sources: SourceList
): Pick<ChatMessage, 'content' | 'citationSpans'> {
  const clone = reply.cloneNode(true) as Element
  // Citations hold buttons, so they are read before the chrome is removed.
  replaceCitations(clone, sources)
  replaceFormulas(clone)
  clone.querySelectorAll(CHROME).forEach(element => element.remove())
  const marked = blockChildren(clone).trim()

  let content = ''
  let last = 0
  const citationSpans: NonNullable<ChatMessage['citationSpans']> = []
  for (const match of marked.matchAll(/(?:\uE100\d+\uE101)+/g)) {
    content += marked.slice(last, match.index)
    last = match.index + match[0].length
    citationSpans.push({
      start: content.length,
      end: content.length,
      referenceIndexes: (match[0].match(/\d+/g) ?? []).map(Number)
    })
  }
  content += marked.slice(last)
  return { content, ...(citationSpans.length ? { citationSpans } : {}) }
}
