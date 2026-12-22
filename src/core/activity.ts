/**
 * What an assistant was shown doing before it answered: thinking, searches,
 * opened pages and tool runs.
 *
 * Parsers always collect the steps the provider itself displays; exports add
 * them only when the user asks (`includeThinking`, `includeSearchDetails`), so
 * the default output stays the plain conversation. Sources found by a search
 * follow the same link policy as citations.
 */
import type { ActivityStep, ChatMessage, ExportOptions, MessageReference } from './types'
import { renderableMessageReferences, type RenderedMessageReference } from './message-references'
import { t, type Locale } from './i18n'

export type ActivityOptions = Pick<
  ExportOptions,
  'includeThinking' | 'includeSearchDetails' | 'referenceExportMode'
>

/** A step ready to print: labels translated, sources filtered by link policy. */
export interface ActivityView {
  kind: ActivityStep['kind']
  /** Plain-text heading of the step; may be empty for thinking. */
  label: string
  /** Short remark after the label, such as the number of results or a duration. */
  detail: string
  /** Markdown (thinking) or the source given to a code tool. */
  text: string
  output: string
  results: RenderedMessageReference[]
}

/** Longest tool output kept: enough to recognize a result, not a data dump. */
const MAX_OUTPUT = 4_000

export function activityWanted(options: ActivityOptions): boolean {
  return Boolean(options.includeThinking || options.includeSearchDetails)
}

/** `48s`, `2m 5s`, `1h 3m`; empty for unknown or sub-second durations. */
export function formatDuration(ms: number | undefined): string {
  const seconds = Math.round((ms ?? 0) / 1000)
  if (!Number.isFinite(seconds) || seconds < 1) return ''
  if (seconds < 60) return `${seconds}s`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return seconds % 60 ? `${minutes}m ${seconds % 60}s` : `${minutes}m`
  return minutes % 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes / 60}h`
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** The steps of one message the user asked for, ready to print. */
export function activityViews(
  message: Pick<ChatMessage, 'activity'>,
  options: ActivityOptions,
  locale: Locale
): ActivityView[] {
  if (!activityWanted(options) || !message.activity?.length) return []
  const views: ActivityView[] = []
  for (const step of message.activity) {
    if (!(step.kind === 'thinking' ? options.includeThinking : options.includeSearchDetails))
      continue
    const results = renderableMessageReferences(step.results, options.referenceExportMode)
    const count = step.results?.length ?? 0
    const view: ActivityView = {
      kind: step.kind,
      label: oneLine(step.title || ''),
      detail: '',
      text: (step.text || '').trim(),
      output: '',
      results
    }
    if (step.kind === 'thinking') {
      view.detail = formatDuration(step.durationMs)
      if (!view.label && !view.text) continue
    } else if (step.kind === 'search') {
      const queries = (step.queries || []).map(oneLine).filter(Boolean)
      view.label = queries.length
        ? t('Searched: {0}', locale, queries.join(' · '))
        : view.label || t('Web search', locale)
      if (count > results.length) view.detail = t('{0} results', locale, count)
    } else if (step.kind === 'open') {
      view.label = t('Opened page', locale)
      if (!results.length) {
        if (!view.text) continue
        view.label = `${view.label}: ${oneLine(view.text)}`
        view.text = ''
      }
    } else {
      view.label = view.label || t('Tool', locale)
      const output = (step.output || '').trim()
      view.output = output.length > MAX_OUTPUT ? `${output.slice(0, MAX_OUTPUT)}\n…` : output
    }
    views.push(view)
  }
  return views
}

/** Heading of the whole block: names what it holds, with the total thinking time. */
export function activityHeading(
  message: Pick<ChatMessage, 'activity'>,
  views: ActivityView[],
  locale: Locale
): string {
  if (!views.some(view => view.kind === 'thinking')) return t('Search and tools', locale)
  const total = (message.activity || []).reduce(
    (sum, step) => sum + (step.kind === 'thinking' ? (step.durationMs ?? 0) : 0),
    0
  )
  const duration = formatDuration(total)
  return `${t('Thinking process', locale)}${duration ? ` · ${duration}` : ''}`
}

function fence(code: string): string[] {
  const longest = Math.max(2, ...Array.from(code.matchAll(/`+/g), run => run[0].length))
  const marker = '`'.repeat(longest + 1)
  return [marker, ...code.split('\n'), marker]
}

const escapeLabel = (text: string) => text.replace(/[\\[\]()*_<>`]/g, c => `\\${c}`)

/**
 * The block as one Markdown quote. A quote reads as a side note in every
 * viewer; `<details>` would show raw tags in many note apps.
 */
export function activityMarkdown(
  message: Pick<ChatMessage, 'activity'>,
  options: ActivityOptions,
  locale: Locale
): string[] {
  const views = activityViews(message, options, locale)
  if (!views.length) return []
  const lines = [`**${activityHeading(message, views, locale)}**`]
  for (const view of views) {
    lines.push('')
    if (view.kind === 'thinking') {
      if (view.label) lines.push(`**${escapeLabel(view.label)}**`)
      if (view.label && view.text) lines.push('')
      // Headings inside a quote would show up in the document outline.
      if (view.text) lines.push(...view.text.replace(/^#{1,6}\s+(.+)$/gm, '**$1**').split('\n'))
      continue
    }
    lines.push(`*${escapeLabel(view.label)}*${view.detail ? ` — ${view.detail}` : ''}`)
    if (view.text) lines.push('', ...fence(view.text))
    if (view.output) lines.push('', ...fence(view.output))
    if (view.results.length) {
      lines.push('')
      for (const result of view.results) {
        const title = escapeLabel(result.title)
        const url = result.url?.replace(/[()\s]/g, c =>
          c === '(' ? '%28' : c === ')' ? '%29' : '%20'
        )
        lines.push(url ? `- [${title}](${url})` : `- ${title}`)
      }
    }
  }
  return lines.map(line => (line ? `> ${line}` : '>'))
}

/** Redact every string of a message's steps for a share copy; links are dropped. */
export function redactActivity(
  steps: ActivityStep[] | undefined,
  redact: (text: string) => string
): ActivityStep[] | undefined {
  const text = (value: string | undefined) => (value === undefined ? undefined : redact(value))
  return steps?.map(step => ({
    ...step,
    title: text(step.title),
    text: text(step.text),
    output: text(step.output),
    queries: step.queries?.map(redact),
    results: step.results?.map((reference): MessageReference => ({
      ...reference,
      title: redact(reference.title),
      url: undefined,
      source: text(reference.source)
    }))
  }))
}
