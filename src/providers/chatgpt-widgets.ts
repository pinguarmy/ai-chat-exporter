/**
 * Text forms of ChatGPT reply widgets that only the provider's frontend draws.
 *
 * The payload shapes (`client_defined_widget` content references, `:::writing`
 * directives) are reverse-engineered from a third-party exporter, not documented
 * and not live-tested. Every field is optional and type-checked; nothing here
 * invents content. Output is language-neutral because content scripts cannot
 * load translations.
 */
import { isJsonRecord, type JsonRecord } from '../core/provider-payload'

export const CHART_MAX_ROWS = 100
export const CHART_MAX_SERIES = 10
const CELL_MAX = 200
const TEXT_MAX = 2_000

/** Collapse whitespace and drop control and private-use characters. */
export function cleanWidgetText(value: unknown, max = TEXT_MAX): string {
  if (typeof value !== 'string') return ''
  return (
    value
      // eslint-disable-next-line no-control-regex -- provider text may carry control characters
      .replace(/[\u0000-\u001F\u007F\uE000-\uF8FF]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, max)
  )
}

function escapeInlineMarkdown(value: string): string {
  return value.replace(/[\\`*_[\]<>#|~]/g, c => `\\${c}`)
}

function tableCell(value: string): string {
  return cleanWidgetText(value, CELL_MAX).replace(/\\/g, '\\\\').replace(/\|/g, '\\|')
}

function scalar(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  if (typeof value === 'boolean') return String(value)
  return null
}

/**
 * `charts_widget_v2` content as an optional description plus a Markdown table:
 * the x column and one column per series. Formatted values win over raw values;
 * a raw numeric value gets the series suffix. Rows and series beyond the caps
 * are replaced by a final `… (+N)` row or column, never dropped silently.
 * Returns null when no table can be built from the data.
 */
export function renderChartWidget(content: unknown): { description: string; table: string | null } {
  if (!isJsonRecord(content)) return { description: '', table: null }
  const description = cleanWidgetText(isJsonRecord(content.meta) ? content.meta.description : '')
  const xKey = typeof content.xKey === 'string' && content.xKey.trim() ? content.xKey : null
  const series = (Array.isArray(content.series) ? content.series : [])
    .filter(isJsonRecord)
    .filter(s => typeof s.dataKey === 'string' && s.dataKey.trim())
    .map(s => ({
      key: s.dataKey as string,
      label: cleanWidgetText(s.label, CELL_MAX) || (s.dataKey as string),
      // A suffix may start with a space (" kg"), so it is not trimmed.
      suffix:
        typeof s.valueSuffix === 'string'
          ? // eslint-disable-next-line no-control-regex -- provider text may carry control characters
            s.valueSuffix.replace(/[\u0000-\u001F\u007F\uE000-\uF8FF]/g, '').slice(0, 40)
          : ''
    }))
  const raw = Array.isArray(content.data) ? content.data : []
  const formatted = Array.isArray(content.formattedData) ? content.formattedData : []
  const rowCount = Math.max(raw.length, formatted.length)
  if (!xKey || !series.length || !rowCount) return { description, table: null }

  const cell = (index: number, key: string, suffix = ''): string => {
    const shown = isJsonRecord(formatted[index]) ? scalar(formatted[index][key]) : null
    if (shown !== null) return tableCell(shown)
    const value = isJsonRecord(raw[index]) ? (raw[index] as JsonRecord)[key] : undefined
    const text = scalar(value)
    if (text === null) return ''
    const numeric = typeof value === 'number' || /^-?\d+(?:\.\d+)?$/.test(text.trim())
    return tableCell(numeric && suffix ? `${text}${suffix}` : text)
  }

  const shownSeries = series.slice(0, CHART_MAX_SERIES)
  const hiddenSeries = series.length - shownSeries.length
  const shownRows = Math.min(rowCount, CHART_MAX_ROWS)
  const hiddenRows = rowCount - shownRows
  const extraColumn = hiddenSeries > 0 ? [`… (+${hiddenSeries})`] : []
  const header = [tableCell(xKey), ...shownSeries.map(s => tableCell(s.label)), ...extraColumn]
  const lines = [`| ${header.join(' | ')} |`, `| ${header.map(() => '---').join(' | ')} |`]
  for (let i = 0; i < shownRows; i++) {
    const cells = [cell(i, xKey), ...shownSeries.map(s => cell(i, s.key, s.suffix))]
    if (hiddenSeries > 0) cells.push('…')
    lines.push(`| ${cells.join(' | ')} |`)
  }
  if (hiddenRows > 0)
    lines.push(`| ${header.map((_, i) => (i ? '…' : `… (+${hiddenRows})`)).join(' | ')} |`)
  return { description, table: lines.join('\n') }
}

/**
 * One consistent form for writing blocks: a bold subject line, then the body.
 * Directive bodies keep their citation markers for later resolution; widget
 * bodies are inserted after resolution, so their markers are dropped.
 */
export function renderWritingBlock(subject: unknown, body: unknown, dropMarkers = false): string {
  const title = cleanWidgetText(subject, 300)
  const raw = typeof body === 'string' ? body : ''
  const text = (
    dropMarkers ? raw.replace(/\uE200[^\uE201]*\uE201|[\uE000-\uF8FF]/g, '') : raw
  ).trim()
  return [title ? `**${escapeInlineMarkdown(title)}**` : '', text].filter(Boolean).join('\n\n')
}

function directiveAttributes(source: string): Record<string, string> {
  const attrs: Record<string, string> = {}
  for (const match of source.matchAll(/([A-Za-z_][\w-]*)\s*=\s*"((?:[^"\\]|\\.)*)"/g))
    attrs[match[1]] = match[2].replace(/\\(.)/g, '$1')
  return attrs
}

/**
 * Replace `:::writing{subject="…"} … :::` directives outside fenced code with
 * `renderWritingBlock`. An unclosed directive runs to the end of the text, so the
 * raw directive line never reaches an export.
 */
export function rewriteWritingDirectives(text: string): string {
  if (!text.includes(':::writing')) return text
  const lines = text.split('\n')
  const out: string[] = []
  let fence = ''
  const fenceStep = (line: string, current: string): string => {
    const marker = line.match(/^\s*(`{3,}|~{3,})(.*)$/)
    if (!marker) return current
    if (!current) return marker[1]
    return marker[1][0] === current[0] && marker[1].length >= current.length && !marker[2].trim()
      ? ''
      : current
  }
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    // Attribute braces may contain quoted `}`; text after them starts the body.
    const open =
      !fence &&
      line.match(/^ {0,3}:::writing(?![\w-])(?:\{((?:[^"}]|"(?:[^"\\]|\\.)*")*)\})?[ \t]*(.*)$/)
    if (!open) {
      fence = fenceStep(line, fence)
      out.push(line)
      continue
    }
    const body: string[] = open[2].trim() ? [open[2]] : []
    let inner = ''
    let end = i + 1
    for (; end < lines.length; end++) {
      if (!inner && /^ {0,3}:::\s*$/.test(lines[end])) break
      inner = fenceStep(lines[end], inner)
      body.push(lines[end])
    }
    const attrs = directiveAttributes(open[1] ?? '')
    const block = renderWritingBlock(attrs.subject, body.join('\n'))
    if (out.length && out.at(-1)!.trim()) out.push('')
    if (block) out.push(block, '')
    i = end
  }
  while (out.length && !out.at(-1)!.trim()) out.pop()
  return out.join('\n')
}

/** Human-readable alt or fallback text a reference provides, if any. */
export function widgetAltText(reference: JsonRecord): string {
  const data = isJsonRecord(reference.data) ? reference.data : {}
  for (const value of [
    reference.alt,
    reference.fallback_text,
    data.alt,
    data.fallback_text,
    data.fallbackText
  ]) {
    const text = cleanWidgetText(value)
    if (text) return text
  }
  return ''
}

/**
 * Replacement for one `client_defined_widget` marker. `block` output must stand
 * on its own lines; inline output stays in the sentence.
 */
export function renderClientWidget(reference: JsonRecord): { text: string; block: boolean } {
  const data = isJsonRecord(reference.data) ? reference.data : {}
  const kind = typeof data.widget_type === 'string' ? data.widget_type : ''
  if (kind === 'charts_widget_v2') {
    const { description, table } = renderChartWidget(data.content)
    if (table) return { text: [description, table].filter(Boolean).join('\n\n'), block: true }
    const text = description || widgetAltText(reference)
    return { text, block: false }
  }
  if (kind === 'writing_block') {
    const block =
      typeof data.content === 'string' ? renderWritingBlock(data.subject, data.content, true) : ''
    return block ? { text: block, block: true } : { text: widgetAltText(reference), block: false }
  }
  // The reply text already contains the fenced code; the marker adds nothing.
  if (kind === 'code_block') return { text: '', block: false }
  return { text: widgetAltText(reference), block: false }
}
