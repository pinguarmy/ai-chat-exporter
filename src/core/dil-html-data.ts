/** Everything an exported HTML file stores to draw an Intelligent UI reply again. */
import type { DilHtmlOptions, DilState } from './dil-html'
import { dilImageTableResolver } from './dil-images'
import { drawFormula, type FormulaTable } from './dil-math'
import { codeListing } from './markdown-html'
import type { InteractiveReply } from './types'

export interface InteractiveData {
  source: string
  state: DilState
  images: InteractiveReply['images']
  cites: Record<string, { number: number; url?: string }>
  formulas: FormulaTable
  /** Diagrams drawn for the export, by fence language and code. */
  figures: Record<string, string>
  copy: string
}

/** State read from JSON, in the object form the evaluator accepts. */
export function storedState(state: DilState): DilState {
  return JSON.parse(JSON.stringify(state), (_key, value: unknown) =>
    typeof value === 'object' && value !== null && !Array.isArray(value)
      ? Object.assign(Object.create(null) as object, value)
      : value
  ) as DilState
}

export const figureKey = (lang: string, code: string) => `${lang}\n${code}`

/** Drawing options from stored data; the export uses its own renderers instead. */
export function interactiveOptions(
  data: InteractiveData,
  cache: Map<string, string>,
  openUrl: (url: string) => void
): DilHtmlOptions {
  const own = <T>(table: Record<string, T>, key: string): T | null =>
    Object.hasOwn(table, key) ? table[key] : null
  return {
    hooks: {
      latex: (source, display) => drawFormula(data.formulas, source, display),
      code: (lang, code) =>
        own(data.figures, figureKey(lang, code)) ?? codeListing(lang, code, data.copy)
    },
    images: dilImageTableResolver(data.images),
    cite: id => own(data.cites, id),
    openUrl,
    cache
  }
}
