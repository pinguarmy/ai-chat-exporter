// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { normalizeChatGptReferences } from '../../../src/providers/chatgpt-references'
import {
  CHART_MAX_ROWS,
  renderChartWidget,
  rewriteWritingDirectives
} from '../../../src/providers/chatgpt-widgets'
import { renderCitationContent } from '../../../src/core/message-references'
import { formatHtmlContent } from '../../../src/core/export-html'

// Synthetic payloads only. The widget shapes are reverse-engineered from a
// third-party exporter and do not occur in the captured real fixture.
const cite = (n: number) => `\uE200cite\uE202turn0search${n}\uE201`
const source = (n: number) => ({
  type: 'webpage',
  matched_text: cite(n),
  items: [{ title: `Source ${n}`, url: `https://example.com/${n}`, ref_id: `turn0search${n}` }]
})
const widgetMarker = (name: string) => `\uE200widget\uE202${name}\uE201`
const widget = (name: string, data: unknown, extra: Record<string, unknown> = {}) => ({
  type: 'client_defined_widget',
  matched_text: widgetMarker(name),
  data,
  ...extra
})
const chart = (content: unknown) => ({ widget_type: 'charts_widget_v2', content })
const salesChart = {
  meta: { description: 'Monthly sales' },
  xKey: 'month',
  series: [
    { dataKey: 'revenue', label: 'Revenue', valueSuffix: ' k' },
    { dataKey: 'growth', label: 'Growth', valueSuffix: '%' }
  ],
  data: [
    { month: 'Jan', revenue: 10, growth: 1.5 },
    { month: 'Feb', revenue: 12, growth: 'n|a' }
  ],
  formattedData: [{ revenue: '$10k' }, {}]
}
const PRIVATE_USE = /[\uE000-\uF8FF]/

function spansMatchLabels(result: ReturnType<typeof normalizeChatGptReferences>) {
  for (const span of result.citationSpans ?? []) {
    const label = span.referenceIndexes.map(i => `[${result.references![i].title}]`).join(' ')
    expect(result.content.slice(span.start, span.end)).toBe(label)
  }
}

describe('charts_widget_v2', () => {
  it('renders description and table between cited sentences with consistent spans', () => {
    const text = `First claim ${cite(0)}. ${widgetMarker('c')} Second claim ${cite(1)}.`
    const result = normalizeChatGptReferences(text, [
      source(0),
      widget('c', chart(salesChart)),
      source(1)
    ])
    expect(result.content).toBe(
      [
        'First claim [Source 0].',
        '',
        'Monthly sales',
        '',
        '| month | Revenue | Growth |',
        '| --- | --- | --- |',
        '| Jan | $10k | 1.5% |',
        '| Feb | 12 k | n\\|a |',
        '',
        'Second claim [Source 1].'
      ].join('\n')
    )
    expect(result.citationSpans).toHaveLength(2)
    spansMatchLabels(result)
    expect(result.referenceDiagnostics).toBeUndefined()
    const linked = renderCitationContent({ id: 'a', role: 'assistant', ...result }, 'safe-links')
    expect(linked).toContain('First claim [Source 0](https://example.com/0).')
    expect(linked).toContain('Second claim [Source 1](https://example.com/1).')
    expect(linked).toContain('| Jan | $10k | 1.5% |')
    expect(PRIVATE_USE.test(result.content)).toBe(false)
  })

  it('states truncated rows and series explicitly', () => {
    const series = Array.from({ length: 12 }, (_, i) => ({ dataKey: `s${i}`, label: `S${i}` }))
    const data = Array.from({ length: CHART_MAX_ROWS + 50 }, (_, i) => ({ x: i, s0: i }))
    const { table } = renderChartWidget({ xKey: 'x', series, data })
    const lines = table!.split('\n')
    expect(lines[0]).toBe(
      `| x | ${series
        .slice(0, 10)
        .map(s => s.label)
        .join(' | ')} | … (+2) |`
    )
    expect(lines).toHaveLength(2 + CHART_MAX_ROWS + 1)
    expect(lines.at(-1)).toMatch(/^\| … \(\+50\) \| … \|/)
    expect(lines.at(-2)).toMatch(/^\| 99 \| 99 \| /)
  })

  it('keeps only description or alt text for malformed charts, never raw JSON', () => {
    for (const content of [
      { ...salesChart, xKey: undefined },
      { ...salesChart, series: [{ label: 'no key' }, 'x'] },
      { ...salesChart, data: 'x', formattedData: null }
    ]) {
      const result = normalizeChatGptReferences(`A ${widgetMarker('c')} B`, [
        widget('c', chart(content))
      ])
      expect(result.content).toBe('A Monthly sales B')
    }
    const alt = normalizeChatGptReferences(`A ${widgetMarker('c')} B`, [
      widget('c', chart(null), { alt: 'Sales chart' })
    ])
    expect(alt.content).toBe('A Sales chart B')
    const empty = normalizeChatGptReferences(`A ${widgetMarker('c')} B`, [
      widget('c', { widget_type: 'charts_widget_v2' })
    ])
    expect(empty.content).toBe('A  B')
    expect(empty.referenceDiagnostics).toBeUndefined()
  })

  it('renders as a semantic table in the HTML/PDF path', () => {
    const { content } = normalizeChatGptReferences(widgetMarker('c'), [
      widget('c', chart(salesChart))
    ])
    const html = formatHtmlContent(content)
    expect(html).toContain('<table')
    expect(html).toContain('n|a')
  })
})

describe('writing blocks', () => {
  it('replaces the directive with a bold subject and the body', () => {
    const text =
      'Draft:\n:::writing{variant="email" subject="Re: \\"Q3\\" *plan*"}\nHi team,\n\nSee below.\n:::\nDone.'
    expect(rewriteWritingDirectives(text)).toBe(
      'Draft:\n\n**Re: "Q3" \\*plan\\***\n\nHi team,\n\nSee below.\n\nDone.'
    )
  })
  it('handles missing subjects, unclosed blocks, inline bodies and keeps fenced examples', () => {
    expect(rewriteWritingDirectives(':::writing\nBody\n:::')).toBe('Body')
    expect(rewriteWritingDirectives(':::writing{subject="S"} Body\nmore')).toBe(
      '**S**\n\nBody\nmore'
    )
    expect(rewriteWritingDirectives(':::writing{subject="a}b"}\n```\n:::\n```\n:::')).toBe(
      '**a}b**\n\n```\n:::\n```'
    )
    const fenced = '```md\n:::writing{subject="S"}\nx\n:::\n```'
    expect(rewriteWritingDirectives(fenced)).toBe(fenced)
    expect(rewriteWritingDirectives(':::writing_tool\nx')).toBe(':::writing_tool\nx')
  })
  it('keeps citation offsets inside and around a writing block', () => {
    const text = `Intro ${cite(0)}\n:::writing{subject="Hello"}\nBody ${cite(1)}\n:::\nOutro ${cite(0)}`
    const result = normalizeChatGptReferences(text, [source(0), source(1)])
    expect(result.content).toBe(
      'Intro [Source 0]\n\n**Hello**\n\nBody [Source 1]\n\nOutro [Source 0]'
    )
    expect(result.citationSpans).toHaveLength(3)
    spansMatchLabels(result)
  })
  it('renders writing_block widgets in the same form', () => {
    const result = normalizeChatGptReferences(`Here: ${widgetMarker('w')}`, [
      widget('w', { widget_type: 'writing_block', subject: 'Hi', content: 'Dear Sam,\nThanks.' })
    ])
    expect(result.content).toBe('Here:\n\n**Hi**\n\nDear Sam,\nThanks.')
    const missing = normalizeChatGptReferences(`Here: ${widgetMarker('w')}`, [
      widget('w', { widget_type: 'writing_block', content: 42 })
    ])
    expect(missing.content).toBe('Here:')
    const html = formatHtmlContent(result.content)
    expect(html).toContain('<strong>Hi</strong>')
  })
})

describe('other widgets and display-only references', () => {
  it('removes code_block and unknown widget markers, keeping alt text', () => {
    const text = `${widgetMarker('code')}\n\`\`\`js\nrun()\n\`\`\`\nThen ${widgetMarker('x')}.`
    const result = normalizeChatGptReferences(text, [
      widget('code', { widget_type: 'code_block', code: 'run()' }),
      widget('x', { widget_type: 'future_widget', payload: { a: 1 } }, { alt: 'a map' })
    ])
    expect(result.content).toBe('```js\nrun()\n```\nThen a map.')
    expect(result.references).toBeUndefined()
    expect(result.referenceDiagnostics).toBeUndefined()
  })

  it('links image carousel source pages through the reference policy', () => {
    const marker = '\uE200i\uE202turn0image0\uE201'
    const result = normalizeChatGptReferences(`Look ${marker} here`, [
      {
        type: 'image_group',
        matched_text: marker,
        images: [
          {
            title: 'Cat',
            url: 'https://cats.example/page',
            content_url: 'https://img.example/c.jpg'
          },
          { title: 'Bad', url: 'javascript:alert(1)' },
          { title: 'Plain', url: 'http://insecure.example/' },
          'junk'
        ]
      }
    ])
    expect(result.content).toBe('Look [Cat] here')
    expect(result.references).toEqual([
      { type: 'web', title: 'Cat', url: 'https://cats.example/page', private: false }
    ])
    const message = { id: 'a', role: 'assistant' as const, ...result }
    expect(renderCitationContent(message, 'off')).toBe('Look  here')
    expect(renderCitationContent(message, 'safe-links')).toBe(
      'Look [Cat](https://cats.example/page) here'
    )
    expect(JSON.stringify(result)).not.toContain('img.example')
  })

  it('removes empty image groups, footnotes and nav lists cleanly and keeps alt text', () => {
    const m = (n: string) => `\uE200${n}\uE201`
    const result = normalizeChatGptReferences(`A${m('i')} B${m('f')} C${m('n')} D ${m('alt')}`, [
      { type: 'image_v2', matched_text: m('i'), images: [] },
      { type: 'sources_footnote', matched_text: m('f') },
      { type: 'nav_list', matched_text: m('n'), items: [] },
      { type: 'alt_text', matched_text: m('alt'), alt: '(a chart)' }
    ])
    expect(result.content).toBe('A B C D (a chart)')
    expect(result.referenceDiagnostics).toBeUndefined()
  })

  it('strips stray marker characters outside code and shifts spans after a leading marker', () => {
    const result = normalizeChatGptReferences(
      `${widgetMarker('x')} Hi\uE202 there ${cite(0)} \`\uE202\``,
      [widget('x', { widget_type: 'unknown' }), source(0)]
    )
    expect(result.content).toBe('Hi there [Source 0] `\uE202`')
    spansMatchLabels(result)
  })

  it('keeps unresolved citations reported as before', () => {
    const result = normalizeChatGptReferences(`x ${cite(5)}`, [])
    expect(result.content).toBe('x [Unresolved reference]')
    expect(result.referenceDiagnostics).toHaveLength(1)
  })
})
