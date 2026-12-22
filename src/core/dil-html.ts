/**
 * HTML rendering of ChatGPT Intelligent UI replies ("DIL") with working controls.
 *
 * The HTML export draws a reply with this module, and the small script inside the
 * exported file uses the same module to draw it again when a control changes.
 * Expressions run in the bounded evaluator of `dil-expression.ts`; the reply's
 * code is never given to the browser. Every value is escaped or checked before it
 * enters markup: colours and lengths against patterns, URLs against https.
 *
 * Component and attribute names are reverse-engineered from real replies and
 * undocumented. An unknown lowercase tag is drawn as a plain container; anything
 * else unknown throws `DilError`, and callers show the static rendering instead.
 */
import {
  Builtin,
  Closure,
  DilError,
  Env,
  createGlobalEnv,
  parseDilExpression,
  truthy,
  type Value
} from './dil-expression'
import { DilScope, formatNumber, type Atom } from './dil-scope'
import type { DilImageResolver } from './dil-images'
import type { DilDocument, ElementNode, MarkupNode } from './dil-markup'
import { renderDilSvg } from './dil-svg'
import { iconSvg } from './dil-icons'
import { escapeHtml } from './dom-utils'
import { renderMarkdownBody, type MarkdownHooks } from './markdown-html'
import { sanitizeReferenceUrl } from './message-references'

export type DilState = Record<string, Value>

export interface DilHtmlOptions {
  hooks: MarkdownHooks
  images: DilImageResolver
  /** Number and address of a cited source, or null when it is not listed. */
  cite(id: string): { number: number; url?: string } | null
  /** Offered by the page to the reply's controls, such as opening a link. */
  openUrl?(url: string): void
  /** Markdown already converted, reused while a control is moved. */
  cache?: Map<string, string>
}

/** A control's action: evaluated only when the reader uses the control. */
export interface DilHandler {
  source: string
  env: Env
}

export interface DilHtml {
  html: string
  handlers: DilHandler[]
}

const TOKEN = /\uE000(\d+)\uE001/g

/** Colour words of ChatGPT's design tokens, mapped to the page's own colours. */
const COLOR_WORDS: Record<string, string> = {
  primary: 'var(--text)',
  default: 'var(--text)',
  secondary: 'var(--muted)',
  tertiary: 'var(--faint)',
  subtle: 'var(--faint)',
  muted: 'var(--muted)',
  info: 'var(--blue)',
  blue: 'var(--blue)',
  accent: 'var(--blue)',
  success: 'var(--green)',
  green: 'var(--green)',
  warning: 'var(--amber)',
  caution: 'var(--amber)',
  orange: 'var(--amber)',
  yellow: 'var(--amber)',
  danger: 'var(--red)',
  error: 'var(--red)',
  red: 'var(--red)',
  discovery: 'var(--violet)',
  purple: 'var(--violet)',
  violet: 'var(--violet)',
  white: '#fff',
  black: '#000'
}

const TONES: Record<string, string> = {
  info: 'blue',
  blue: 'blue',
  accent: 'blue',
  primary: 'blue',
  success: 'green',
  green: 'green',
  warning: 'amber',
  caution: 'amber',
  orange: 'amber',
  yellow: 'amber',
  danger: 'red',
  error: 'red',
  red: 'red',
  discovery: 'violet',
  purple: 'violet',
  violet: 'violet'
}

const RADII: Record<string, string> = {
  none: '0',
  xs: '4px',
  sm: '6px',
  md: '8px',
  lg: '10px',
  xl: '14px',
  '2xl': '18px',
  '3xl': '22px',
  full: '999px'
}

const TEXT_SIZES: Record<string, string> = {
  '3xs': '10px',
  '2xs': '11px',
  xs: '12px',
  sm: '13px',
  md: '15px',
  lg: '17px',
  xl: '20px',
  '2xl': '24px',
  '3xl': '28px',
  '4xl': '34px',
  '5xl': '40px'
}

const ALIGN: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  stretch: 'stretch',
  baseline: 'baseline'
}
const JUSTIFY: Record<string, string> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  between: 'space-between',
  around: 'space-around',
  evenly: 'space-evenly'
}

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i
const COLOR_FUNCTION = /^(?:rgb|hsl)a?\([\d\s.,%/]{1,60}\)$/i

function cssColor(value: string): string | null {
  const text = value.trim()
  const word = text.toLowerCase()
  if (Object.hasOwn(COLOR_WORDS, word)) return COLOR_WORDS[word]
  return HEX.test(text) || COLOR_FUNCTION.test(text) ? text : null
}

/** Perceived brightness (0–1) of an opaque hex colour, or null. */
function brightness(color: string): number | null {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color)?.[1]
  if (!hex) return null
  const full = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255)
  return 0.299 * r + 0.587 * g + 0.114 * b
}

/** A CSS length; bare numbers count `unit` pixels. */
function cssLength(value: Value, unit = 1): string | null {
  if (typeof value === 'number' && Number.isFinite(value))
    return `${Math.max(0, Math.min(2000, value * unit))}px`
  if (typeof value !== 'string') return null
  const text = value.trim()
  if (/^\d{1,4}(?:\.\d+)?$/.test(text)) return cssLength(Number(text), unit)
  return /^\d{1,4}(?:\.\d+)?(?:px|%|rem|em)$/.test(text) ? text : null
}

/** Components that sit inside a line of text. */
const INLINE = new Set([
  'badge',
  'Cite',
  'icon',
  'favicon',
  'math',
  'label',
  'span',
  'strong',
  'b',
  'em',
  'i',
  'code',
  'br',
  'wbr',
  'img',
  'spacer',
  'button'
])

const TABLE_GROUPS = new Set(['thead', 'tbody', 'tfoot'])

class HtmlRenderer extends DilScope {
  readonly handlers: DilHandler[] = []

  constructor(
    globals: Env,
    private readonly options: DilHtmlOptions
  ) {
    super(globals)
  }

  private isInline(node: ElementNode, env: Env): boolean {
    if (node.name === 'math') return !truthy(this.attr(node, 'block', env))
    if (node.name === 'button') return !truthy(this.attr(node, 'block', env))
    // A bare coloured box is a legend swatch.
    if (node.name === 'box') return this.isSwatch(node)
    return INLINE.has(node.name)
  }

  private isSwatch(node: ElementNode): boolean {
    return !node.children.some(child => child.k !== 'text' || child.s.trim())
  }

  private styles(entries: Array<[string, string | null | undefined]>): string {
    const css = entries
      .filter((entry): entry is [string, string] => Boolean(entry[1]))
      .map(([name, value]) => `${name}:${value}`)
      .join(';')
    return css ? ` style="${escapeHtml(css)}"` : ''
  }

  private color(node: ElementNode, name: string, env: Env): string | null {
    return cssColor(this.attrText(node, name, env))
  }

  private tone(node: ElementNode, env: Env): string {
    const value = this.attrText(node, 'color', env).toLowerCase()
    return Object.hasOwn(TONES, value) ? ` tone-${TONES[value]}` : ''
  }

  private sizeOf(node: ElementNode, env: Env): string | null {
    const value = this.attrText(node, 'size', env)
    return Object.hasOwn(TEXT_SIZES, value) ? TEXT_SIZES[value] : null
  }

  /** Layout attributes shared by boxes, rows, cards and grid items. */
  private layout(node: ElementNode, env: Env): Array<[string, string | null | undefined]> {
    const size = cssLength(this.attr(node, 'size', env))
    const flex = this.attr(node, 'flex', env)
    const background = this.color(node, 'background', env)
    const light = background ? brightness(background) : null
    const align = this.attrText(node, 'align', env)
    const justify = this.attrText(node, 'justify', env)
    const radius = this.attrText(node, 'radius', env)
    const padding = this.attr(node, 'padding', env)
    const sides =
      padding && typeof padding === 'object' && !Array.isArray(padding)
        ? (['y', 'x'] as const).map(side => cssLength(this.ev.getProperty(padding, side), 4) ?? '0')
        : null
    return [
      ['width', size ?? cssLength(this.attr(node, 'width', env))],
      ['height', size ?? cssLength(this.attr(node, 'height', env))],
      ['min-width', cssLength(this.attr(node, 'minWidth', env))],
      ['max-width', cssLength(this.attr(node, 'maxWidth', env))],
      ['flex', typeof flex === 'number' && flex >= 0 && flex <= 100 ? `${flex} 1 0` : null],
      ['flex-shrink', size ? '0' : null],
      ['gap', cssLength(this.attr(node, 'gap', env), 4)],
      ['padding', sides ? sides.join(' ') : cssLength(padding, 4)],
      ['align-items', Object.hasOwn(ALIGN, align) ? ALIGN[align] : null],
      ['justify-content', Object.hasOwn(JUSTIFY, justify) ? JUSTIFY[justify] : null],
      ['border-radius', Object.hasOwn(RADII, radius) ? RADII[radius] : cssLength(radius || null)],
      ['background', background],
      // Text keeps its contrast on a fixed background in light and dark pages.
      ['color', light === null ? null : light > 0.55 ? '#1f2328' : '#fff'],
      ['border', truthy(this.attr(node, 'border', env)) ? '1px solid var(--line)' : null]
    ]
  }

  private handler(node: ElementNode, name: string, env: Env): string {
    const attr = node.attrs.get(name)
    if (attr?.k !== 'handler') return ''
    return ` data-act="${this.handlers.push({ source: attr.source, env }) - 1}"`
  }

  /** Markdown with components inside, as HTML. */
  content(children: MarkupNode[], env: Env, verbatim = false): string {
    const parts: Array<{ html: string; inline: boolean }> = []
    let text = ''
    for (const atom of this.expand(children, env, verbatim)) {
      if (atom.t !== 'el') {
        text += atom.s
        continue
      }
      const inline = this.isInline(atom.node, atom.env)
      const html = this.element(atom.node, atom.env)
      if (atom.node.name === 'Cite') text = text.replace(/[ \t]+$/, '')
      const token = `\uE000${parts.push({ html, inline }) - 1}\uE001`
      if (inline) text += token
      else {
        // A block starts and ends its own line; a table row must stay whole.
        const line = text.slice(text.lastIndexOf('\n') + 1)
        text = /^\s*\|/.test(line) ? text + token : `${text.trimEnd()}\n\n${token}\n\n`
      }
    }
    if (!text.trim()) return ''
    let html = this.options.cache?.get(text)
    if (html === undefined) {
      html = renderMarkdownBody(text, this.options.hooks)
      this.options.cache?.set(text, html)
    }
    const isBlock = (body: string) =>
      Array.from(body.matchAll(TOKEN)).some(match => !parts[Number(match[1])]?.inline)
    return html
      .replace(/<p>((?:(?!<\/p>)[\s\S])*)<\/p>/g, (match, body: string) =>
        !isBlock(body)
          ? match
          : /^\s*\uE000\d+\uE001\s*$/.test(body)
            ? body
            : `<div class="p">${body}</div>`
      )
      .replace(TOKEN, (_match, index: string) => parts[Number(index)]?.html ?? '')
  }

  /** Content of a one-line component, without the paragraph around it. */
  private phrase(node: ElementNode, env: Env): string {
    const html = this.content(node.children, env).trim()
    const single = /^<p>((?:(?!<\/?p>)[\s\S])*)<\/p>$/.exec(html)
    return single ? single[1] : html
  }

  /** Children of a row: each component and each run of text is one item. */
  private items(children: MarkupNode[], env: Env): string {
    let html = ''
    let run: MarkupNode[] = []
    let runEnv = env
    const flush = () => {
      const text = this.phrase({ k: 'el', name: 'span', attrs: new Map(), children: run }, runEnv)
      if (text.trim()) html += `<span class="ui-item">${text}</span>`
      run = []
    }
    for (const atom of this.expand(children, env)) {
      if (atom.t !== 'el') {
        // Expanded text is final: later passes must not look for braces in it.
        run.push({ k: 'text', s: atom.s, bol: false })
        continue
      }
      if (atom.node.name === 'Cite' && run.length) {
        run.push(atom.node)
        runEnv = atom.env
        continue
      }
      flush()
      html += this.element(atom.node, atom.env)
    }
    flush()
    return html
  }

  element(node: ElementNode, env: Env): string {
    const styles = (extra: Array<[string, string | null | undefined]> = []) =>
      this.styles([...this.layout(node, env), ...extra])
    const textStyle = () =>
      this.styles([
        ['font-size', this.sizeOf(node, env)],
        ['color', this.color(node, 'color', env)],
        ['font-weight', this.weight(node, env)],
        ['text-align', this.textAlign(node, env)]
      ])
    switch (node.name) {
      case 'row':
        return `<div class="ui-row"${styles()}>${this.items(node.children, env)}</div>`
      case 'card':
        return `<div class="ui-card"${styles()}>${this.content(node.children, env)}</div>`
      case 'grid': {
        const columns = Number(this.attrText(node, 'columns', env))
        const count = Number.isInteger(columns) && columns >= 1 && columns <= 6 ? columns : 1
        return `<div class="ui-grid"${styles([['--columns', String(count)]])}>${this.items(node.children, env)}</div>`
      }
      case 'title':
        return `<div class="ui-title"${textStyle()}>${this.phrase(node, env)}</div>`
      case 'caption':
        return `<div class="ui-caption"${textStyle()}>${this.phrase(node, env)}</div>`
      case 'text':
        return `<div class="ui-text"${textStyle()}>${this.content(node.children, env)}</div>`
      case 'label':
      case 'span':
        return `<span class="ui-label"${textStyle()}>${this.phrase(node, env)}</span>`
      case 'badge':
        return `<span class="ui-badge${this.tone(node, env)}">${this.phrase(node, env)}</span>`
      case 'strong':
      case 'b':
        return `<strong>${this.phrase(node, env)}</strong>`
      case 'em':
      case 'i':
        return `<em>${this.phrase(node, env)}</em>`
      case 'code':
        return `<code>${this.phrase(node, env)}</code>`
      case 'br':
        return '<br>'
      case 'wbr':
      case 'img':
      case 'favicon':
        return ''
      case 'spacer':
        return '<span class="ui-spacer"></span>'
      case 'divider':
      case 'hr':
        return '<hr class="ui-divider">'
      case 'icon':
        return `<span class="ui-icon-box"${this.styles([
          ['font-size', this.sizeOf(node, env)],
          ['color', this.color(node, 'color', env)]
        ])}>${iconSvg(this.attrText(node, 'name', env))}</span>`
      case 'Cite':
        return this.citation(node, env)
      case 'math': {
        const source = node.attrs.has('value')
          ? this.attrText(node, 'value', env)
          : this.plainText(node.children, env)
        const display = truthy(this.attr(node, 'block', env))
        return source.trim() ? this.options.hooks.latex(source.trim(), display) : ''
      }
      case 'AsyncImage': {
        const image = this.options.images.forComponent(
          this.attrText(node, 'query', env),
          node.imageIndex
        )
        if (!image) return ''
        const width = cssLength(this.attr(node, 'maxWidth', env))
        return `<img class="ui-image" src="${escapeHtml(image.url)}" alt="${escapeHtml(image.title)}" loading="lazy" referrerpolicy="no-referrer"${this.styles([['max-width', width]])}>`
      }
      case 'svg':
        return `<div class="ui-svg">${renderDilSvg(node, env, {
          ev: this.ev,
          expand: (children, scope) => this.expand(children, scope),
          attr: (el, name, scope) => this.attr(el, name, scope)
        })}</div>`
      case 'table':
        return this.table(node, env)
      case 'list':
        return this.list(node, env)
      case 'button':
        return this.button(node, env)
      case 'slider':
        return this.slider(node, env)
      case 'segmented-control':
      case 'select':
        return this.choice(node, env)
      case 'checkbox':
      case 'switch':
      case 'toggle':
        return this.toggle(node, env)
      case 'input':
      case 'text-field':
      case 'text-input':
        return this.input(node, env)
    }
    if (/^[A-Z]/.test(node.name)) throw new DilError('Unknown component')
    if (node.name === 'box' && this.isSwatch(node))
      return `<span class="ui-swatch"${styles()}></span>`
    const direction = this.attrText(node, 'direction', env)
    if (direction === 'row')
      return `<div class="ui-row"${styles()}>${this.items(node.children, env)}</div>`
    // box, grid-item and unknown lowercase tags. A box of a fixed size, or one that
    // places its content, has no padding of its own.
    const placed = ['size', 'align', 'justify'].some(name => node.attrs.has(name))
    const kind = placed ? ' placed' : node.attrs.has('gap') ? ' stack' : ''
    return `<div class="ui-box${kind}"${styles()}>${this.content(node.children, env)}</div>`
  }

  private weight(node: ElementNode, env: Env): string | null {
    const value = this.attrText(node, 'weight', env)
    return /^(?:bold|semibold|medium|normal|[1-9]00)$/.test(value)
      ? ({ semibold: '600', medium: '500' }[value] ?? value)
      : null
  }

  private textAlign(node: ElementNode, env: Env): string | null {
    const value = this.attrText(node, 'textAlign', env) || this.attrText(node, 'align', env)
    return ['start', 'center', 'end', 'left', 'right'].includes(value) ? value : null
  }

  private plainText(children: MarkupNode[], env: Env): string {
    return this.expand(children, env)
      .map((atom: Atom) => (atom.t === 'el' ? '' : atom.s))
      .join('')
  }

  private citation(node: ElementNode, env: Env): string {
    const refs = this.attr(node, node.attrs.has('refs') ? 'refs' : 'ref', env)
    const seen = new Set<number>()
    let html = ''
    for (const id of Array.isArray(refs) ? refs.slice(0, 50) : [refs]) {
      const source = typeof id === 'string' ? this.options.cite(id) : null
      if (!source || seen.has(source.number)) continue
      seen.add(source.number)
      html += source.url
        ? `<sup class="cite"><a href="${escapeHtml(source.url)}">${source.number}</a></sup>`
        : `<sup class="cite">${source.number}</sup>`
    }
    return html
  }

  private list(node: ElementNode, env: Env): string {
    const numbered = /^(?:number|decimal|ordered)/.test(this.attrText(node, 'marker', env))
    const tag = numbered ? 'ol' : 'ul'
    let items = ''
    for (const atom of this.expand(node.children, env)) {
      if (atom.t !== 'el') {
        if (atom.s.trim()) items += `<li>${escapeHtml(atom.s.trim())}</li>`
        continue
      }
      const body =
        atom.node.name === 'list-item'
          ? this.content(atom.node.children, atom.env)
          : this.element(atom.node, atom.env)
      items += `<li>${body}</li>`
    }
    return `<${tag} class="ui-list">${items}</${tag}>`
  }

  private table(node: ElementNode, env: Env): string {
    let rows = ''
    let first = true
    const walk = (children: MarkupNode[], scope: Env) => {
      for (const atom of this.expand(children, scope)) {
        if (atom.t !== 'el') continue
        if (TABLE_GROUPS.has(atom.node.name)) {
          walk(atom.node.children, atom.env)
          continue
        }
        let cells = ''
        for (const cell of this.expand(atom.node.children, atom.env)) {
          if (cell.t !== 'el') continue
          const tag = first || cell.node.name === 'th' ? 'th' : 'td'
          const style = this.styles([['text-align', this.textAlign(cell.node, cell.env)]])
          cells += `<${tag}${style}>${this.phrase(cell.node, cell.env)}</${tag}>`
        }
        rows += `<tr>${cells}</tr>`
        first = false
      }
    }
    walk(node.children, env)
    return `<div class="table-scroll"><table class="ui-table"><tbody>${rows}</tbody></table></div>`
  }

  private button(node: ElementNode, env: Env): string {
    const label = this.phrase(node, env)
    const variant = this.attrText(node, 'variant', env)
    const kind = `ui-button${variant === 'solid' ? ' solid' : ''}${truthy(this.attr(node, 'block', env)) ? ' block' : ''}`
    const link = this.openedUrl(node, env)
    if (link)
      return `<a class="${kind}" href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer">${label}</a>`
    const disabled = truthy(this.attr(node, 'disabled', env)) ? ' disabled' : ''
    return `<button type="button" class="${kind}"${this.handler(node, 'onClick', env)}${disabled}>${label}</button>`
  }

  /** Address of a button that only opens a web page, which is a plain link here. */
  private openedUrl(node: ElementNode, env: Env): string | undefined {
    const handler = node.attrs.get('onClick')
    if (handler?.k !== 'handler') return undefined
    const target = /^\s*\(\s*\)\s*=>\s*\{?\s*GenUI\.openUrl\(([^;]*)\)\s*;?\s*\}?\s*$/.exec(
      handler.source
    )
    if (!target) return undefined
    try {
      return sanitizeReferenceUrl(this.ev.evaluate(parseDilExpression(target[1]), env))
    } catch (error) {
      if (error instanceof DilError) return undefined
      throw error
    }
  }

  private slider(node: ElementNode, env: Env): string {
    const number = (name: string): string => {
      const value = this.attr(node, name, env)
      const parsed = typeof value === 'number' ? value : Number(value ?? NaN)
      return Number.isFinite(parsed) ? ` ${name}="${formatNumber(parsed)}"` : ''
    }
    const label = this.attrText(node, 'label', env).trim()
    const input = `<input type="range" class="ui-slider"${number('min')}${number('max')}${number('step')}${number('value')}${this.handler(node, 'onChange', env)}${label ? ` aria-label="${escapeHtml(label)}"` : ''}>`
    return label
      ? `<div class="ui-field"><span class="ui-field-label">${escapeHtml(label)}</span><output>${escapeHtml(this.attrText(node, 'value', env))}</output>${input}</div>`
      : input
  }

  private choice(node: ElementNode, env: Env): string {
    const selected = this.attr(node, 'value', env)
    const options = this.attr(node, 'options', env)
    const act = this.handler(node, 'onChange', env)
    const buttons = (Array.isArray(options) ? options.slice(0, 60) : []).map(option => {
      const isRecord = option && typeof option === 'object' && !Array.isArray(option)
      const value = isRecord ? this.ev.getProperty(option, 'value') : option
      const label = (isRecord ? this.ev.getProperty(option, 'label') : option) ?? value
      return `<button type="button" aria-pressed="${value === selected}"${act} data-value="${escapeHtml(JSON.stringify(value ?? null))}">${escapeHtml(this.valueText(label))}</button>`
    })
    return `<div class="ui-segments" role="group">${buttons.join('')}</div>`
  }

  private toggle(node: ElementNode, env: Env): string {
    const checked = truthy(this.attr(node, 'checked', env) ?? this.attr(node, 'value', env))
    const label = this.attrText(node, 'label', env)
    return `<label class="ui-toggle"><input type="checkbox"${checked ? ' checked' : ''}${this.handler(node, 'onChange', env)}>${label ? escapeHtml(label) : ''}${this.phrase(node, env)}</label>`
  }

  private input(node: ElementNode, env: Env): string {
    const number = this.attrText(node, 'type', env) === 'number'
    return `<input class="ui-input" type="${number ? 'number' : 'text'}" value="${escapeHtml(this.attrText(node, 'value', env))}" placeholder="${escapeHtml(this.attrText(node, 'placeholder', env))}"${this.handler(node, 'onChange', env)}>`
  }
}

/**
 * Draw a parsed reply for `state`. `setState` receives changes made by the
 * reply's own setters while a handler runs; drawing itself never calls it.
 */
export function renderDilHtml(
  document: DilDocument,
  state: DilState,
  options: DilHtmlOptions,
  setState: (name: string, value: Value) => void = () => {}
): DilHtml {
  const globals = new Env(createGlobalEnv())
  const renderer = new HtmlRenderer(globals, options)
  let drawing = true
  globals.define(
    'GenUI',
    new Builtin(
      'GenUI',
      null,
      new Map([
        [
          'openUrl',
          new Builtin('openUrl', ([value]) => {
            const url = sanitizeReferenceUrl(value)
            if (drawing || !url) throw new DilError('Link not opened')
            options.openUrl?.(url)
            return undefined
          })
        ]
      ])
    )
  )
  for (const declaration of document.declarations) {
    renderer.userNames.add(declaration.name)
    const init = renderer.ev.evaluate(declaration.init, globals)
    if (declaration.k === 'const') {
      globals.define(declaration.name, init)
      continue
    }
    const { name, setter } = declaration
    if (!Object.hasOwn(state, name)) state[name] = init
    globals.define(name, state[name])
    if (!setter) continue
    globals.define(
      setter,
      new Builtin(setter, ([value], ev) => {
        if (drawing) throw new DilError('State changed while drawing')
        const next = value instanceof Closure ? ev.call(value, [state[name]]) : value
        setState(name, next)
        return undefined
      })
    )
  }
  const html = renderer.content(document.children, globals, true)
  drawing = false
  return { html, handlers: renderer.handlers }
}
