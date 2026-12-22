/**
 * Formulas for replies that are drawn again in the exported HTML file.
 *
 * The file carries no formula renderer. Each formula of the exported state is
 * stored as MathML; when a control changes only the numbers in it, the same
 * MathML with the new numbers is shown. A formula whose structure changes is
 * shown as its LaTeX source.
 */
import { escapeHtml } from './dom-utils'

/** Rendered formulas by shape; see `formulaKey`. */
export type FormulaTable = Record<string, { source: string; html: string }>

const NUMBER = /\d+(?:\.\d+)?/g
const MATHML_NUMBER = /<mn>([^<]*)<\/mn>/g

const formulaKey = (source: string, display: boolean) =>
  `${display ? 'D' : 'I'}${source.replace(NUMBER, '#')}`

/** Remember `html` for `source` and return it unchanged. */
export function rememberFormula(
  table: FormulaTable,
  source: string,
  display: boolean,
  html: string
): string {
  // The source annotation is only for screen readers and copying; it would be stale.
  const compact = html
    .replace(/<annotation\b[\s\S]*?<\/annotation>/g, '')
    .replace(/ data-latex-source="[^"]*"/g, '')
  table[formulaKey(source, display)] ??= { source, html: compact }
  return html
}

export function drawFormula(table: FormulaTable, source: string, display: boolean): string {
  const key = formulaKey(source, display)
  const known = Object.hasOwn(table, key) ? table[key] : undefined
  if (known) {
    if (known.source === source) return known.html
    const numbers = source.match(NUMBER) ?? []
    const before = known.source.match(NUMBER) ?? []
    const shown = Array.from(known.html.matchAll(MATHML_NUMBER), match => match[1])
    if (shown.length === before.length && shown.every((value, i) => value === before[i])) {
      let i = 0
      return known.html.replace(MATHML_NUMBER, () => `<mn>${numbers[i++]}</mn>`)
    }
  }
  const tag = display ? 'div' : 'span'
  return `<${tag} class="latex latex-source">${escapeHtml(source)}</${tag}>`
}
