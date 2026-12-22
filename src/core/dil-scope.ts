/**
 * Evaluation shared by the renderers of ChatGPT Intelligent UI markup: names in
 * scope, attribute values, and the expansion of `{#if}`/`{#each}` blocks and
 * interpolations into a flat list of atoms. See `dil-render.ts`.
 */
import {
  DilError,
  Env,
  Evaluator,
  Opaque,
  expressionIdentifiers,
  truthy,
  type Expr,
  type Value
} from './dil-expression'
import type { ElementNode, MarkupNode } from './dil-markup'
import type { SvgAtom } from './dil-svg'

export type Atom = SvgAtom

export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) throw new DilError('Non-finite number')
  return String(n)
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

export class DilScope {
  readonly ev = new Evaluator()
  /** Names declared by the reply (state and constants). */
  readonly userNames = new Set<string>()

  constructor(readonly globals: Env) {}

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

  attrText(node: ElementNode, name: string, env: Env): string {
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
}
