/**
 * A tiny, inert expression language for ChatGPT Intelligent UI markup ("DIL").
 *
 * The format is reverse-engineered from one real reply; it is not documented.
 * Expressions are JavaScript-like (arithmetic, comparisons, ternaries, template
 * literals, arrow functions, array/object literals, a few built-ins). This
 * module tokenizes, parses and evaluates them with its own tree walker:
 *
 *  - no `eval`, no `Function`, no dynamic import, and nothing from the provider's
 *    compiled code is ever read or run;
 *  - values are only primitives, plain arrays, null-prototype plain objects and
 *    closures/built-ins created here; host functions are never exposed as values
 *    and are never called with a caller-chosen `this`;
 *  - globals and methods are explicit allowlists; `constructor`, `__proto__`,
 *    `prototype` and every other property not listed are rejected;
 *  - every evaluation is bounded (steps, call depth, array and string length).
 *
 * Any failure throws `DilError`; callers treat that as "cannot render".
 */

export class DilError extends Error {}

export const DIL_LIMITS = {
  /** Evaluated expression nodes per render. */
  steps: 400_000,
  /** Nested closure calls. */
  callDepth: 48,
  /** Nesting while parsing one expression. */
  parseDepth: 64,
  arrayLength: 10_000,
  stringLength: 200_000,
  /** Characters of one expression source. */
  expressionLength: 20_000
}

// ---------------------------------------------------------------------------
// Tokens

type Token =
  | { k: 'num'; v: number }
  | { k: 'str'; v: string }
  | { k: 'tpl'; quasis: string[]; exprs: string[] }
  | { k: 'id'; v: string }
  | { k: 'p'; v: string }
  | { k: 'eof' }

const PUNCTUATORS = [
  '===',
  '!==',
  '...',
  '**',
  '=>',
  '==',
  '!=',
  '<=',
  '>=',
  '&&',
  '||',
  '??',
  '?.',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
  '!',
  '?',
  ':',
  ',',
  '.',
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  ';',
  '='
]

const ID_START = /[A-Za-z_$]/
const ID_PART = /[\w$]/
const NUMBER = /(?:0[xX][0-9a-fA-F]+|0[bB][01]+|(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)/y

/** Decode the escapes of a JS string literal body (quotes already removed). */
export function decodeJsEscapes(body: string): string {
  if (!body.includes('\\')) return body
  let out = ''
  for (let i = 0; i < body.length; i++) {
    const c = body[i]
    if (c !== '\\') {
      out += c
      continue
    }
    const n = body[++i]
    if (n === undefined) throw new DilError('Dangling escape')
    if (n === 'n') out += '\n'
    else if (n === 't') out += '\t'
    else if (n === 'r') out += '\r'
    else if (n === 'b') out += '\b'
    else if (n === 'f') out += '\f'
    else if (n === 'v') out += '\v'
    else if (n === '0' && !/\d/.test(body[i + 1] ?? '')) out += '\0'
    else if (n === '\n') continue
    else if (n === '\r') {
      if (body[i + 1] === '\n') i++
    } else if (n === 'x') {
      const hex = body.slice(i + 1, i + 3)
      if (!/^[0-9a-fA-F]{2}$/.test(hex)) throw new DilError('Bad escape')
      out += String.fromCharCode(parseInt(hex, 16))
      i += 2
    } else if (n === 'u') {
      let hex: string
      if (body[i + 1] === '{') {
        const end = body.indexOf('}', i + 2)
        hex = end < 0 ? '' : body.slice(i + 2, end)
        if (!/^[0-9a-fA-F]{1,6}$/.test(hex)) throw new DilError('Bad escape')
        i = end
      } else {
        hex = body.slice(i + 1, i + 5)
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) throw new DilError('Bad escape')
        i += 4
      }
      const code = parseInt(hex, 16)
      if (code > 0x10ffff) throw new DilError('Bad escape')
      out += String.fromCodePoint(code)
    } else out += n
  }
  return out
}

/**
 * Index just past the `}` matching the `{` at `start`, skipping strings,
 * template literals (with nested `${}`) and comments. -1 when unbalanced.
 */
export function matchBrace(source: string, start: number, limit = source.length): number {
  let depth = 0
  let i = start
  while (i < limit) {
    const c = source[i]
    if (c === '"' || c === "'") {
      i = skipQuoted(source, i, limit)
      if (i < 0) return -1
      continue
    }
    if (c === '`') {
      i = skipTemplate(source, i, limit)
      if (i < 0) return -1
      continue
    }
    if (c === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i)
      if (end < 0 || end >= limit) return -1
      i = end
      continue
    }
    if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2)
      if (end < 0 || end >= limit) return -1
      i = end + 2
      continue
    }
    if (c === '{') depth++
    else if (c === '}') {
      depth--
      if (depth === 0) return i + 1
    }
    i++
  }
  return -1
}

function skipQuoted(source: string, start: number, limit: number): number {
  const quote = source[start]
  for (let i = start + 1; i < limit; i++) {
    const c = source[i]
    if (c === '\\') i++
    else if (c === quote) return i + 1
    else if (c === '\n') return -1
  }
  return -1
}

function skipTemplate(source: string, start: number, limit: number): number {
  for (let i = start + 1; i < limit; i++) {
    const c = source[i]
    if (c === '\\') i++
    else if (c === '`') return i + 1
    else if (c === '$' && source[i + 1] === '{') {
      const end = matchBrace(source, i + 1, limit)
      if (end < 0) return -1
      i = end - 1
    }
  }
  return -1
}

function tokenize(source: string): Token[] {
  if (source.length > DIL_LIMITS.expressionLength) throw new DilError('Expression too long')
  const tokens: Token[] = []
  let i = 0
  while (i < source.length) {
    const c = source[i]
    if (/\s/.test(c)) {
      i++
      continue
    }
    if (c === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i)
      i = end < 0 ? source.length : end
      continue
    }
    if (c === '/' && source[i + 1] === '*') {
      const end = source.indexOf('*/', i + 2)
      if (end < 0) throw new DilError('Unclosed comment')
      i = end + 2
      continue
    }
    if (/\d/.test(c) || (c === '.' && /\d/.test(source[i + 1] ?? ''))) {
      NUMBER.lastIndex = i
      const m = NUMBER.exec(source)
      if (!m) throw new DilError('Bad number')
      const text = m[0]
      const v = /^0[bB]/.test(text) ? parseInt(text.slice(2), 2) : Number(text)
      if (!Number.isFinite(v)) throw new DilError('Bad number')
      if (ID_PART.test(source[i + text.length] ?? '')) throw new DilError('Bad number')
      tokens.push({ k: 'num', v })
      i += text.length
      continue
    }
    if (ID_START.test(c)) {
      let j = i + 1
      while (j < source.length && ID_PART.test(source[j])) j++
      tokens.push({ k: 'id', v: source.slice(i, j) })
      i = j
      continue
    }
    if (c === '"' || c === "'") {
      const end = skipQuoted(source, i, source.length)
      if (end < 0) throw new DilError('Unclosed string')
      tokens.push({ k: 'str', v: decodeJsEscapes(source.slice(i + 1, end - 1)) })
      i = end
      continue
    }
    if (c === '`') {
      const quasis: string[] = []
      const exprs: string[] = []
      let chunk = ''
      let j = i + 1
      for (;;) {
        if (j >= source.length) throw new DilError('Unclosed template')
        const d = source[j]
        if (d === '\\') {
          chunk += source.slice(j, j + 2)
          j += 2
        } else if (d === '`') {
          j++
          break
        } else if (d === '$' && source[j + 1] === '{') {
          const end = matchBrace(source, j + 1)
          if (end < 0) throw new DilError('Unclosed template expression')
          quasis.push(decodeJsEscapes(chunk))
          exprs.push(source.slice(j + 2, end - 1))
          chunk = ''
          j = end
        } else {
          chunk += d
          j++
        }
      }
      quasis.push(decodeJsEscapes(chunk))
      tokens.push({ k: 'tpl', quasis, exprs })
      i = j
      continue
    }
    const p = PUNCTUATORS.find(candidate => source.startsWith(candidate, i))
    if (!p) throw new DilError('Unexpected character')
    // `a?.5:1` is a conditional, not optional chaining.
    if (p === '?.' && /\d/.test(source[i + 2] ?? '')) {
      tokens.push({ k: 'p', v: '?' })
      i++
      continue
    }
    tokens.push({ k: 'p', v: p })
    i += p.length
  }
  tokens.push({ k: 'eof' })
  return tokens
}

// ---------------------------------------------------------------------------
// AST

/** A closure parameter: a name, or `[a, b]` / `{a, b}` destructuring of names. */
export type Param = string | { from: 'array' | 'object'; names: Array<string | null> }

export type Expr =
  | { t: 'lit'; v: number | string | boolean | null | undefined }
  | { t: 'tpl'; quasis: string[]; exprs: Expr[] }
  | { t: 'id'; name: string }
  | { t: 'arr'; items: Expr[] }
  /** `computed`: the key is an expression, as in `{ [name]: value }`. */
  | { t: 'obj'; props: Array<{ key: string; computed?: Expr; value: Expr }> }
  /** `...x`: only directly inside an array, an object or call arguments. */
  | { t: 'spread'; arg: Expr }
  | { t: 'mem'; obj: Expr; prop: Expr | string; optional: boolean }
  | { t: 'call'; callee: Expr; args: Expr[]; optional: boolean }
  | { t: 'un'; op: string; arg: Expr }
  | { t: 'bin'; op: string; left: Expr; right: Expr }
  | { t: 'cond'; test: Expr; then: Expr; else: Expr }
  | { t: 'fn'; params: Param[]; body: Expr | Stmt[] }

export type Stmt =
  | { t: 'let'; name: string; init: Expr }
  | { t: 'return'; arg: Expr | null }
  | { t: 'if'; test: Expr; then: Stmt[]; else: Stmt[] | null }
  | { t: 'expr'; e: Expr }

const BINARY: Record<string, number> = {
  '??': 1,
  '||': 1,
  '&&': 2,
  '==': 3,
  '!=': 3,
  '===': 3,
  '!==': 3,
  '<': 4,
  '>': 4,
  '<=': 4,
  '>=': 4,
  '+': 5,
  '-': 5,
  '*': 6,
  '/': 6,
  '%': 6,
  '**': 7
}

const RESERVED = new Set([
  'const',
  'let',
  'var',
  'return',
  'if',
  'else',
  'function',
  'new',
  'class',
  'this',
  'delete',
  'void',
  'in',
  'instanceof',
  'yield',
  'await',
  'async',
  'import',
  'export',
  'with',
  'while',
  'for',
  'do',
  'switch',
  'try',
  'throw',
  'super'
])

class Parser {
  private pos = 0
  constructor(
    private readonly tokens: Token[],
    private readonly depth: number
  ) {}

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)]
  }
  private isP(v: string, offset = 0): boolean {
    const t = this.peek(offset)
    return t.k === 'p' && t.v === v
  }
  private isId(v: string): boolean {
    const t = this.peek()
    return t.k === 'id' && t.v === v
  }
  private eat(v: string): boolean {
    if (!this.isP(v)) return false
    this.pos++
    return true
  }
  private expect(v: string): void {
    if (!this.eat(v)) throw new DilError(`Expected ${v}`)
  }
  private identifier(): string {
    const t = this.peek()
    if (t.k !== 'id' || RESERVED.has(t.v)) throw new DilError('Expected identifier')
    this.pos++
    return t.v
  }
  private nest<T>(run: () => T): T {
    if (++nesting.value > DIL_LIMITS.parseDepth) throw new DilError('Too deep')
    try {
      return run()
    } finally {
      nesting.value--
    }
  }

  end(): void {
    if (this.peek().k !== 'eof') throw new DilError('Unexpected token')
  }

  expression(): Expr {
    return this.nest(() => {
      const arrow = this.tryArrow()
      if (arrow) return arrow
      const test = this.binary(0)
      if (!this.eat('?')) return test
      const then = this.expression()
      this.expect(':')
      return { t: 'cond', test, then, else: this.expression() }
    })
  }

  private tryArrow(): Expr | null {
    let params: Param[] | null = null
    const t = this.peek()
    if (t.k === 'id' && !RESERVED.has(t.v) && this.isP('=>', 1)) {
      this.pos++
      params = [t.v]
    } else if (this.isP('(')) {
      // Find the matching `)` and check for `=>` after it.
      let depth = 0
      let j = this.pos
      for (; j < this.tokens.length; j++) {
        const tok = this.tokens[j]
        if (tok.k === 'eof') return null
        if (tok.k === 'p' && ['(', '[', '{'].includes(tok.v)) depth++
        if (tok.k === 'p' && [')', ']', '}'].includes(tok.v) && --depth === 0) break
      }
      const after = this.tokens[j + 1]
      if (!after || after.k !== 'p' || after.v !== '=>') return null
      this.pos++
      params = []
      while (!this.eat(')')) {
        params.push(this.parameter())
        if (!this.isP(')')) this.expect(',')
      }
    }
    if (!params) return null
    this.expect('=>')
    if (this.isP('{')) return { t: 'fn', params, body: this.block() }
    return { t: 'fn', params, body: this.expression() }
  }

  private parameter(): Param {
    const close = this.isP('[') ? ']' : this.isP('{') ? '}' : null
    if (!close) return this.identifier()
    this.pos++
    const names: Array<string | null> = []
    while (!this.eat(close)) {
      if (close === ']' && this.eat(',')) {
        names.push(null)
        continue
      }
      names.push(this.identifier())
      if (!this.isP(close)) this.expect(',')
    }
    return { from: close === ']' ? 'array' : 'object', names }
  }

  private spreadable(): Expr {
    return this.eat('...') ? { t: 'spread', arg: this.expression() } : this.expression()
  }

  private block(): Stmt[] {
    this.expect('{')
    const body: Stmt[] = []
    while (!this.eat('}')) {
      if (this.eat(';')) continue
      body.push(this.statement())
    }
    return body
  }

  private statement(): Stmt {
    return this.nest(() => {
      if (this.isId('const') || this.isId('let')) {
        this.pos++
        const name = this.identifier()
        this.expect('=')
        const init = this.expression()
        this.eat(';')
        return { t: 'let', name, init }
      }
      if (this.isId('return')) {
        this.pos++
        const arg = this.isP(';') || this.isP('}') ? null : this.expression()
        this.eat(';')
        return { t: 'return', arg }
      }
      if (this.isId('if')) {
        this.pos++
        this.expect('(')
        const test = this.expression()
        this.expect(')')
        const then = this.isP('{') ? this.block() : [this.statement()]
        let otherwise: Stmt[] | null = null
        if (this.isId('else')) {
          this.pos++
          otherwise = this.isP('{') ? this.block() : [this.statement()]
        }
        return { t: 'if', test, then, else: otherwise }
      }
      const e = this.expression()
      this.eat(';')
      return { t: 'expr', e }
    })
  }

  private binary(minPrecedence: number): Expr {
    let left = this.unary()
    for (;;) {
      const t = this.peek()
      if (t.k !== 'p' || !(t.v in BINARY)) return left
      const precedence = BINARY[t.v]
      if (precedence <= minPrecedence) return left
      this.pos++
      // `**` is right-associative.
      const right = this.nest(() => this.binary(t.v === '**' ? precedence - 1 : precedence))
      left = { t: 'bin', op: t.v, left, right }
    }
  }

  private unary(): Expr {
    const t = this.peek()
    if ((t.k === 'p' && ['!', '-', '+'].includes(t.v)) || (t.k === 'id' && t.v === 'typeof')) {
      this.pos++
      return this.nest(() => ({ t: 'un', op: t.v, arg: this.unary() }))
    }
    return this.postfix()
  }

  private postfix(): Expr {
    let e = this.primary()
    for (;;) {
      if (this.eat('.')) {
        const t = this.peek()
        if (t.k !== 'id') throw new DilError('Expected property')
        this.pos++
        e = { t: 'mem', obj: e, prop: t.v, optional: false }
      } else if (this.isP('?.')) {
        this.pos++
        if (this.eat('(')) e = { t: 'call', callee: e, args: this.args(), optional: true }
        else if (this.eat('[')) {
          const prop = this.expression()
          this.expect(']')
          e = { t: 'mem', obj: e, prop, optional: true }
        } else {
          const t = this.peek()
          if (t.k !== 'id') throw new DilError('Expected property')
          this.pos++
          e = { t: 'mem', obj: e, prop: t.v, optional: true }
        }
      } else if (this.eat('[')) {
        const prop = this.expression()
        this.expect(']')
        e = { t: 'mem', obj: e, prop, optional: false }
      } else if (this.eat('(')) {
        e = { t: 'call', callee: e, args: this.args(), optional: false }
      } else return e
    }
  }

  private args(): Expr[] {
    const args: Expr[] = []
    while (!this.eat(')')) {
      args.push(this.spreadable())
      if (!this.isP(')')) this.expect(',')
    }
    return args
  }

  private primary(): Expr {
    const t = this.peek()
    this.pos++
    if (t.k === 'num') return { t: 'lit', v: t.v }
    if (t.k === 'str') return { t: 'lit', v: t.v }
    if (t.k === 'tpl')
      return {
        t: 'tpl',
        quasis: t.quasis,
        exprs: t.exprs.map(source => parseWithDepth(source, this.depth + 1))
      }
    if (t.k === 'id') {
      if (t.v === 'true') return { t: 'lit', v: true }
      if (t.v === 'false') return { t: 'lit', v: false }
      if (t.v === 'null') return { t: 'lit', v: null }
      if (t.v === 'undefined') return { t: 'lit', v: undefined }
      if (RESERVED.has(t.v)) throw new DilError('Unsupported keyword')
      return { t: 'id', name: t.v }
    }
    if (t.k === 'p' && t.v === '(') {
      const e = this.expression()
      this.expect(')')
      return e
    }
    if (t.k === 'p' && t.v === '[') {
      const items: Expr[] = []
      while (!this.eat(']')) {
        items.push(this.spreadable())
        if (!this.isP(']')) this.expect(',')
      }
      return { t: 'arr', items }
    }
    if (t.k === 'p' && t.v === '{') {
      const props: Array<{ key: string; computed?: Expr; value: Expr }> = []
      while (!this.eat('}')) {
        if (this.eat('...')) {
          props.push({ key: '...', value: { t: 'spread', arg: this.expression() } })
          if (!this.isP('}')) this.expect(',')
          continue
        }
        if (this.eat('[')) {
          const computed = this.expression()
          this.expect(']')
          this.expect(':')
          props.push({ key: '', computed, value: this.expression() })
          if (!this.isP('}')) this.expect(',')
          continue
        }
        const k = this.peek()
        this.pos++
        let key: string
        if (k.k === 'id' || k.k === 'str') key = k.v
        else if (k.k === 'num') key = String(k.v)
        else throw new DilError('Unsupported object key')
        if (this.eat(':')) props.push({ key, value: this.expression() })
        else if (k.k === 'id' && !RESERVED.has(k.v))
          props.push({ key, value: { t: 'id', name: key } })
        else throw new DilError('Expected :')
        if (!this.isP('}')) this.expect(',')
      }
      return { t: 'obj', props }
    }
    throw new DilError('Unexpected token')
  }
}

const nesting = { value: 0 }

function parseWithDepth(source: string, depth: number): Expr {
  if (depth > 8) throw new DilError('Too deep')
  const parser = new Parser(tokenize(source), depth)
  const e = parser.expression()
  parser.end()
  return e
}

/** Parse one expression. Throws `DilError` on anything unsupported. */
export function parseDilExpression(source: string): Expr {
  nesting.value = 0
  return parseWithDepth(source, 0)
}

/** Identifiers an expression reads (closure parameters included). */
export function expressionIdentifiers(e: Expr, out = new Set<string>()): Set<string> {
  const visit = (node: Expr | Stmt): void => {
    switch (node.t) {
      case 'id':
        out.add(node.name)
        return
      case 'lit':
        return
      case 'tpl':
        node.exprs.forEach(visit)
        return
      case 'arr':
        node.items.forEach(visit)
        return
      case 'obj':
        node.props.forEach(p => {
          if (p.computed) visit(p.computed)
          visit(p.value)
        })
        return
      case 'mem':
        visit(node.obj)
        if (typeof node.prop !== 'string') visit(node.prop)
        return
      case 'call':
        visit(node.callee)
        node.args.forEach(visit)
        return
      case 'un':
      case 'spread':
        visit(node.arg)
        return
      case 'bin':
        visit(node.left)
        visit(node.right)
        return
      case 'cond':
        visit(node.test)
        visit(node.then)
        visit(node.else)
        return
      case 'fn':
        if (Array.isArray(node.body)) node.body.forEach(visit)
        else visit(node.body)
        return
      case 'let':
        visit(node.init)
        return
      case 'return':
        if (node.arg) visit(node.arg)
        return
      case 'if':
        visit(node.test)
        node.then.forEach(visit)
        node.else?.forEach(visit)
        return
      case 'expr':
        visit(node.e)
        return
    }
  }
  visit(e)
  return out
}

// ---------------------------------------------------------------------------
// Values

export type PlainObject = { [key: string]: Value }
export type Value =
  | number
  | string
  | boolean
  | null
  | undefined
  | Value[]
  | PlainObject
  | Closure
  | Builtin
  | BoundMethod
  | Opaque

export class Closure {
  constructor(
    readonly params: Param[],
    readonly body: Expr | Stmt[],
    readonly env: Env
  ) {}
}

type BuiltinImpl = (args: Value[], ev: Evaluator) => Value

/** A built-in function, optionally with static members (`Number.isFinite`). */
export class Builtin {
  constructor(
    readonly name: string,
    readonly impl: BuiltinImpl | null,
    readonly members: ReadonlyMap<string, Value> = new Map()
  ) {}
}

class BoundMethod {
  constructor(
    readonly name: string,
    readonly self: Value
  ) {}
}

/** A value that may be named but never read, compared or called (state setters). */
export class Opaque {
  constructor(readonly label: string) {}
}

export class Env {
  private readonly vars = new Map<string, Value>()
  constructor(readonly parent: Env | null) {}
  has(name: string): boolean {
    return this.vars.has(name) || Boolean(this.parent?.has(name))
  }
  get(name: string): Value {
    if (this.vars.has(name)) return this.vars.get(name)
    if (this.parent) return this.parent.get(name)
    throw new DilError('Unknown identifier')
  }
  define(name: string, value: Value): void {
    if (this.vars.has(name)) throw new DilError('Duplicate declaration')
    this.vars.set(name, value)
  }
  ownNames(): string[] {
    return [...this.vars.keys()]
  }
}

const BLOCKED = new Set([
  'constructor',
  '__proto__',
  'prototype',
  '__defineGetter__',
  '__defineSetter__',
  '__lookupGetter__',
  '__lookupSetter__'
])

const isPlainObject = (v: Value): v is PlainObject =>
  typeof v === 'object' && v !== null && !Array.isArray(v) && Object.getPrototypeOf(v) === null

function plainObject(): PlainObject {
  return Object.create(null) as PlainObject
}

function isCallable(v: Value): boolean {
  return v instanceof Closure || v instanceof BoundMethod || (v instanceof Builtin && !!v.impl)
}

export function truthy(v: Value): boolean {
  if (v instanceof Opaque) throw new DilError('Opaque value')
  if (typeof v === 'object' || typeof v === 'function') return v !== null
  return Boolean(v)
}

class ReturnSignal {
  constructor(readonly value: Value) {}
}

const STRING_METHODS = new Set([
  'toUpperCase',
  'toLowerCase',
  'trim',
  'trimStart',
  'trimEnd',
  'slice',
  'substring',
  'includes',
  'startsWith',
  'endsWith',
  'indexOf',
  'lastIndexOf',
  'split',
  'padStart',
  'padEnd',
  'repeat',
  'charAt',
  'at',
  'concat',
  'replace',
  'replaceAll',
  'toString'
])
const NUMBER_METHODS = new Set(['toFixed', 'toPrecision', 'toString', 'toLocaleString'])
const ARRAY_METHODS = new Set([
  'map',
  'filter',
  'reduce',
  'join',
  'slice',
  'includes',
  'indexOf',
  'concat',
  'find',
  'findIndex',
  'some',
  'every',
  'flat',
  'flatMap',
  'reverse',
  'at',
  'fill',
  'sort'
])

export class Evaluator {
  steps = 0
  private depth = 0

  private tick(): void {
    if (++this.steps > DIL_LIMITS.steps) throw new DilError('Step budget exceeded')
  }

  str(v: string): string {
    if (v.length > DIL_LIMITS.stringLength) throw new DilError('String too long')
    return v
  }

  arr(v: Value[]): Value[] {
    if (v.length > DIL_LIMITS.arrayLength) throw new DilError('Array too long')
    return v
  }

  toNumber(v: Value): number {
    if (typeof v === 'number') return v
    if (typeof v === 'boolean') return v ? 1 : 0
    if (v === null) return 0
    if (v === undefined) return NaN
    if (typeof v === 'string') return Number(v)
    if (Array.isArray(v)) return Number(this.toStr(v))
    if (isPlainObject(v)) return NaN
    throw new DilError('Cannot convert to number')
  }

  toStr(v: Value): string {
    if (typeof v === 'string') return v
    if (typeof v === 'number' || typeof v === 'boolean') return String(v)
    if (v === null) return 'null'
    if (v === undefined) return 'undefined'
    if (Array.isArray(v)) {
      let out = ''
      for (let i = 0; i < v.length; i++) {
        this.tick()
        if (i) out += ','
        const item = v[i]
        if (item !== null && item !== undefined) out += this.toStr(item)
        this.str(out)
      }
      return out
    }
    if (isPlainObject(v)) return '[object Object]'
    throw new DilError('Cannot convert to string')
  }

  private primitive(v: Value): number | string | boolean | null | undefined {
    if (Array.isArray(v) || isPlainObject(v)) return this.toStr(v)
    if (typeof v === 'object' && v !== null) throw new DilError('Cannot convert')
    return v as number | string | boolean | null | undefined
  }

  strictEquals(a: Value, b: Value): boolean {
    if (a instanceof Opaque || b instanceof Opaque) throw new DilError('Opaque value')
    return a === b
  }

  private looseEquals(a: Value, b: Value): boolean {
    if ((a === null || a === undefined) && (b === null || b === undefined)) return true
    if (a === null || a === undefined || b === null || b === undefined) return false
    if (typeof a === typeof b) return this.strictEquals(a, b)
    if (typeof a === 'boolean') return this.looseEquals(Number(a), b)
    if (typeof b === 'boolean') return this.looseEquals(a, Number(b))
    if (
      (typeof a === 'number' && typeof b === 'string') ||
      (typeof a === 'string' && typeof b === 'number')
    )
      return this.toNumber(a) === this.toNumber(b)
    return false
  }

  evaluate(e: Expr, env: Env): Value {
    this.tick()
    switch (e.t) {
      case 'lit':
        return e.v
      case 'tpl': {
        let out = e.quasis[0]
        for (let i = 0; i < e.exprs.length; i++) {
          out += this.toStr(this.evaluate(e.exprs[i], env)) + e.quasis[i + 1]
          this.str(out)
        }
        return out
      }
      case 'id':
        return env.get(e.name)
      case 'arr':
        return this.list(e.items, env)
      case 'obj': {
        const obj = plainObject()
        for (const prop of e.props) {
          if (prop.value.t === 'spread') {
            const from = this.evaluate(prop.value.arg, env)
            if (from === null || from === undefined) continue
            if (!isPlainObject(from)) throw new DilError('Unsupported object spread')
            Object.assign(obj, from)
            continue
          }
          const name = prop.computed ? this.evaluate(prop.computed, env) : prop.key
          if (typeof name !== 'string' && typeof name !== 'number')
            throw new DilError('Unsupported object key')
          const key = String(name)
          if (BLOCKED.has(key)) throw new DilError('Blocked property')
          obj[key] = this.evaluate(prop.value, env)
        }
        return obj
      }
      case 'mem': {
        const obj = this.evaluate(e.obj, env)
        if (e.optional && (obj === null || obj === undefined)) return undefined
        const key = typeof e.prop === 'string' ? e.prop : this.evaluate(e.prop, env)
        return this.getProperty(obj, key)
      }
      case 'call': {
        let callee: Value
        if (e.callee.t === 'mem') {
          const obj = this.evaluate(e.callee.obj, env)
          if (e.callee.optional && (obj === null || obj === undefined)) return undefined
          const key =
            typeof e.callee.prop === 'string' ? e.callee.prop : this.evaluate(e.callee.prop, env)
          callee = this.getProperty(obj, key)
        } else callee = this.evaluate(e.callee, env)
        if (e.optional && (callee === null || callee === undefined)) return undefined
        return this.call(callee, this.list(e.args, env))
      }
      case 'un': {
        const v = this.evaluate(e.arg, env)
        if (e.op === '!') return !truthy(v)
        if (e.op === '-') return -this.toNumber(v)
        if (e.op === '+') return this.toNumber(v)
        return this.typeOf(v)
      }
      case 'bin':
        return this.binary(e.op, e.left, e.right, env)
      case 'cond':
        return truthy(this.evaluate(e.test, env))
          ? this.evaluate(e.then, env)
          : this.evaluate(e.else, env)
      case 'fn':
        return new Closure(e.params, e.body, env)
      case 'spread':
        throw new DilError('Misplaced spread')
    }
  }

  private list(items: Expr[], env: Env): Value[] {
    const out: Value[] = []
    for (const item of items) {
      if (item.t !== 'spread') {
        out.push(this.evaluate(item, env))
        continue
      }
      const value = this.evaluate(item.arg, env)
      if (!Array.isArray(value) && typeof value !== 'string')
        throw new DilError('Unsupported spread')
      for (const entry of value) {
        this.tick()
        out.push(entry)
      }
      this.arr(out)
    }
    return this.arr(out)
  }

  private typeOf(v: Value): string {
    if (v instanceof Opaque) throw new DilError('Opaque value')
    if (isCallable(v)) return 'function'
    if (v === null || typeof v === 'object') return 'object'
    return typeof v
  }

  private binary(op: string, l: Expr, r: Expr, env: Env): Value {
    if (op === '&&') {
      const a = this.evaluate(l, env)
      return truthy(a) ? this.evaluate(r, env) : a
    }
    if (op === '||') {
      const a = this.evaluate(l, env)
      return truthy(a) ? a : this.evaluate(r, env)
    }
    if (op === '??') {
      const a = this.evaluate(l, env)
      return a === null || a === undefined ? this.evaluate(r, env) : a
    }
    const a = this.evaluate(l, env)
    const b = this.evaluate(r, env)
    switch (op) {
      case '===':
        return this.strictEquals(a, b)
      case '!==':
        return !this.strictEquals(a, b)
      case '==':
        return this.looseEquals(a, b)
      case '!=':
        return !this.looseEquals(a, b)
      case '+': {
        const pa = this.primitive(a)
        const pb = this.primitive(b)
        if (typeof pa === 'string' || typeof pb === 'string')
          return this.str(this.toStr(pa) + this.toStr(pb))
        return this.toNumber(pa) + this.toNumber(pb)
      }
      case '-':
        return this.toNumber(a) - this.toNumber(b)
      case '*':
        return this.toNumber(a) * this.toNumber(b)
      case '/':
        return this.toNumber(a) / this.toNumber(b)
      case '%':
        return this.toNumber(a) % this.toNumber(b)
      case '**':
        return this.toNumber(a) ** this.toNumber(b)
    }
    const pa = this.primitive(a)
    const pb = this.primitive(b)
    if (typeof pa === 'string' && typeof pb === 'string') {
      if (op === '<') return pa < pb
      if (op === '>') return pa > pb
      if (op === '<=') return pa <= pb
      return pa >= pb
    }
    const na = this.toNumber(pa)
    const nb = this.toNumber(pb)
    if (op === '<') return na < nb
    if (op === '>') return na > nb
    if (op === '<=') return na <= nb
    return na >= nb
  }

  getProperty(obj: Value, keyValue: Value): Value {
    if (obj === null || obj === undefined) throw new DilError('Property of nothing')
    if (obj instanceof Opaque || obj instanceof Closure || obj instanceof BoundMethod)
      throw new DilError('No properties')
    const index = typeof keyValue === 'number' ? keyValue : null
    const key = typeof keyValue === 'number' ? String(keyValue) : keyValue
    if (typeof key !== 'string') throw new DilError('Unsupported key')
    if (BLOCKED.has(key)) throw new DilError('Blocked property')
    if (obj instanceof Builtin) {
      if (obj.members.has(key)) return obj.members.get(key)
      throw new DilError('Unknown member')
    }
    if (typeof obj === 'string') {
      if (key === 'length') return obj.length
      const i = index ?? (/^\d+$/.test(key) ? Number(key) : null)
      if (i !== null) return Number.isInteger(i) && i >= 0 && i < obj.length ? obj[i] : undefined
      if (STRING_METHODS.has(key)) return new BoundMethod(key, obj)
      throw new DilError('Unsupported string property')
    }
    if (typeof obj === 'number') {
      if (NUMBER_METHODS.has(key)) return new BoundMethod(key, obj)
      throw new DilError('Unsupported number property')
    }
    if (typeof obj === 'boolean') throw new DilError('Unsupported boolean property')
    if (Array.isArray(obj)) {
      if (key === 'length') return obj.length
      const i = index ?? (/^\d+$/.test(key) ? Number(key) : null)
      if (i !== null) return Number.isInteger(i) && i >= 0 && i < obj.length ? obj[i] : undefined
      if (ARRAY_METHODS.has(key)) return new BoundMethod(key, obj)
      throw new DilError('Unsupported array property')
    }
    if (isPlainObject(obj)) return Object.hasOwn(obj, key) ? obj[key] : undefined
    throw new DilError('Unsupported property')
  }

  call(callee: Value, args: Value[]): Value {
    this.tick()
    if (callee instanceof Closure) return this.callClosure(callee, args)
    if (callee instanceof Builtin && callee.impl) return callee.impl(args, this)
    if (callee instanceof BoundMethod) return this.callMethod(callee.name, callee.self, args)
    throw new DilError('Not callable')
  }

  private callClosure(fn: Closure, args: Value[]): Value {
    if (++this.depth > DIL_LIMITS.callDepth) throw new DilError('Call depth exceeded')
    try {
      const env = new Env(fn.env)
      fn.params.forEach((param, i) => {
        if (typeof param === 'string') return env.define(param, args[i])
        param.names.forEach((name, j) => {
          if (name !== null)
            env.define(name, this.getProperty(args[i], param.from === 'array' ? j : name))
        })
      })
      if (!Array.isArray(fn.body)) return this.evaluate(fn.body, env)
      const result = this.run(fn.body, env)
      return result instanceof ReturnSignal ? result.value : undefined
    } finally {
      this.depth--
    }
  }

  private run(body: Stmt[], env: Env): ReturnSignal | null {
    for (const stmt of body) {
      this.tick()
      if (stmt.t === 'let') env.define(stmt.name, this.evaluate(stmt.init, env))
      else if (stmt.t === 'return')
        return new ReturnSignal(stmt.arg ? this.evaluate(stmt.arg, env) : undefined)
      else if (stmt.t === 'if') {
        const branch = truthy(this.evaluate(stmt.test, env)) ? stmt.then : stmt.else
        if (branch) {
          const result = this.run(branch, new Env(env))
          if (result) return result
        }
      } else this.evaluate(stmt.e, env)
    }
    return null
  }

  private callback(fn: Value): (...args: Value[]) => Value {
    if (!isCallable(fn)) throw new DilError('Callback required')
    return (...args) => this.call(fn, args)
  }

  private int(v: Value, fallback: number): number {
    if (v === undefined) return fallback
    const n = Math.trunc(this.toNumber(v))
    return Number.isNaN(n) ? 0 : n
  }

  private callMethod(name: string, self: Value, args: Value[]): Value {
    if (typeof self === 'number') {
      if (name === 'toFixed') {
        const digits = this.int(args[0], 0)
        if (digits < 0 || digits > 20) throw new DilError('Bad digits')
        return self.toFixed(digits)
      }
      if (name === 'toLocaleString') return this.str(formatLocaleNumber(self, args[0], args[1]))
      if (name === 'toPrecision') {
        if (args[0] === undefined) return String(self)
        const digits = this.int(args[0], 1)
        if (digits < 1 || digits > 21) throw new DilError('Bad digits')
        return self.toPrecision(digits)
      }
      const radix = this.int(args[0], 10)
      if (radix < 2 || radix > 36) throw new DilError('Bad radix')
      return self.toString(radix)
    }
    if (typeof self === 'string') return this.stringMethod(name, self, args)
    if (Array.isArray(self)) return this.arrayMethod(name, self, args)
    throw new DilError('Unsupported method')
  }

  private stringMethod(name: string, s: string, args: Value[]): Value {
    const text = (i: number) => this.toStr(args[i] ?? '')
    switch (name) {
      case 'toUpperCase':
        return s.toUpperCase()
      case 'toLowerCase':
        return s.toLowerCase()
      case 'trim':
        return s.trim()
      case 'trimStart':
        return s.trimStart()
      case 'trimEnd':
        return s.trimEnd()
      case 'toString':
        return s
      case 'slice':
        return s.slice(this.int(args[0], 0), this.int(args[1], s.length))
      case 'substring':
        return s.substring(this.int(args[0], 0), this.int(args[1], s.length))
      case 'includes':
        return s.includes(text(0))
      case 'startsWith':
        return s.startsWith(text(0))
      case 'endsWith':
        return s.endsWith(text(0))
      case 'indexOf':
        return s.indexOf(text(0))
      case 'lastIndexOf':
        return s.lastIndexOf(text(0))
      case 'charAt':
        return s.charAt(this.int(args[0], 0))
      case 'at':
        return s.at(this.int(args[0], 0))
      case 'concat':
        return this.str(s + args.map(arg => this.toStr(arg)).join(''))
      case 'split': {
        if (args[0] === undefined) return [s]
        if (typeof args[0] !== 'string') throw new DilError('Unsupported separator')
        const limit = args[1] === undefined ? undefined : this.int(args[1], 0)
        return this.arr(s.split(args[0], limit))
      }
      case 'replace':
      case 'replaceAll': {
        // String patterns only: there are no regular expressions here.
        if (typeof args[0] !== 'string' || typeof args[1] !== 'string')
          throw new DilError('Unsupported replacement')
        const replacement = args[1]
        if (name === 'replace') return this.str(s.replace(args[0], () => replacement))
        const parts = s.split(args[0])
        if (s.length + parts.length * replacement.length > DIL_LIMITS.stringLength)
          throw new DilError('String too long')
        return parts.join(replacement)
      }
      case 'padStart':
      case 'padEnd': {
        const length = this.int(args[0], 0)
        if (length > DIL_LIMITS.stringLength) throw new DilError('String too long')
        const fill = args[1] === undefined ? ' ' : text(1)
        return name === 'padStart' ? s.padStart(length, fill) : s.padEnd(length, fill)
      }
      case 'repeat': {
        const count = this.int(args[0], 0)
        if (count < 0 || s.length * count > DIL_LIMITS.stringLength)
          throw new DilError('String too long')
        return s.repeat(count)
      }
    }
    throw new DilError('Unsupported method')
  }

  private arrayMethod(name: string, a: Value[], args: Value[]): Value {
    const each = (run: (item: Value, i: number) => boolean | void) => {
      for (let i = 0; i < a.length; i++) {
        this.tick()
        if (run(a[i], i) === true) return
      }
    }
    switch (name) {
      case 'map': {
        const fn = this.callback(args[0])
        const out: Value[] = []
        each((item, i) => void out.push(fn(item, i, a)))
        return out
      }
      case 'filter': {
        const fn = this.callback(args[0])
        const out: Value[] = []
        each((item, i) => void (truthy(fn(item, i, a)) && out.push(item)))
        return out
      }
      case 'flatMap': {
        const fn = this.callback(args[0])
        const out: Value[] = []
        each((item, i) => {
          const v = fn(item, i, a)
          if (Array.isArray(v)) out.push(...v)
          else out.push(v)
          this.arr(out)
        })
        return out
      }
      case 'reduce': {
        const fn = this.callback(args[0])
        let i = 0
        let acc: Value
        if (args.length > 1) acc = args[1]
        else if (a.length) acc = a[i++]
        else throw new DilError('Reduce of empty array')
        for (; i < a.length; i++) {
          this.tick()
          acc = fn(acc, a[i], i, a)
        }
        return acc
      }
      case 'find':
      case 'findIndex': {
        const fn = this.callback(args[0])
        let found = -1
        each((item, i) => {
          if (truthy(fn(item, i, a))) {
            found = i
            return true
          }
        })
        if (name === 'findIndex') return found
        return found < 0 ? undefined : a[found]
      }
      case 'some':
      case 'every': {
        const fn = this.callback(args[0])
        let result = name === 'every'
        each((item, i) => {
          if (truthy(fn(item, i, a)) !== (name === 'every')) {
            result = !result
            return true
          }
        })
        return result
      }
      case 'join': {
        const separator = args[0] === undefined ? ',' : this.toStr(args[0])
        let out = ''
        each((item, i) => {
          if (i) out += separator
          if (item !== null && item !== undefined) out += this.toStr(item)
          this.str(out)
        })
        return out
      }
      case 'slice':
        return a.slice(this.int(args[0], 0), this.int(args[1], a.length))
      case 'includes':
        return a.some(item => item === args[0] || (Number.isNaN(item) && Number.isNaN(args[0])))
      case 'indexOf':
        return a.indexOf(args[0])
      case 'at':
        return a.at(this.int(args[0], 0))
      case 'concat': {
        const out = [...a]
        for (const arg of args) {
          if (Array.isArray(arg)) out.push(...arg)
          else out.push(arg)
          this.arr(out)
        }
        return out
      }
      case 'flat': {
        const out: Value[] = []
        each(item => {
          if (Array.isArray(item)) out.push(...item)
          else out.push(item)
          this.arr(out)
        })
        return out
      }
      case 'reverse':
        return [...a].reverse()
      case 'fill':
        return a.map(() => args[0])
      case 'sort': {
        const copy = [...a]
        const cmp = args[0]
        if (cmp === undefined) {
          // Like Array.prototype.sort: compare as strings, undefined last. No sentinel
          // character: Chrome refuses a content script that contains a Unicode
          // noncharacter, and the minifier writes escapes out as literal characters.
          const keys = copy.map(item => (item === undefined ? undefined : this.toStr(item)))
          const order = keys
            .map((_, i) => i)
            .sort((x, y) => {
              const a = keys[x]
              const b = keys[y]
              if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? 1 : -1
              return a < b ? -1 : a > b ? 1 : 0
            })
          return order.map(i => copy[i])
        }
        const fn = this.callback(cmp)
        return copy.sort((x, y) => {
          const r = this.toNumber(fn(x, y))
          return Number.isNaN(r) ? 0 : r
        })
      }
    }
    throw new DilError('Unsupported method')
  }
}

// ---------------------------------------------------------------------------
// Globals

function mathMember(fn: (...n: number[]) => number): Builtin {
  return new Builtin('Math', (args, ev) => fn(...args.map(arg => ev.toNumber(arg))))
}

/** The global environment: an explicit allowlist. */
export function createGlobalEnv(): Env {
  const env = new Env(null)
  const math = new Map<string, Value>([
    ['PI', Math.PI],
    ['E', Math.E],
    ['SQRT2', Math.SQRT2],
    ['LN2', Math.LN2],
    ['LN10', Math.LN10]
  ])
  for (const name of [
    'abs',
    'ceil',
    'floor',
    'round',
    'trunc',
    'sign',
    'sqrt',
    'cbrt',
    'exp',
    'log',
    'log10',
    'log2',
    'sin',
    'cos',
    'tan',
    'asin',
    'acos',
    'atan',
    'sinh',
    'cosh',
    'tanh'
  ] as const) {
    const fn = Math[name] as (x: number) => number
    math.set(
      name,
      mathMember(x => fn(x))
    )
  }
  math.set(
    'atan2',
    mathMember((y, x) => Math.atan2(y, x))
  )
  math.set(
    'pow',
    mathMember((x, y) => x ** y)
  )
  math.set(
    'max',
    mathMember((...n) => Math.max(...n))
  )
  math.set(
    'min',
    mathMember((...n) => Math.min(...n))
  )
  math.set(
    'hypot',
    mathMember((...n) => Math.hypot(...n))
  )
  env.define('Math', new Builtin('Math', null, math))

  env.define(
    'Number',
    new Builtin(
      'Number',
      (args, ev) => (args.length ? ev.toNumber(args[0]) : 0),
      new Map<string, Value>([
        [
          'isFinite',
          new Builtin('isFinite', args => typeof args[0] === 'number' && Number.isFinite(args[0]))
        ],
        [
          'isInteger',
          new Builtin('isInteger', args => typeof args[0] === 'number' && Number.isInteger(args[0]))
        ],
        [
          'isNaN',
          new Builtin('isNaN', args => typeof args[0] === 'number' && Number.isNaN(args[0]))
        ],
        ['parseFloat', new Builtin('parseFloat', (args, ev) => parseFloat(ev.toStr(args[0])))],
        ['parseInt', new Builtin('parseInt', (args, ev) => parseIntValue(args, ev))],
        ['MAX_SAFE_INTEGER', Number.MAX_SAFE_INTEGER],
        ['MIN_SAFE_INTEGER', Number.MIN_SAFE_INTEGER],
        ['EPSILON', Number.EPSILON]
      ])
    )
  )
  env.define('String', new Builtin('String', (args, ev) => (args.length ? ev.toStr(args[0]) : '')))
  env.define('Boolean', new Builtin('Boolean', args => truthy(args[0])))
  env.define(
    'Array',
    new Builtin(
      'Array',
      (args, ev) => {
        const length = args[0]
        if (args.length !== 1 || typeof length !== 'number') return ev.arr([...args])
        if (!Number.isInteger(length) || length < 0 || length > DIL_LIMITS.arrayLength)
          throw new DilError('Array too long')
        return Array.from({ length }, () => undefined)
      },
      new Map<string, Value>([
        ['from', new Builtin('from', (args, ev) => arrayFrom(args, ev))],
        ['isArray', new Builtin('isArray', args => Array.isArray(args[0]))]
      ])
    )
  )
  const objectArg = (v: Value): PlainObject | Value[] => {
    if (Array.isArray(v) || isPlainObject(v)) return v
    throw new DilError('Object required')
  }
  env.define(
    'Object',
    new Builtin(
      'Object',
      null,
      new Map<string, Value>([
        ['keys', new Builtin('keys', args => Object.keys(objectArg(args[0])))],
        ['values', new Builtin('values', args => Object.values(objectArg(args[0])))],
        [
          'entries',
          new Builtin('entries', args =>
            Object.entries(objectArg(args[0])).map(([k, v]) => [k, v] as Value[])
          )
        ]
      ])
    )
  )
  env.define('parseInt', new Builtin('parseInt', (args, ev) => parseIntValue(args, ev)))
  env.define('parseFloat', new Builtin('parseFloat', (args, ev) => parseFloat(ev.toStr(args[0]))))
  env.define('isNaN', new Builtin('isNaN', (args, ev) => Number.isNaN(ev.toNumber(args[0]))))
  env.define(
    'isFinite',
    new Builtin('isFinite', (args, ev) => Number.isFinite(ev.toNumber(args[0])))
  )
  env.define('NaN', NaN)
  env.define('Infinity', Infinity)
  // `DIL.useState` is recognized only in `{@body const [v, set] = DIL.useState(x)}`.
  env.define('DIL', new Builtin('DIL', null, new Map([['useState', new Opaque('useState')]])))
  return env
}

/**
 * `Number.prototype.toLocaleString` with an allowlist of options. Without a
 * locale the result is fixed to English so exports do not depend on the machine.
 */
function formatLocaleNumber(n: number, locale: Value, options: Value): string {
  const format: Intl.NumberFormatOptions = {}
  if (options !== undefined) {
    if (!isPlainObject(options)) throw new DilError('Unsupported number format')
    for (const [key, value] of Object.entries(options)) {
      if (!LOCALE_OPTIONS.has(key)) throw new DilError('Unsupported number format')
      if (value !== undefined) Object.assign(format, { [key]: value })
    }
  }
  try {
    return n.toLocaleString(typeof locale === 'string' ? locale : 'en-US', format)
  } catch {
    throw new DilError('Unsupported number format')
  }
}

const LOCALE_OPTIONS = new Set([
  'style',
  'currency',
  'currencyDisplay',
  'notation',
  'compactDisplay',
  'unit',
  'unitDisplay',
  'useGrouping',
  'signDisplay',
  'minimumIntegerDigits',
  'minimumFractionDigits',
  'maximumFractionDigits',
  'minimumSignificantDigits',
  'maximumSignificantDigits'
])

function parseIntValue(args: Value[], ev: Evaluator): number {
  const radix = args[1] === undefined ? 10 : Math.trunc(ev.toNumber(args[1]))
  if (radix !== 0 && (radix < 2 || radix > 36)) return NaN
  return parseInt(ev.toStr(args[0]), radix || 10)
}

function arrayFrom(args: Value[], ev: Evaluator): Value[] {
  const source = args[0]
  let items: Value[]
  if (Array.isArray(source)) items = [...source]
  else if (typeof source === 'string') items = ev.arr(Array.from(source))
  else if (isPlainObject(source)) {
    const length = Math.trunc(ev.toNumber(source.length ?? 0))
    if (!(length >= 0)) items = []
    else if (length > DIL_LIMITS.arrayLength) throw new DilError('Array too long')
    else
      items = Array.from({ length }, (_, i) =>
        Object.hasOwn(source, String(i)) ? source[String(i)] : undefined
      )
  } else throw new DilError('Unsupported Array.from source')
  if (args[1] === undefined) return items
  const fn = args[1]
  return items.map((item, i) => ev.call(fn, [item, i]))
}
