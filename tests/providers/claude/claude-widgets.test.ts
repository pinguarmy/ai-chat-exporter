// @vitest-environment jsdom
// Synthetic blocks in the shapes Claude's web chat sent in December 2026.
import { describe, expect, it } from 'vitest'
import { extractClaudeActivity } from '../../../src/providers/claude-activity'
import { ClaudeArtifactCollector } from '../../../src/providers/claude-artifact'
import { claudeChartSvg } from '../../../src/providers/claude-chart'
import { extractClaudeMessageMarkdown } from '../../../src/providers/claude-rich-text'

const chart = {
  title: 'Tea <prices>',
  style: 'bar',
  series: [{ name: 'Pot', values: [4.2, 5.8, 7.5] }],
  x_axis: { data: ['Cloud', 'Laurel', 'Celadon'] },
  y_axis: { title: 'Pounds' }
}

function collect(...blocks: Array<[string, Record<string, unknown>]>) {
  const collector = new ClaudeArtifactCollector()
  for (const [name, input] of blocks) collector.addBlock({ type: 'tool_use', name, input })
  return collector.artifacts
}

describe('Claude chart widget', () => {
  it('becomes a drawing in its place, with every value and label', () => {
    const content = extractClaudeMessageMarkdown({
      content: [
        { type: 'text', text: 'Before' },
        { type: 'tool_use', name: 'mcp__widgets__chart_display_v0', input: chart },
        { type: 'text', text: 'After' }
      ]
    })
    const [, source] = /^Before\n\n\*\*Tea prices\*\*\n\n```svg\n(.+)\n```\n\nAfter$/.exec(content)!
    const svg = new DOMParser().parseFromString(source, 'image/svg+xml')
    const texts = Array.from(svg.querySelectorAll('text'), node => node.textContent)
    expect(texts).toEqual(
      expect.arrayContaining(['Cloud', 'Laurel', 'Celadon', '4.2', '5.8', '7.5', 'Pounds'])
    )
    const bars = Array.from(svg.querySelectorAll('rect[rx="3"]'), bar =>
      Number(bar.getAttribute('height'))
    )
    expect(bars).toHaveLength(3)
    expect(bars[2] / bars[0]).toBeCloseTo(7.5 / 4.2, 1)
  })

  it('leaves a gap for a missing value of a line', () => {
    const svg = claudeChartSvg({
      style: 'line',
      series: [{ name: 'Tea', values: [1, 2, null, 4, 5] }],
      x_axis: { data: [1, 2, 3, 4, 5] }
    })!
    expect(/<path d="(M[^"]+)" fill="none"/.exec(svg)![1].match(/M/g)).toHaveLength(2)
  })

  it('draws nothing it cannot read', () => {
    for (const input of [
      {},
      { ...chart, style: 'pie' },
      { ...chart, series: [] },
      { ...chart, series: [{ name: 'Pot', values: ['4', null] }] },
      { ...chart, series: Array.from({ length: 9 }, () => chart.series[0]) }
    ])
      expect(claudeChartSvg(input)).toBeNull()
  })
})

describe('Claude files and pages', () => {
  it('keeps the edited file under the title it was published with', () => {
    expect(
      collect(
        ['Write', { file_path: '/home/claude/index.html', content: '<h1>Tip</h1><p>Tip</p>' }],
        ['Edit', { file_path: '/home/claude/index.html', old_string: 'Tip', new_string: 'Bill' }],
        [
          'mcp__claude-artifacts__publish_files',
          { title: 'Tip page', files: [{ as: 'index.html', path: '/home/claude/index.html' }] }
        ]
      )
    ).toEqual([
      expect.objectContaining({
        title: 'Tip page',
        type: 'html',
        content: '<h1>Bill</h1><p>Tip</p>'
      })
    ])
  })

  it('never exports what was sent to a connector', () => {
    expect(collect(['mcp__crm__save_note', { id: 'n1', content: 'private' }])).toEqual([])
  })
})

describe('Claude search steps', () => {
  it('reads the pages of a search and hides housekeeping', () => {
    expect(
      extractClaudeActivity([
        { type: 'tool_use', id: 'a', name: 'WebSearch', input: { query: 'tea' } },
        { type: 'tool_use', id: 'b', name: 'ToolSearch', input: { query: 'x' } },
        { type: 'tool_use', id: 'c', name: 'mcp__crm__find_contact', input: { name: 'private' } },
        {
          type: 'tool_result',
          tool_use_id: 'a',
          content: [
            {
              type: 'text',
              text: 'Tea\nhttps://example.com/tea\n\nGreen tea\nhttps://example.com/green\n'
            }
          ]
        }
      ])
    ).toEqual([
      {
        kind: 'search',
        queries: ['tea'],
        results: [
          expect.objectContaining({ title: 'Tea', url: 'https://example.com/tea' }),
          expect.objectContaining({ title: 'Green tea', url: 'https://example.com/green' })
        ]
      },
      { kind: 'tool', title: 'crm: find contact' }
    ])
  })
})
