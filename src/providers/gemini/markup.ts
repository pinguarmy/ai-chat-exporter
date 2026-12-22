/**
 * Gemini's own markup inside a reply's Markdown.
 *
 * Observed in real exports: `<Image alt src="image_generation_content/<id>"/>`,
 * `<GenerateWidget …>` holding the instructions Gemini wrote for an inline
 * visualization, `<ElicitationsGroup>` with follow-up suggestions, and
 * `http://googleusercontent.com/immersive_entry_chip/N` where a Canvas or a
 * research report opens. None of it is meant to be read as text.
 */

const PLAN_CHIP =
  /[ \t]*https?:\/\/googleusercontent\.com\/deep_research_confirmation_content\/\d+[ \t]*/g

const CHIP = /https?:\/\/googleusercontent\.com\/immersive_entry_chip\/(\d+)/g

function attributes(source: string): Record<string, string> {
  const result: Record<string, string> = {}
  for (const [, name, double, single] of source.matchAll(/([A-Za-z_]+)=(?:"([^"]*)"|'([^']*)')/g))
    result[name.toLowerCase()] = (double ?? single)
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'")
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&amp;/g, '&')
  return result
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim()

/** What a reply shows in place of one `<GenerateWidget>`. */
export interface GeminiWidget {
  /** `component_placeholder_id`, which the page of the widget is stored under. */
  id: string
  title: string
}

/** One line of what the visualization shows: the idea Gemini noted for it. */
function widgetNote(body: string, title: string | undefined): string {
  const idea = /\*\*Idea:\*\*\s*(.+)/.exec(body)?.[1] ?? ''
  const text = oneLine(idea).slice(0, 400)
  if (title) return `\n\n> **${title}** (interactive)${text ? ` — ${text}` : ''}\n\n`
  return `\n\n> **Interactive chart (only on Gemini)**${text ? ` — ${text}` : ''}\n\n`
}

function followUps(attrs: string, body: string): string {
  const labels = [...body.matchAll(/<Elicitation\b((?:"[^"]*"|'[^']*'|[^"'>])*)>/g)]
    .map(match => oneLine(attributes(match[1]).label || ''))
    .filter(Boolean)
  if (!labels.length) return ''
  const message = oneLine(attributes(attrs).message || '')
  return `\n\n${message ? `${message}\n\n` : ''}${labels.map(label => `- ${label}`).join('\n')}\n\n`
}

const ATTRS = String.raw`((?:"[^"]*"|'[^']*'|[^"'>])*)`

/** Replace Gemini components by what they mean to a reader; code stays as is. */
export function renderGeminiMarkup(text: string, widgets: GeminiWidget[] = []): string {
  if (!/<(?:Image|GenerateWidget|ElicitationsGroup|Elicitation)\b/.test(text)) return text
  // The widget instructions may hold fences of their own, so they go first.
  const withoutBlocks = text
    .replace(
      new RegExp(
        String.raw`^[ \t]*<GenerateWidget\b${ATTRS}>([\s\S]*?)^[ \t]*</GenerateWidget>`,
        'gm'
      ),
      (_match, attrs: string, body: string) => {
        const id = attributes(attrs).component_placeholder_id
        return widgetNote(body, widgets.find(widget => id && widget.id === id)?.title)
      }
    )
    .replace(
      new RegExp(
        String.raw`^[ \t]*<ElicitationsGroup\b${ATTRS}>([\s\S]*?)</ElicitationsGroup>`,
        'gm'
      ),
      (_match, attrs: string, body: string) => followUps(attrs, body)
    )
  let imageIndex = 0
  return withoutBlocks
    .replace(
      new RegExp(
        String.raw`^[ \t]*(\`{3,}|~{3,})[\s\S]*?^[ \t]*\1[ \t]*$|\`[^\`\n]+\`|<Image\b${ATTRS}>`,
        'gm'
      ),
      (match: string, _fence, attrs: string | undefined) => {
        if (attrs === undefined) return match
        const { alt = '', src = '' } = attributes(attrs)
        const label = oneLine(alt).replace(/[[\]]/g, ' ')
        // The number is an id, not a position: images follow document order.
        if (/^(?:https?:\/\/googleusercontent\.com\/)?image_generation_content\/\d+$/.test(src))
          return `![${label}](http://googleusercontent.com/image_generation_content/${imageIndex++})`
        return /^https:\/\/[^\s()]+$/.test(src) ? `![${label}](${src})` : label
      }
    )
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Replace the card that asks to confirm a research plan by the plan itself. */
export function replaceGeminiPlanChip(text: string, plan: string | undefined): string {
  let used = false
  return text
    .replace(PLAN_CHIP, () => {
      if (used || !plan) return ''
      used = true
      return `\n\n${plan}\n\n`
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/**
 * Replace the chips that open a Canvas by the document's name, or by a short
 * note when Gemini's data did not include that document.
 */
export function replaceGeminiChips(text: string, titles: Array<string | undefined>): string {
  return text.replace(CHIP, (_match, index: string) => {
    const title = titles[Number(index)]
    return title
      ? `> **${oneLine(title).replace(/[*[\]]/g, ' ')}**`
      : '> **Canvas** — its content was not part of the data Gemini returned. Open the chat to view or download it.'
  })
}
