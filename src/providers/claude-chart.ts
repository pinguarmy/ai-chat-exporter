/**
 * The chart Claude draws with its `chart_display` widget, as a static SVG.
 *
 * Captured input: `{ title, style: 'bar', series: [{ name, values }],
 * x_axis: { data }, y_axis: { title } }`. `line` and `area` follow the same
 * layout; any other style yields null, as guessing would draw a wrong figure.
 */
import { isJsonRecord, readPath, type JsonRecord } from '../core/provider-payload'

const WIDTH = 720
const INK = '#191919'
const MUTED = '#666666'
const GRID = '#e6e6e6'
/** Fixed order; checked for colour-blind separation of neighbours. */
const COLORS = [
  '#257de0',
  '#f47230',
  '#00b894',
  '#f2a600',
  '#ee7fac',
  '#008a17',
  '#6a4ce2',
  '#ec4647'
]
const MAX_POINTS = 200

interface Series {
  name: string
  values: Array<number | null>
}

const xml = (text: string) =>
  text.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const round = (value: number) => Math.round(value * 10) / 10
/** Width estimate for 13 px text; no font is available to measure with. */
const textWidth = (text: string) =>
  Array.from(text).reduce((sum, c) => sum + (c.charCodeAt(0) > 0x2e80 ? 13 : 7.2), 0)

function clip(text: string, width: number): string {
  if (textWidth(text) <= width) return text
  let result = ''
  for (const c of text) {
    if (textWidth(`${result}${c}…`) > width) break
    result += c
  }
  return `${result}…`
}

function text(x: number, y: number, body: string, anchor = 'middle', fill = MUTED): string {
  return `<text x="${round(x)}" y="${round(y)}" text-anchor="${anchor}" fill="${fill}">${xml(body)}</text>`
}

/** Round axis steps covering the values and, always, zero for bars. */
function ticks(low: number, high: number): number[] {
  const span = high - low || Math.abs(high) || 1
  const power = 10 ** Math.floor(Math.log10(span / 4))
  const step = [1, 2, 2.5, 5, 10].map(n => n * power).find(n => span / n <= 5)!
  const result: number[] = []
  for (let n = Math.floor(low / step); n <= Math.ceil(high / step); n++)
    result.push(Number((n * step).toPrecision(12)))
  return result
}

const label = (value: number) => value.toLocaleString('en-US', { maximumFractionDigits: 6 })

function readSeries(input: JsonRecord): Series[] {
  if (!Array.isArray(input.series)) return []
  return input.series.filter(isJsonRecord).flatMap(series => {
    if (!Array.isArray(series.values)) return []
    const values = series.values
      .slice(0, MAX_POINTS)
      .map(value => (typeof value === 'number' && Number.isFinite(value) ? value : null))
    return values.some(value => value !== null)
      ? [{ name: typeof series.name === 'string' ? series.name : '', values }]
      : []
  })
}

export function claudeChartSvg(input: JsonRecord): string | null {
  const style = String(input.style ?? '').toLowerCase()
  const bars = style === 'bar' || style === 'column'
  if (!bars && style !== 'line' && style !== 'area') return null
  const series = readSeries(input)
  // More series than distinct colours would be told apart by guesswork.
  if (!series.length || series.length > COLORS.length) return null
  const count = Math.max(...series.map(item => item.values.length))
  const named = readPath(input, 'x_axis', 'data')
  const categories = Array.from({ length: count }, (_, i) =>
    Array.isArray(named) && ['string', 'number'].includes(typeof named[i]) ? String(named[i]) : ''
  )
  const all = series.flatMap(item => item.values).filter((v): v is number => v !== null)
  const high = Math.max(...all, bars ? 0 : -Infinity)
  const low = Math.min(...all, bars ? 0 : Infinity)
  const scale = ticks(low, high)
  const [first, last] = [scale[0], scale[scale.length - 1]]
  const axisTitle = (axis: string) => {
    const title = readPath(input, axis, 'title')
    return typeof title === 'string' ? title.trim() : ''
  }

  const parts: string[] = []
  let top = 12
  if (series.length > 1) {
    let x = 16
    series.forEach(({ name }, i) => {
      const shown = clip(name, 200)
      const width = textWidth(shown) + 34
      if (x + width > WIDTH - 16 && x > 16) {
        x = 16
        top += 22
      }
      parts.push(
        `<rect x="${round(x)}" y="${top}" width="10" height="10" rx="2" fill="${COLORS[i]}"/>`,
        text(x + 16, top + 10, shown, 'start', INK)
      )
      x += width
    })
    top += 26
  }

  const slot = (WIDTH - 90) / count
  const sideways = bars && categories.some(name => textWidth(name) > slot - 8)
  // Direct labels while they stay readable; the axis covers the rest.
  const labelled = count * series.length <= 12

  if (sideways) {
    const left = Math.min(240, Math.max(...categories.map(textWidth)) + 28)
    const right = WIDTH - 60
    const at = (value: number) => left + ((value - first) / (last - first)) * (right - left)
    const thick = series.length > 1 ? 14 : 20
    const row = series.length * (thick + 2) + 16
    const bottom = top + count * row
    for (const value of scale)
      parts.push(
        `<path d="M${round(at(value))} ${top}V${bottom}" stroke="${GRID}"/>`,
        text(at(value), bottom + 18, label(value))
      )
    categories.forEach((name, i) => {
      parts.push(text(left - 10, top + i * row + row / 2 + 4, clip(name, left - 26), 'end', INK))
      series.forEach(({ values }, s) => {
        const value = values[i] ?? null
        if (value === null) return
        const y = top + i * row + 8 + s * (thick + 2)
        const [from, to] = [at(Math.min(0, value)), at(Math.max(0, value))]
        parts.push(
          `<rect x="${round(from)}" y="${round(y)}" width="${round(to - from)}" height="${thick}" rx="3" fill="${COLORS[s]}"/>`
        )
        if (labelled) parts.push(text(to + 6, y + thick / 2 + 4.5, label(value), 'start', INK))
      })
    })
    parts.push(`<path d="M${round(at(0))} ${top}V${bottom}" stroke="${MUTED}"/>`)
    return finish(parts, bottom + 30, [axisTitle('y_axis')], input)
  }

  if (axisTitle('y_axis')) {
    parts.push(text(16, top + 12, clip(axisTitle('y_axis'), WIDTH - 32), 'start'))
    top += 28
  } else top += 10
  const left = Math.max(...scale.map(value => textWidth(label(value)))) + 26
  const right = WIDTH - 20
  const bottom = top + 260
  const at = (value: number) => bottom - ((value - first) / (last - first)) * (bottom - top)
  for (const value of scale)
    parts.push(
      `<path d="M${round(left)} ${round(at(value))}H${right}" stroke="${GRID}"/>`,
      text(left - 8, at(value) + 4.5, label(value), 'end')
    )
  const width = (right - left) / count
  const every = Math.ceil((Math.max(...categories.map(textWidth), 1) + 12) / width)
  categories.forEach((name, i) => {
    if (i % every === 0)
      parts.push(text(left + (i + 0.5) * width, bottom + 20, clip(name, width * every - 4)))
  })
  if (bars) {
    const thick = Math.min(56, (width * 0.7) / series.length)
    series.forEach(({ values }, s) =>
      values.forEach((value, i) => {
        if (value === null) return
        const x = left + (i + 0.5) * width + (s - series.length / 2) * thick + 1
        const [from, to] = [at(Math.max(0, value)), at(Math.min(0, value))]
        parts.push(
          `<rect x="${round(x)}" y="${round(from)}" width="${round(Math.max(1, thick - 2))}" height="${round(to - from)}" rx="3" fill="${COLORS[s]}"/>`
        )
        if (labelled)
          parts.push(
            text(x + thick / 2 - 1, value < 0 ? to + 16 : from - 7, label(value), 'middle', INK)
          )
      })
    )
    parts.push(`<path d="M${round(left)} ${round(at(0))}H${right}" stroke="${MUTED}"/>`)
  } else {
    series.forEach(({ values }, s) => {
      let path = ''
      let pen = 'M'
      values.forEach((value, i) => {
        if (value === null) {
          pen = 'M'
          return
        }
        path += `${pen}${round(left + (i + 0.5) * width)} ${round(at(value))}`
        pen = 'L'
      })
      parts.push(
        `<path d="${path}" fill="none" stroke="${COLORS[s]}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
      )
      // A point between two gaps draws no line of its own.
      values.forEach((value, i) => {
        if (value !== null && count <= 40)
          parts.push(
            `<circle cx="${round(left + (i + 0.5) * width)}" cy="${round(at(value))}" r="4" fill="${COLORS[s]}" stroke="#fff" stroke-width="2"/>`
          )
      })
    })
  }
  return finish(parts, bottom + 34, [axisTitle('x_axis')], input)
}

function finish(parts: string[], height: number, captions: string[], input: JsonRecord): string {
  const caption = captions.filter(Boolean)[0]
  if (caption) parts.push(text(WIDTH / 2, height + 10, clip(caption, WIDTH - 40)))
  const total = height + (caption ? 26 : 6)
  const title = typeof input.title === 'string' ? `<title>${xml(input.title)}</title>` : ''
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${total}" width="${WIDTH}" height="${total}" font-family="system-ui, sans-serif" font-size="13">${title}<rect width="${WIDTH}" height="${total}" fill="#ffffff"/>${parts.join('')}</svg>`
}

/** The chart of a tool call as a titled diagram block, or null for any other block. */
export function claudeChartMarkdown(block: JsonRecord): string | null {
  if (block.type !== 'tool_use' || !/chart_display(?:_v\d+)?$/.test(String(block.name))) return null
  const svg = isJsonRecord(block.input) ? claudeChartSvg(block.input) : null
  if (!svg) return null
  const title = String(readPath(block, 'input', 'title') ?? '')
    .replace(/[\s*_`<>[\]\\]+/g, ' ')
    .trim()
  return `${title ? `**${title}**\n\n` : ''}\`\`\`svg\n${svg}\n\`\`\``
}
