/**
 * Parser for ChatGPT Intelligent UI markup ("DIL"): Markdown mixed with
 * JSX-like components, Svelte-like `{#if}`/`{#each}` blocks, `{@body …}`
 * declarations and `{expr}` interpolations. Reverse-engineered from one real
 * reply; see `dil-render.ts`.
 *
 * Markdown regions that are never interpreted: code fences, code spans,
 * `\[…\]`, `\(…\)`, `$$…$$` and `$…$` math. Outside components, a `{…}` that
 * does not parse stays literal text, and only known component names start a
 * component. Inside components the markup is strict: anything malformed throws.
 */
import {
  DilError,
  decodeJsEscapes,
  matchBrace,
  parseDilExpression,
  type Expr
} from './dil-expression'
import { isMarkdownHtmlTag } from './static-chatgpt-ui'

export type AttrValue =
  | { k: 'str'; v: string }
  | { k: 'expr'; e: Expr }
  | { k: 'bool' }
  /** Event handlers: kept as inert source; parsing a reply never evaluates them. */
  | { k: 'handler'; source: string }

export interface ElementNode {
  k: 'el'
  name: string
  attrs: Map<string, AttrValue>
  children: MarkupNode[]
  /** Document order among `AsyncImage` tags. */
  imageIndex?: number
}

export type MarkupNode =
  /** `bol`: the text starts at the beginning of a source line. */
  | { k: 'text'; s: string; bol: boolean }
  /** Required interpolation (inside a component). */
  | { k: 'expr'; e: Expr }
  /** Optional top-level interpolation: rendered only if it evaluates cleanly. */
  | { k: 'oexpr'; source: string; e: Expr }
  | ElementNode
  | { k: 'if'; branches: Array<{ test: Expr | null; children: MarkupNode[] }> }
  | { k: 'each'; list: Expr; item: string; index: string | null; children: MarkupNode[] }

export type Declaration =
  | { k: 'state'; name: string; setter: string | null; init: Expr }
  | { k: 'const'; name: string; init: Expr }

export interface DilDocument {
  children: MarkupNode[]
  declarations: Declaration[]
}

/** Component names that start a component outside other components. */
export const DIL_COMPONENTS = new Set([
  'grid',
  'grid-item',
  'card',
  'box',
  'row',
  'caption',
  'title',
  'label',
  'spacer',
  'divider',
  'slider',
  'svg',
  'math',
  'badge',
  'button',
  'icon',
  'segmented-control',
  'text',
  'favicon',
  'table',
  'table-row',
  'table-cell',
  'list',
  'list-item',
  'checkbox'
])

const VOID_ELEMENTS = new Set(['br', 'hr', 'img', 'wbr'])
const MAX_ELEMENT_DEPTH = 48
const MAX_NODES = 20_000
/** Longest `{…}` the parser scans for a matching brace. */
const EXPRESSION_SCAN = 20_000

type Frame =
  | { k: 'root'; children: MarkupNode[] }
  | { k: 'el'; node: ElementNode; children: MarkupNode[] }
  | { k: 'if'; node: Extract<MarkupNode, { k: 'if' }>; children: MarkupNode[] }
  | { k: 'each'; node: Extract<MarkupNode, { k: 'each' }>; children: MarkupNode[] }

class MarkupParser {
  private i = 0
  private text = ''
  private textStart = 0
  private nodes = 0
  private images = 0
  private readonly stack: Frame[]
  private readonly root: Frame & { k: 'root' }
  readonly declarations: Declaration[] = []

  constructor(private readonly src: string) {
    this.root = { k: 'root', children: [] }
    this.stack = [this.root]
  }

  private get top(): Frame {
    return this.stack[this.stack.length - 1]
  }
  private get inComponent(): boolean {
    return this.stack.some(frame => frame.k === 'el')
  }
  private get inBlock(): boolean {
    return this.stack.some(frame => frame.k === 'if' || frame.k === 'each')
  }

  private push(node: MarkupNode): void {
    if (++this.nodes > MAX_NODES) throw new DilError('Too many nodes')
    this.flushText()
    this.top.children.push(node)
  }

  private add(text: string): void {
    if (!this.text) this.textStart = this.i
    this.text += text
  }

  private flushText(): void {
    if (!this.text) return
    const bol = this.textStart === 0 || this.src[this.textStart - 1] === '\n'
    this.top.children.push({ k: 'text', s: this.text, bol })
    this.text = ''
  }

  /** Whether only spaces/tabs precede `i` on its line (in the source). */
  private atLineStart(pos: number, maxIndent = Infinity): boolean {
    let j = pos - 1
    let indent = 0
    while (j >= 0 && (this.src[j] === ' ' || this.src[j] === '\t')) {
      j--
      indent++
    }
    return (j < 0 || this.src[j] === '\n') && indent <= maxIndent
  }

  /**
   * Length of the rest of the line after a control tag or declaration that
   * occupies its whole line (so the line can be dropped), else -1. Its
   * indentation is removed from the text buffer.
   */
  private wholeLine(start: number, end: number): number {
    if (!this.atLineStart(start)) return -1
    const rest = /^[ \t]*(?:\r?\n|$)/.exec(this.src.slice(end, end + 256))
    if (!rest) return -1
    this.text = this.text.replace(/[ \t]*$/, '')
    return rest[0].length
  }

  parse(): DilDocument {
    const src = this.src
    while (this.i < src.length) {
      const c = src[this.i]
      if ((c === '`' || c === '~') && this.atLineStart(this.i) && this.fence()) continue
      if (c === '`' && this.codeSpan()) continue
      if (c === '\\') {
        const next = src[this.i + 1]
        if ((next === '[' || next === '(') && this.math(next === '[' ? '\\]' : '\\)', 2)) continue
        this.add(src.slice(this.i, this.i + 2))
        this.i += 2
        continue
      }
      if (c === '$' && this.dollarMath()) continue
      if (c === '{' && this.brace()) continue
      if (c === '<' && this.tag()) continue
      this.add(c)
      this.i++
    }
    this.flushText()
    if (this.stack.length !== 1) throw new DilError('Unclosed element or block')
    return { children: this.root.children, declarations: this.declarations }
  }

  private fence(): boolean {
    const src = this.src
    const open = /^(`{3,}|~{3,})[^\n]*/.exec(src.slice(this.i, this.i + 1000))
    if (!open || (open[1][0] === '`' && open[0].slice(open[1].length).includes('`'))) return false
    const marker = open[1]
    let lineStart = src.indexOf('\n', this.i)
    let end = src.length
    while (lineStart >= 0) {
      const lineEnd = src.indexOf('\n', lineStart + 1)
      const line = src.slice(lineStart + 1, lineEnd < 0 ? src.length : lineEnd)
      const close = /^[ \t]*(`{3,}|~{3,})[ \t]*$/.exec(line)
      if (close && close[1][0] === marker[0] && close[1].length >= marker.length) {
        end = lineEnd < 0 ? src.length : lineEnd
        break
      }
      lineStart = lineEnd
    }
    this.add(src.slice(this.i, end))
    this.i = end
    return true
  }

  private codeSpan(): boolean {
    const src = this.src
    let n = 0
    while (src[this.i + n] === '`') n++
    const run = '`'.repeat(n)
    let j = this.i + n
    for (;;) {
      const k = src.indexOf(run, j)
      if (k < 0) break
      const between = src.slice(this.i + n, k)
      if (/\n[ \t]*\n/.test(between)) break
      if (src[k + n] !== '`') {
        this.add(src.slice(this.i, k + n))
        this.i = k + n
        return true
      }
      j = k
      while (src[j] === '`') j++
    }
    // Unmatched backticks are literal.
    this.add(run)
    this.i += n
    return true
  }

  private math(close: string, openLength: number): boolean {
    const end = this.src.indexOf(close, this.i + openLength)
    if (end < 0) return false
    this.add(this.src.slice(this.i, end + close.length))
    this.i = end + close.length
    return true
  }

  private dollarMath(): boolean {
    const src = this.src
    if (src[this.i + 1] === '$') return this.math('$$', 2)
    // Pandoc rule: `$x$` needs no space inside and no digit right after.
    const next = src[this.i + 1] ?? ''
    if (!next || /[\s{$]/.test(next) || src[this.i - 1] === '\\') return false
    const lineEnd = src.indexOf('\n', this.i)
    const limit = lineEnd < 0 ? src.length : lineEnd
    for (let j = this.i + 1; j < limit; j++) {
      if (src[j] === '\\') {
        j++
        continue
      }
      if (src[j] !== '$') continue
      if (/\s/.test(src[j - 1]) || /\d/.test(src[j + 1] ?? '')) return false
      this.add(src.slice(this.i, j + 1))
      this.i = j + 1
      return true
    }
    return false
  }

  private brace(): boolean {
    const src = this.src
    const start = this.i
    const end = matchBrace(src, start, Math.min(src.length, start + EXPRESSION_SCAN))
    if (end < 0) {
      if (this.inComponent) throw new DilError('Unbalanced brace')
      return false
    }
    const inner = src.slice(start + 1, end - 1)
    const head = inner.trimStart()
    if (head.startsWith('@body')) {
      if (this.inBlock) throw new DilError('Declaration inside a block')
      this.declaration(head.slice(5))
      this.i = end + Math.max(0, this.wholeLine(start, end))
      return true
    }
    if (head.startsWith('@')) throw new DilError('Unsupported directive')
    const control = /^(#if|#each|:else\s+if|:else|\/if|\/each)(?=\s|$)([\s\S]*)$/.exec(head)
    if (control) {
      const rest = this.wholeLine(start, end)
      this.control(control[1].replace(/\s+/g, ' '), control[2])
      this.i = end + Math.max(0, rest)
      return true
    }
    if (/^[#:/]/.test(head)) {
      if (this.inComponent) throw new DilError('Unsupported block')
      return false
    }
    if (this.inComponent) {
      this.push({ k: 'expr', e: parseDilExpression(inner) })
      this.i = end
      return true
    }
    // Outside components braces are often LaTeX or prose. Interpolate only
    // when the content is an expression; evaluation decides later.
    try {
      this.push({ k: 'oexpr', source: src.slice(start, end), e: parseDilExpression(inner) })
    } catch (error) {
      if (!(error instanceof DilError)) throw error
      return false
    }
    this.i = end
    return true
  }

  private declaration(body: string): void {
    const m =
      /^\s*(?:const|let)\s+(?:\[\s*([A-Za-z_$][\w$]*)\s*(?:,\s*([A-Za-z_$][\w$]*)\s*)?\]|([A-Za-z_$][\w$]*))\s*=([\s\S]*?);?\s*$/.exec(
        body
      )
    if (!m) throw new DilError('Unsupported declaration')
    const init = parseDilExpression(m[4])
    if (m[3]) {
      this.declarations.push({ k: 'const', name: m[3], init })
      return
    }
    const isUseState =
      init.t === 'call' &&
      init.args.length <= 1 &&
      init.callee.t === 'mem' &&
      init.callee.prop === 'useState' &&
      init.callee.obj.t === 'id' &&
      init.callee.obj.name === 'DIL'
    if (!isUseState || init.t !== 'call') throw new DilError('Unsupported destructuring')
    this.declarations.push({
      k: 'state',
      name: m[1],
      setter: m[2] ?? null,
      init: init.args[0] ?? { t: 'lit', v: undefined }
    })
  }

  private control(kind: string, rest: string): void {
    if (kind === '#if') {
      const node: Extract<MarkupNode, { k: 'if' }> = {
        k: 'if',
        branches: [{ test: parseDilExpression(rest), children: [] }]
      }
      this.push(node)
      this.stack.push({ k: 'if', node, children: node.branches[0].children })
      return
    }
    if (kind === '#each') {
      const m = /^\s*([\s\S]+)\s+as\s+([A-Za-z_$][\w$]*)\s*(?:,\s*([A-Za-z_$][\w$]*)\s*)?$/.exec(
        rest
      )
      if (!m) throw new DilError('Unsupported each')
      const node: Extract<MarkupNode, { k: 'each' }> = {
        k: 'each',
        list: parseDilExpression(m[1]),
        item: m[2],
        index: m[3] ?? null,
        children: []
      }
      this.push(node)
      this.stack.push({ k: 'each', node, children: node.children })
      return
    }
    this.flushText()
    const frame = this.top
    if (kind === ':else if' || kind === ':else') {
      if (frame.k !== 'if') throw new DilError('Misplaced else')
      const branches = frame.node.branches
      if (branches[branches.length - 1].test === null) throw new DilError('Else after else')
      const branch = { test: kind === ':else' ? null : parseDilExpression(rest), children: [] }
      if (kind === ':else' && rest.trim()) throw new DilError('Bad else')
      branches.push(branch)
      this.stack[this.stack.length - 1] = { k: 'if', node: frame.node, children: branch.children }
      return
    }
    if (rest.trim()) throw new DilError('Bad block close')
    if ((kind === '/if' && frame.k !== 'if') || (kind === '/each' && frame.k !== 'each'))
      throw new DilError('Mismatched block close')
    this.stack.pop()
  }

  private tag(): boolean {
    const src = this.src
    const m = /^<(\/?)([A-Za-z][\w.-]*)(?=[\s/>])/.exec(src.slice(this.i, this.i + 200))
    if (!m) return false
    const [, slash, name] = m
    const pascal = /^[A-Z]/.test(name)
    const known = DIL_COMPONENTS.has(name) || pascal
    if (!this.inComponent && !known) {
      if (isMarkdownHtmlTag(name)) return false
      // Unknown component markup at the start of a line cannot be rendered.
      if (this.atLineStart(this.i, 3)) throw new DilError('Unknown component')
      return false
    }
    if (slash) {
      const close = /^<\/[A-Za-z][\w.-]*\s*>/.exec(src.slice(this.i, this.i + 200))
      const frame = this.top
      if (!close || frame.k !== 'el' || frame.node.name !== name)
        throw new DilError('Mismatched closing tag')
      this.flushText()
      this.stack.pop()
      this.i += close[0].length
      return true
    }
    this.i += m[0].length
    const node: ElementNode = { k: 'el', name, attrs: new Map(), children: [] }
    if (name === 'AsyncImage') node.imageIndex = this.images++
    const selfClosing = this.attributes(node)
    this.push(node)
    if (selfClosing || VOID_ELEMENTS.has(name)) return true
    if (this.stack.filter(frame => frame.k === 'el').length >= MAX_ELEMENT_DEPTH)
      throw new DilError('Too deep')
    this.stack.push({ k: 'el', node, children: node.children })
    return true
  }

  /** Parse attributes up to `>` or `/>`; returns whether the tag self-closes. */
  private attributes(node: ElementNode): boolean {
    const src = this.src
    for (;;) {
      while (/\s/.test(src[this.i] ?? '')) this.i++
      if (src.startsWith('/>', this.i)) {
        this.i += 2
        return true
      }
      if (src[this.i] === '>') {
        this.i++
        return false
      }
      const nameMatch = /^[A-Za-z_][\w:.-]*/.exec(src.slice(this.i, this.i + 100))
      if (!nameMatch) throw new DilError('Bad attribute')
      const name = nameMatch[0]
      if (node.attrs.has(name)) throw new DilError('Duplicate attribute')
      this.i += name.length
      while (/[ \t]/.test(src[this.i] ?? '')) this.i++
      if (src[this.i] !== '=') {
        node.attrs.set(name, { k: 'bool' })
        continue
      }
      this.i++
      while (/\s/.test(src[this.i] ?? '')) this.i++
      const q = src[this.i]
      if (q === '"' || q === "'") {
        let j = this.i + 1
        while (j < src.length && src[j] !== q) {
          if (src[j] === '\\') j++
          j++
        }
        if (j >= src.length) throw new DilError('Unclosed attribute')
        node.attrs.set(name, { k: 'str', v: decodeJsEscapes(src.slice(this.i + 1, j)) })
        this.i = j + 1
      } else if (q === '{') {
        const end = matchBrace(src, this.i, Math.min(src.length, this.i + EXPRESSION_SCAN))
        if (end < 0) throw new DilError('Unclosed attribute expression')
        const inner = src.slice(this.i + 1, end - 1)
        if (/^on[A-Z]/.test(name)) node.attrs.set(name, { k: 'handler', source: inner })
        else if (inner.trimStart().startsWith('...')) throw new DilError('Spread attribute')
        else node.attrs.set(name, { k: 'expr', e: parseDilExpression(inner) })
        this.i = end
      } else {
        // HTML-style unquoted value: `align=start`, `gap=0`. A self-closing
        // slash right after it belongs to the tag, not to the value.
        const bare = /^[^\s"'`=<>{}]+/.exec(src.slice(this.i, this.i + 200))?.[0] ?? ''
        const value = src[this.i + bare.length] === '>' ? bare.replace(/\/$/, '') : bare
        if (!value) throw new DilError('Bad attribute value')
        node.attrs.set(name, { k: 'str', v: value })
        this.i += value.length
      }
    }
  }
}

/** Parse a whole reply. Throws `DilError` when it cannot be rendered statically. */
export function parseDilMarkup(source: string): DilDocument {
  return new MarkupParser(source).parse()
}
