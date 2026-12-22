/**
 * Static Markdown rendering of ChatGPT Intelligent UI replies ("DIL").
 *
 * The format is undocumented and reverse-engineered from ONE real reply. Such a
 * reply keeps its source in `content.parts[0]`: Markdown mixed with JSX-like
 * components (`<card>`, `<row>`, `<slider>`, `<svg>`, `<AsyncImage>` …),
 * Svelte-like `{#if}`/`{#each}` blocks, `{@body const …}` declarations
 * (`DIL.useState` for interactive state) and `{expr}` interpolations. ChatGPT
 * also stores a lossy plain-text rendering (`model_dil_v2.fallbackMarkdown`)
 * which loses charts, computed values and slider positions.
 *
 * `renderDilMarkdown` evaluates the markup once with the state the reply was
 * left in (`metadata.view_state.root`, else the declared initial value) and
 * returns plain Markdown the export pipeline already handles: SVG charts as
 * one-line ```svg fences, math as `\(…\)`/`\[…\]`, images as remote Markdown
 * images. Interactive controls become one descriptive line.
 *
 * It returns null, so callers keep their previous behaviour, for anything it
 * cannot render faithfully: unknown PascalCase components, unknown component
 * tags at the start of a top-level line, unsupported syntax, an evaluation
 * error, or an exceeded budget. It never runs provider code
 * (`model_dil_v2.code` is never read) and never uses `eval`/`Function`.
 */
import {
  DilError,
  Env,
  Evaluator,
  Opaque,
  createGlobalEnv,
  expressionIdentifiers,
  truthy,
  parseDilExpression,
  type Expr,
  type Value
} from './dil-expression'
import { createDilImageResolver, markdownImage, type DilImageResolver } from './dil-images'
import { sanitizeReferenceUrl } from './message-references'
import { parseDilMarkup, type ElementNode, type MarkupNode } from './dil-markup'
import { renderDilSvg, type SvgAtom } from './dil-svg'
import { readPath } from './provider-payload'

/** Source characters accepted for rendering. */
const MAX_SOURCE = 256_000
/** Markdown characters a render may produce. */
const MAX_OUTPUT = 1_000_000

type Atom = SvgAtom
/** `group`: an inline row or container, set apart from its neighbours with ` · `. */
type Out = { inline: boolean; text: string; group?: boolean }

const PLACEHOLDER = /\uE000(\d+)\uE001/g
const STANDALONE_PLACEHOLDER = /^\uE000(\d+)\uE001$/

const ICONS: Record<string, string> = {
  'arrow-up': '↑',
  'arrow-down': '↓',
  'arrow-left': '←',
  'arrow-right': '→',
  'arrow-up-down': '↕',
  'arrow-down-up': '↕',
  'arrow-left-right': '↔',
  'arrow-right-left': '↔',
  'arrow-up-right': '↗',
  'arrow-down-right': '↘',
  check: '✓'
}

const NAMED_COLORS: Record<string, string> = {
  red: '🔴',
  danger: '🔴',
  error: '🔴',
  orange: '🟠',
  yellow: '🟡',
  warning: '🟡',
  green: '🟢',
  success: '🟢',
  blue: '🔵',
  info: '🔵',
  purple: '🟣',
  violet: '🟣',
  brown: '🟤',
  black: '⚫',
  white: '⚪',
  gray: '⚪',
  grey: '⚪'
}

/** The coloured circle emoji closest in hue to a CSS colour. */
export function colorEmoji(color: string): string | null {
  const value = color.trim().toLowerCase()
  if (Object.hasOwn(NAMED_COLORS, value)) return NAMED_COLORS[value]
  if (value === 'currentcolor') return '⚫'
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value)?.[1]
  if (!hex) return null
  const full = hex.length === 3 ? [...hex].map(c => c + c).join('') : hex
  const [r, g, b] = [0, 2, 4].map(i => parseInt(full.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1))
  if (s < 0.25 || l > 0.92 || l < 0.12) return l >= 0.45 ? '⚪' : '⚫'
  let h: number
  if (max === r) h = ((g - b) / d) % 6
  else if (max === g) h = (b - r) / d + 2
  else h = (r - g) / d + 4
  h = (h * 60 + 360) % 360
  if (h >= 10 && h < 45 && l < 0.4) return '🟤'
  if (h < 15 || h >= 330) return '🔴'
  if (h < 45) return '🟠'
  if (h < 70) return '🟡'
  if (h < 170) return '🟢'
  if (h < 260) return '🔵'
  return '🟣'
}

function formatNumber(n: number): string {
  if (!Number.isFinite(n)) throw new DilError('Non-finite number')
  return String(n)
}

/** Remove the common indentation of lines after the first; trim the first line. */
function dedent(text: string): string {
  const lines = text.split('\n')
  let indent = Infinity
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue
    indent = Math.min(indent, /^[ \t]*/.exec(lines[i])![0].length)
  }
  return lines
    .map((line, i) => {
      if (i === 0) return line.trimStart()
      if (!line.trim()) return ''
      return Number.isFinite(indent) ? line.slice(indent) : line
    })
    .join('\n')
}

/** Smallest indentation of the lines (after a newline) of a child list's text. */
function childIndent(nodes: MarkupNode[]): number {
  let indent = Infinity
  for (const node of nodes) {
    if (node.k !== 'text') continue
    const lines = node.s.split('\n')
    for (let i = node.bol ? 0 : 1; i < lines.length; i++) {
      // A line holding only indentation before a tag or block counts too.
      const isLast = i === lines.length - 1
      if (!lines[i].trim() && !isLast) continue
      if (!lines[i].trim() && isLast && node === nodes[nodes.length - 1]) continue
      indent = Math.min(indent, /^[ \t]*/.exec(lines[i])![0].length)
    }
  }
  return Number.isFinite(indent) ? indent : 0
}

function removeIndent(text: string, indent: number, bol: boolean): string {
  const pattern = new RegExp(`${bol ? '(^|\\n)' : '(\\n)'}[ \\t]{0,${indent}}`, 'g')
  return text.replace(pattern, '$1')
}

/** Collapse runs of blank lines outside code fences. */
function collapseBlankLines(text: string): string {
  const out: string[] = []
  let fence = ''
  for (const line of text.split('\n')) {
    const marker = /^[ \t]*(`{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      if (!fence) fence = marker
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = ''
    }
    if (!fence && !line.trim() && out.length && !out[out.length - 1].trim()) continue
    out.push(fence ? line : line.replace(/[ \t]+$/, ''))
  }
  return out.join('\n').trim()
}

/** Tag names of table parts, in ChatGPT's spelling and in plain HTML's. */
const TABLE_ROWS = new Set(['table-row', 'tr'])
const TABLE_CELLS = new Set(['table-cell', 'td', 'th'])
const TABLE_GROUPS = new Set(['thead', 'tbody', 'tfoot'])

/** Whether a component's own text holds several blank-line separated paragraphs. */
function hasParagraphs(children: MarkupNode[]): boolean {
  const text = children.map(child => (child.k === 'text' ? child.s : '\uE000')).join('')
  return /\S[ \t]*\n[ \t]*\n\s*\S/.test(text)
}

/**
 * Marker for a `<Cite refs={[…]}/>`: the same private-use delimiters ChatGPT
 * puts around citations in ordinary replies, so one resolver handles both.
 */
export function dilCitationMarker(refs: string[]): string {
  return `\uE200${['dilcite', ...refs].join('\uE202')}\uE201`
}

const IMAGE_LINE = /^!\[[^\]]*\]\([^)\s]+\)$/

/**
 * One layout-table cell from rendered blocks, or null when a block cannot sit
 * in a Markdown table cell (a fence, display math, a list, a nested table…).
 */
function tableCell(text: string): string | null {
  const parts = text.split(/\n{2,}/).filter(part => part.trim())
  for (const part of parts) {
    if (
      part.includes('\n') ||
      /^\s*(?:```|~~~|\\\[|#{1,6}\s|>|\||[-*+]\s|\d+[.)]\s|-{3,}\s*$)/.test(part)
    )
      return null
  }
  return parts.map(part => part.trim().replace(/\|/g, '\\|')).join('<br>')
}

/**
 * A header-less Markdown table. The exporters draw a table whose header cells
 * are all empty as a borderless layout grid, so cards sit side by side as
 * they do in ChatGPT; a plain Markdown viewer shows an ordinary table.
 */
function layoutTable(rows: string[][]): string {
  const columns = Math.max(...rows.map(row => row.length))
  const line = (cells: string[]) =>
    `| ${Array.from({ length: columns }, (_, i) => cells[i] ?? '').join(' | ')} |`
  return [line([]), `|${' --- |'.repeat(columns)}`, ...rows.map(line)].join('\n')
}

class Renderer {
  readonly ev = new Evaluator()
  readonly globals: Env
  /** Names declared by the reply (state and constants). */
  readonly userNames = new Set<string>()
  private outputSize = 0
  /** Columns of the innermost enclosing grid (1 outside a grid). */
  private gridColumns = 1

  constructor(
    private readonly images: DilImageResolver,
    globals: Env
  ) {
    this.globals = globals
  }

  private count(text: string): string {
    this.outputSize += text.length
    if (this.outputSize > MAX_OUTPUT) throw new DilError('Output too large')
    return text
  }

  /** Text of an interpolated value; JSX renders booleans and null as nothing. */
  valueText(v: Value): string {
    if (typeof v === 'string') return this.ev.str(v)
    if (typeof v === 'number') return formatNumber(v)
    if (v === true || v === false || v === null || v === undefined) return ''
    if (Array.isArray(v)) {
      let out = ''
      for (const item of v) out = this.ev.str(out + this.valueText(item))
      return out
    }
    throw new DilError('Value cannot be rendered')
  }

  attr(node: ElementNode, name: string, env: Env): Value {
    const raw = node.attrs.get(name)
    if (!raw || raw.k === 'handler') return undefined
    if (raw.k === 'bool') return true
    if (raw.k === 'str') return raw.v
    const v = this.ev.evaluate(raw.e, env)
    if (v instanceof Opaque) throw new DilError('Opaque value')
    return v
  }

  private attrText(node: ElementNode, name: string, env: Env): string {
    const v = this.attr(node, name, env)
    if (typeof v === 'string') return v
    if (typeof v === 'number') return formatNumber(v)
    return ''
  }

  /**
   * Evaluate blocks and interpolations into a flat list. Inside components the
   * text of each child list is dedented on its own (a `{#if}` body is indented
   * deeper than its siblings); top-level text is kept verbatim.
   */
  expand(children: MarkupNode[], env: Env, verbatim = false): Atom[] {
    const atoms: Atom[] = []
    const walk = (nodes: MarkupNode[], scope: Env) => {
      const indent = verbatim ? 0 : childIndent(nodes)
      for (const node of nodes) {
        switch (node.k) {
          case 'text':
            atoms.push({ t: 'raw', s: indent ? removeIndent(node.s, indent, node.bol) : node.s })
            break
          case 'expr':
            atoms.push({ t: 'val', s: this.valueText(this.ev.evaluate(node.e, scope)) })
            break
          case 'oexpr':
            atoms.push(this.optionalExpression(node.source, node.e, scope))
            break
          case 'el':
            atoms.push({ t: 'el', node, env: scope })
            break
          case 'if': {
            const branch = node.branches.find(
              b => b.test === null || truthy(this.ev.evaluate(b.test, scope))
            )
            if (branch) walk(branch.children, scope)
            break
          }
          case 'each': {
            const list = this.ev.evaluate(node.list, scope)
            if (!Array.isArray(list)) throw new DilError('each needs an array')
            this.userNames.add(node.item)
            if (node.index) this.userNames.add(node.index)
            list.forEach((item, i) => {
              const inner = new Env(scope)
              inner.define(node.item, item)
              if (node.index) inner.define(node.index, i)
              walk(node.children, inner)
            })
            break
          }
        }
        if (atoms.length > 100_000) throw new DilError('Too many atoms')
      }
    }
    walk(children, env)
    return atoms
  }

  /**
   * A `{…}` outside components is rendered only when it reads at least one
   * name the reply declared, uses no unknown names, and evaluates cleanly to
   * text or a finite number. Anything else (LaTeX, prose) stays literal.
   */
  private optionalExpression(source: string, e: Expr, env: Env): Atom {
    const names = [...expressionIdentifiers(e)]
    const usesDeclared = names.some(name => this.userNames.has(name))
    if (!usesDeclared || !names.every(name => env.has(name))) return { t: 'raw', s: source }
    let v: Value
    try {
      v = this.ev.evaluate(e, env)
    } catch (error) {
      if (!(error instanceof DilError) || /budget|too long|depth/i.test(error.message)) throw error
      return { t: 'raw', s: source }
    }
    if (typeof v === 'string') return { t: 'val', s: v }
    if (typeof v === 'number' && Number.isFinite(v)) return { t: 'val', s: String(v) }
    return { t: 'raw', s: source }
  }

  // -------------------------------------------------------------------------
  // Component trees

  /** Children laid out as blocks separated by blank lines. */
  blocks(children: MarkupNode[], env: Env): string[] {
    const result: string[] = []
    let buffer = ''
    const subs: Array<{ text: string; element: boolean }> = []
    const flush = () => {
      if (!buffer.trim()) {
        buffer = ''
        subs.length = 0
        return
      }
      const lines = dedent(buffer).split('\n')
      const spaced: string[] = []
      for (const line of lines) {
        const standalone = STANDALONE_PLACEHOLDER.exec(line.trim())
        if (standalone && subs[Number(standalone[1])].element) {
          if (spaced.length && spaced[spaced.length - 1].trim()) spaced.push('')
          spaced.push(line.trim(), '')
        } else spaced.push(line)
      }
      const text = collapseBlankLines(
        spaced.join('\n').replace(PLACEHOLDER, (_m, i: string) => subs[Number(i)].text)
      )
      if (text) result.push(text)
      buffer = ''
      subs.length = 0
    }
    const placeholder = (text: string, element: boolean) => {
      subs.push({ text, element })
      buffer += `\uE000${subs.length - 1}\uE001`
    }
    for (const atom of this.expand(children, env)) {
      if (atom.t === 'raw') buffer += atom.s
      else if (atom.t === 'val') placeholder(atom.s, false)
      else if (atom.node.name === 'slider' && /\S[ \t]*\n?[ \t]*$/.test(buffer)) {
        // A slider directly under its label row reads as one line.
        const line = buffer.slice(buffer.trimEnd().lastIndexOf('\n') + 1)
        const label = line.replace(PLACEHOLDER, (_m, i: string) => subs[Number(i)].text)
        buffer = buffer.trimEnd()
        placeholder(this.count(` · ${this.slider(atom.node, atom.env, label)}`), false)
        buffer += '\n'
      } else {
        const out = this.element(atom.node, atom.env, false)
        if (!out.length) continue
        if (out.length === 1 && out[0].inline) placeholder(out[0].text, true)
        else {
          flush()
          for (const item of out) if (item.text) result.push(item.text)
        }
      }
    }
    flush()
    return result
  }

  /** Children laid out on one line; block-level children break out. */
  inline(children: MarkupNode[], env: Env): Out[] {
    const pieces: Out[] = []
    let text = ''
    const flush = () => {
      const t = text.replace(/\s+/g, ' ').trim()
      if (t) pieces.push({ inline: true, text: t })
      text = ''
    }
    for (const atom of this.expand(children, env)) {
      if (atom.t !== 'el') {
        text += atom.s
        continue
      }
      // Citations stay glued to the text they follow.
      if (atom.node.name === 'Cite') {
        text = text.replace(/\s+$/, '') + this.citation(atom.node, atom.env)
        continue
      }
      flush()
      // A column of paragraphs beside an icon or picture keeps its paragraphs.
      const column =
        (atom.node.name === 'box' || atom.node.name === 'grid-item') &&
        hasParagraphs(atom.node.children)
      pieces.push(...this.element(atom.node, atom.env, !column))
    }
    flush()
    const groups: Out[] = []
    let previousGroup = false
    for (const piece of pieces) {
      if (!piece.text) continue
      const last = groups[groups.length - 1]
      if (piece.inline && last?.inline)
        last.text += `${piece.group || previousGroup ? ' · ' : ' '}${piece.text}`
      else groups.push({ inline: piece.inline, text: piece.text })
      previousGroup = Boolean(piece.group)
    }
    if (groups.length === 1 && groups[0].inline) return [{ ...groups[0], group: true }]
    if (groups.length <= 1) return groups
    // A picture beside its caption: one layout-table row.
    if (groups.length <= 4 && groups.some(group => IMAGE_LINE.test(group.text))) {
      const cells = groups.map(group => tableCell(group.text))
      if (cells.every((cell): cell is string => cell !== null))
        return [{ inline: false, text: layoutTable([cells]) }]
    }
    return [{ inline: false, text: groups.map(group => group.text).join('\n\n') }]
  }

  private inlineText(node: ElementNode, env: Env): string {
    return this.inline(node.children, env)
      .map(piece => piece.text)
      .join(' ')
  }

  private hasContent(node: ElementNode): boolean {
    return node.children.some(child => child.k !== 'text' || child.s.trim())
  }

  element(node: ElementNode, env: Env, inRow: boolean): Out[] {
    const out = this.renderElement(node, env, inRow)
    for (const item of out) this.count(item.text)
    return out
  }

  private renderElement(node: ElementNode, env: Env, inRow: boolean): Out[] {
    const inline = (text: string): Out[] => (text ? [{ inline: true, text }] : [])
    const block = (text: string): Out[] => (text ? [{ inline: false, text }] : [])
    switch (node.name) {
      case 'row':
        return this.inline(node.children, env)
      case 'title':
      case 'badge':
      case 'strong':
      case 'b': {
        const text = this.inlineText(node, env)
        return inline(text ? `**${text}**` : '')
      }
      case 'em':
      case 'i': {
        const text = this.inlineText(node, env)
        return inline(text ? `*${text}*` : '')
      }
      case 'code': {
        const text = this.inlineText(node, env).replace(/`/g, '')
        return inline(text ? `\`${text}\`` : '')
      }
      case 'caption':
      case 'label':
      case 'span':
        return inline(this.inlineText(node, env))
      case 'text':
        return inRow || !hasParagraphs(node.children)
          ? inline(this.inlineText(node, env))
          : block(this.blocks(node.children, env).join('\n\n'))
      case 'Cite':
        return inline(this.citation(node, env))
      case 'button':
        return inline(this.linkButton(node, env))
      case 'table':
        return block(this.table(node, env))
      case 'favicon':
      case 'spacer':
      case 'br':
      case 'wbr':
      case 'img':
        return []
      case 'divider':
      case 'hr':
        // A subtle rule only separates items that already stand apart as blocks.
        return this.attrText(node, 'color', env) === 'subtle' ? [] : block('---')
      case 'icon':
        return inline(ICONS[this.attrText(node, 'name', env)] ?? '')
      case 'slider':
        return inline(this.slider(node, env))
      case 'segmented-control':
        return inline(this.segmented(node, env))
      case 'math': {
        const value = node.attrs.has('value')
          ? this.attrText(node, 'value', env)
          : this.inlineText(node, env)
        if (!value.trim()) return []
        return truthy(this.attr(node, 'block', env))
          ? block(`\\[\n${value.trim()}\n\\]`)
          : inline(`\\(${value.replace(/\s*\n\s*/g, ' ').trim()}\\)`)
      }
      case 'AsyncImage': {
        const image = this.images.forComponent(this.attrText(node, 'query', env), node.imageIndex)
        return block(image ? markdownImage(image, this.imageWidth(node, env)) : '')
      }
      case 'svg': {
        const svg = renderDilSvg(node, env, {
          ev: this.ev,
          expand: (children, scope) => this.expand(children, scope),
          attr: (el, name, scope) => this.attr(el, name, scope)
        })
        return block(`\`\`\`svg\n${svg}\n\`\`\``)
      }
    }
    if (/^[A-Z]/.test(node.name)) throw new DilError('Unknown component')
    if (node.name === 'box' && !this.hasContent(node)) {
      const color = this.attrText(node, 'background', env)
      return inline(colorEmoji(color) ?? '')
    }
    // Containers (card, box, grid, grid-item) and unknown lowercase tags.
    if (inRow) return this.inline(node.children, env)
    if (node.name !== 'grid') return block(this.blocks(node.children, env).join('\n\n'))
    const outer = this.gridColumns
    const columns = Number(this.attrText(node, 'columns', env))
    this.gridColumns = Number.isInteger(columns) && columns >= 1 && columns <= 6 ? columns : 1
    try {
      return block(this.grid(node, env))
    } finally {
      this.gridColumns = outer
    }
  }

  /**
   * A multi-column grid of short cells becomes a layout table (cells side by
   * side, as ChatGPT draws them). Anything else is stacked as before.
   */
  private grid(node: ElementNode, env: Env): string {
    const atoms = this.expand(node.children, env)
    const items = atoms.filter(atom => atom.t === 'el')
    const onlyItems = atoms.every(atom => atom.t === 'el' || !atom.s.trim())
    if (this.gridColumns < 2 || items.length < 2 || !onlyItems)
      return this.blocks(node.children, env).join('\n\n')
    const texts: string[] = []
    for (const atom of items) {
      if (atom.t !== 'el') continue
      const text = this.element(atom.node, atom.env, false)
        .map(item => item.text)
        .filter(Boolean)
        .join('\n\n')
      if (text) texts.push(text)
    }
    const cells = texts.map(tableCell)
    if (texts.length < 2 || !cells.every((cell): cell is string => cell !== null))
      return texts.join('\n\n')
    const rows: string[][] = []
    for (let i = 0; i < cells.length; i += this.gridColumns)
      rows.push(cells.slice(i, i + this.gridColumns))
    return layoutTable(rows)
  }

  /** A component table as a Markdown table; its first row is the header. */
  private table(node: ElementNode, env: Env): string {
    const rows: Array<{ cells: string[]; align: string[] }> = []
    const walk = (children: MarkupNode[], scope: Env) => {
      for (const atom of this.expand(children, scope)) {
        if (atom.t !== 'el') {
          if (atom.s.trim()) throw new DilError('Text outside a table cell')
          continue
        }
        if (TABLE_GROUPS.has(atom.node.name)) {
          walk(atom.node.children, atom.env)
          continue
        }
        if (!TABLE_ROWS.has(atom.node.name)) throw new DilError('Unsupported table content')
        const row = { cells: [] as string[], align: [] as string[] }
        for (const cell of this.expand(atom.node.children, atom.env)) {
          if (cell.t !== 'el') {
            if (cell.s.trim()) throw new DilError('Text outside a table cell')
            continue
          }
          if (!TABLE_CELLS.has(cell.node.name)) throw new DilError('Unsupported table content')
          const text = tableCell(
            this.inline(cell.node.children, cell.env)
              .map(piece => piece.text)
              .join('\n\n')
          )
          if (text === null) throw new DilError('Unsupported table cell')
          row.cells.push(text)
          row.align.push(this.attrText(cell.node, 'align', cell.env))
        }
        if (row.cells.length) rows.push(row)
      }
    }
    walk(node.children, env)
    if (!rows.length) return ''
    const columns = Math.max(...rows.map(row => row.cells.length))
    const indexes = Array.from({ length: columns }, (_, i) => i)
    const line = (cells: string[]) => `| ${indexes.map(i => cells[i] ?? '').join(' | ')} |`
    const rules = indexes.map(i => {
      // The body decides: a header often leaves its alignment to the column.
      const align = rows.findLast(row => row.align[i])?.align[i]
      return align === 'center' ? ':---:' : align === 'right' || align === 'end' ? '---:' : '---'
    })
    return [line(rows[0].cells), line(rules), ...rows.slice(1).map(row => line(row.cells))].join(
      '\n'
    )
  }

  private citation(node: ElementNode, env: Env): string {
    const refs = this.attr(node, 'refs', env)
    const ids = (Array.isArray(refs) ? refs : [refs]).filter(
      (ref): ref is string => typeof ref === 'string' && /^[\w-]{1,80}$/.test(ref)
    )
    return ids.length ? dilCitationMarker(ids.slice(0, 50)) : ''
  }

  /** A button that opens a web page is a link; any other button does nothing here. */
  private linkButton(node: ElementNode, env: Env): string {
    const handler = node.attrs.get('onClick')
    if (handler?.k !== 'handler') return ''
    const target = /^\s*\(\s*\)\s*=>\s*\{?\s*GenUI\.openUrl\(([\s\S]*)\)\s*;?\s*\}?\s*$/.exec(
      handler.source
    )
    if (!target) return ''
    let value: Value
    try {
      value = this.ev.evaluate(parseDilExpression(target[1]), env)
    } catch (error) {
      if (error instanceof DilError) return ''
      throw error
    }
    const url = sanitizeReferenceUrl(value)
    const label = this.inlineText(node, env).replace(/[[\]]/g, '')
    return url && label
      ? `[${label}](${url.replace(/[()]/g, c => (c === '(' ? '%28' : '%29'))})`
      : ''
  }

  /**
   * Width to show an image at in HTML/PDF. ChatGPT draws these inside a frame:
   * an explicit `maxWidth="76px"` is a small thumbnail, and an image in an
   * N-column grid takes one column. Without a hint it would fill the page.
   */
  private imageWidth(node: ElementNode, env: Env): number | undefined {
    const hint = this.attrText(node, 'maxWidth', env).trim()
    const percent = /^(\d{1,3})%$/.exec(hint)
    if (percent) return Math.min(680, Math.max(Math.round(6.8 * Number(percent[1])), 120))
    const explicit = /^(\d{1,4})(?:px)?$/.exec(hint)
    if (explicit) return Math.min(680, Math.max(Number(explicit[1]) * 2, 120))
    return this.gridColumns > 1 ? Math.round(680 / this.gridColumns) : 480
  }

  /**
   * One descriptive line for a slider. Under a label row that already shows
   * the current value (`label`), only the range is added.
   */
  private slider(node: ElementNode, env: Env, label?: string): string {
    const name = this.attrText(node, 'label', env).trim()
    const value = this.attrText(node, 'value', env)
    const min = this.attrText(node, 'min', env)
    const max = this.attrText(node, 'max', env)
    const step = this.attrText(node, 'step', env)
    const range = [min && max ? `${min}–${max}` : '', step ? `step ${step}` : ''].filter(Boolean)
    if (label !== undefined) {
      const shown =
        value &&
        new RegExp(`(^|[^\\d.])${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\d.])`).test(
          label
        )
      const parts = [!shown && value ? `at ${value}` : '', ...range].filter(Boolean)
      return `*slider${parts.length ? ` ${parts.join(', ')}` : ''}*`
    }
    const head = `${name || 'Slider'}${value ? `: ${value}` : ''}`
    const details = [min && max ? `range ${min}–${max}` : '', step ? `step ${step}` : ''].filter(
      Boolean
    )
    return `*${head}${details.length ? ` (${details.join(', ')})` : ''}*`
  }

  private segmented(node: ElementNode, env: Env): string {
    const selected = this.attr(node, 'value', env)
    const options = this.attr(node, 'options', env)
    const items: string[] = []
    if (Array.isArray(options)) {
      for (const option of options.slice(0, 50)) {
        let label: Value = option
        let value: Value = option
        if (option && typeof option === 'object' && !Array.isArray(option)) {
          label = this.ev.getProperty(option, 'label')
          value = this.ev.getProperty(option, 'value')
        }
        const text = this.valueText(label ?? value).trim()
        if (!text) continue
        items.push(value === selected ? `**[${text}]**` : text)
      }
    }
    if (!items.length && (typeof selected === 'string' || typeof selected === 'number'))
      items.push(`**[${this.valueText(selected)}]**`)
    return items.join(' · ')
  }

  // -------------------------------------------------------------------------
  // Top level: Markdown text stays byte for byte; components are replaced.

  document(children: MarkupNode[]): string {
    const atoms = this.expand(children, this.globals, true)
    let out = ''
    let pendingBreak = false
    let eatNewline = false
    const appendRaw = (raw: string) => {
      let text = raw
      if (eatNewline) {
        text = text.replace(/^[ \t]*\r?\n/, '')
        eatNewline = false
      }
      if (pendingBreak && text) {
        if (!text.startsWith('\n')) text = `\n\n${text.replace(/^[ \t]+/, '')}`
        else if (!/^\n[ \t]*\n/.test(text)) text = `\n${text}`
        pendingBreak = false
      }
      out += text
    }
    for (let i = 0; i < atoms.length; i++) {
      const atom = atoms[i]
      if (atom.t !== 'el') {
        appendRaw(atom.s)
        continue
      }
      const rendered = this.element(atom.node, atom.env, false)
      const next = atoms[i + 1]
      const lineStart = !out.replace(/[ \t]+$/, '') || /\n[ \t]*$/.test(out)
      const lineEnd = !next || (next.t !== 'el' && /^[ \t]*(?:\r?\n|$)/.test(next.s))
      const text = rendered.map(item => item.text).join('\n\n')
      const isBlock = rendered.some(item => !item.inline)
      if (!text) {
        if (lineStart && lineEnd) {
          out = out.replace(/[ \t]+$/, '')
          eatNewline = true
        }
        continue
      }
      if (isBlock || (lineStart && lineEnd)) {
        out = out.replace(/[ \t]+$/, '')
        if (out && !out.endsWith('\n\n')) out += out.endsWith('\n') ? '\n' : '\n\n'
        out += text
        pendingBreak = true
        eatNewline = false
      } else {
        pendingBreak = false
        out += text
      }
    }
    return this.count(out).trim()
  }
}

function declare(
  renderer: Renderer,
  metadata: unknown,
  declarations: ReturnType<typeof parseDilMarkup>['declarations']
): void {
  const viewState = readPath(metadata, 'view_state', 'root')
  const env = renderer.globals
  for (const declaration of declarations) {
    const init = renderer.ev.evaluate(declaration.init, env)
    renderer.userNames.add(declaration.name)
    if (declaration.k === 'const') {
      env.define(declaration.name, init)
      continue
    }
    let value: Value = init
    const saved =
      viewState && typeof viewState === 'object' && Object.hasOwn(viewState, declaration.name)
        ? (viewState as Record<string, unknown>)[declaration.name]
        : undefined
    if (
      (typeof init === 'number' || typeof init === 'string' || typeof init === 'boolean') &&
      typeof saved === typeof init &&
      (typeof saved !== 'number' || Number.isFinite(saved))
    )
      value = saved as Value
    env.define(declaration.name, value)
    if (declaration.setter) env.define(declaration.setter, new Opaque('setter'))
  }
}

export type DilRenderResult = { markdown: string } | { markdown: null; reason: string }

/**
 * Render an Intelligent UI reply to Markdown. On failure `reason` names the
 * failed invariant only; it never contains reply content.
 */
export function renderDilMarkdownDetailed(source: string, metadata: unknown): DilRenderResult {
  if (typeof source !== 'string' || !source.trim())
    return { markdown: null, reason: 'Empty source' }
  if (source.length > MAX_SOURCE) return { markdown: null, reason: 'Source too large' }
  // The renderer uses these private-use characters as internal placeholders.
  if (/[\uE000\uE001]/.test(source)) return { markdown: null, reason: 'Reserved characters' }
  try {
    const doc = parseDilMarkup(source)
    const renderer = new Renderer(createDilImageResolver(metadata), new Env(createGlobalEnv()))
    declare(renderer, metadata, doc.declarations)
    const markdown = renderer.document(doc.children)
    return markdown ? { markdown } : { markdown: null, reason: 'Empty output' }
  } catch (error) {
    // Host errors (for example a stack overflow) also mean "cannot render".
    const reason =
      error instanceof DilError ? error.message : `Internal ${(error as Error)?.name || 'error'}`
    return { markdown: null, reason }
  }
}

/**
 * Render an Intelligent UI reply to Markdown, or null when it cannot be
 * rendered faithfully (callers then keep their previous behaviour).
 */
export function renderDilMarkdown(source: string, metadata: unknown): string | null {
  return renderDilMarkdownDetailed(source, metadata).markdown
}
