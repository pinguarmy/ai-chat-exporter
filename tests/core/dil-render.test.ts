import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { colorEmoji, renderDilMarkdown, renderDilMarkdownDetailed } from '../../src/core/dil-render'
import { isDiagramFence } from '../../src/core/svg-diagram'

// SYNTHETIC fixture: same constructs as one real Intelligent UI reply, invented content.
const FIXTURE = join(process.cwd(), 'tests/fixtures/chatgpt-intelligent-ui')
const parts = readFileSync(join(FIXTURE, 'synthetic-spring-parts.txt'), 'utf8')
const metadata: unknown = JSON.parse(
  readFileSync(join(FIXTURE, 'synthetic-spring-metadata.json'), 'utf8')
)

function render(source: string, meta: unknown = {}): string {
  const result = renderDilMarkdownDetailed(source, meta)
  if (result.markdown === null) throw new Error(`render failed: ${result.reason}`)
  return result.markdown
}

function svgFences(markdown: string): string[] {
  return Array.from(markdown.matchAll(/^```svg\n(.*)\n```$/gm), match => match[1])
}

describe('renderDilMarkdown on the synthetic Intelligent UI sample', () => {
  const markdown = render(parts, metadata)

  it('keeps top-level Markdown, math, tables and lists byte for byte', () => {
    expect(markdown.startsWith('# Why does a spring have a restoring force?\n\n')).toBe(true)
    expect(markdown).toContain('\\[\nF=-kx,\\qquad U=\\frac{1}{2}kx^{2}\n\\]')
    expect(markdown).toContain('| \\(k\\) | stiffness |\n| \\(x\\) | stretch |')
    expect(markdown).toContain('You may recognise the straight line \\(y=mx\\).')
    expect(markdown).toContain('\\[\n\\frac{dU}{dx}=kx\n\\]')
    expect(markdown).toContain(
      '**Key points:**\n\n- Stiffness sets the slope.\n- Energy is the area under the line.'
    )
  })

  it('leaves no component markup, declarations or fallback placeholders', () => {
    for (const leftover of [
      '{@body',
      '<card',
      '<grid',
      '<row',
      '<slider',
      'AsyncImage',
      '{#if',
      '{/each',
      'unavailable',
      'Unresolved reference',
      'NaN',
      'undefined'
    ])
      expect(markdown).not.toContain(leftover)
  })

  it('shows sliders with the saved view_state value, not the initial one', () => {
    expect(markdown).toContain('Stiffness **20 N/m** · *slider 10–50, step 5*')
    // `d` is declared with 4 and saved as 5.
    expect(markdown).toContain(
      '| Stretch **5 cm** · *slider 1–10* | Mass **2 kg** · *slider 1–10* |'
    )
    expect(markdown).toContain('Stretch **5 cm**')
    expect(markdown).toContain('Stiffness **20 N/m**')
  })

  it('evaluates derived values, conditional text and the chosen {#if} branch', () => {
    expect(markdown).toContain('| Force<br>**100 N** | Over the limit by<br>**20 N** |')
    expect(markdown).toContain('Over the limit by<br>**20 N**')
    expect(markdown).toContain('**Too much**\n\nThis spring would be over-stretched.')
    expect(markdown).not.toContain('Exactly at the rated force.')
    expect(markdown).toContain('\\[\n20\\times5=100>80\n\\]')
    // Second card: the first branch for `scenario === "stiffer"`, dedented.
    expect(markdown).toContain(
      '**Steeper line**\n\nA stiffer spring needs more force for the same stretch.'
    )
    expect(markdown).not.toContain('Flatter line')
  })

  it('renders the selected segmented-control option and legend swatches', () => {
    expect(markdown).toContain('**[Stiffer]** · Softer · Longer')
    expect(markdown).toContain('🔵 Force line · 🟢 Stored energy · 🔴 Out of range')
    expect(markdown).toContain('⚪ Original · 🟢 New')
    expect(markdown).toContain('Slope \\(k\\) · Area \\(\\frac{1}{2}kx^{2}\\)')
    expect(markdown).toContain('\n↕\n')
    expect(markdown).not.toContain('Reset model')
  })

  it('resolves AsyncImage tags to the thumbnail images by query', () => {
    expect(markdown).toContain(
      '![Soft coil spring](https://images.openai.com/static-rsc-4/SYNTHETIC-soft-thumb?purpose=inline#ace-max-width=340)<br>**Soft spring (A)**<br>**20 N/m**<br>per metre | '
    )
    expect(markdown).toContain(
      '![Industrial spring](https://images.openai.com/static-rsc-4/SYNTHETIC-stiff-thumb?purpose=inline#ace-max-width=340)'
    )
    expect(markdown).toContain(
      '![Single spring](https://images.openai.com/static-rsc-4/SYNTHETIC-single-thumb?purpose=inline#ace-max-width=152) | **+1 cm** more stretch |'
    )
  })

  it('emits each chart as a one-line static SVG diagram fence', () => {
    const svgs = svgFences(markdown)
    expect(svgs).toHaveLength(4)
    for (const svg of svgs) {
      expect(isDiagramFence('svg', svg)).toBe(true)
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox=')).toBe(true)
      expect(svg).not.toMatch(/[{}]|NaN|Infinity|strokeWidth|textAnchor|fontSize|on[A-Z]|className/)
    }
    const [spring, , scenario, energy] = svgs
    // {#each} over six ticks: x labels and computed y labels.
    for (const label of ['>0<', '>1.2<', '>2.4<', '>3.6<', '>4.8<', '>6<', '>24<', '>120<'])
      expect(spring).toContain(label)
    expect(spring).toContain('stroke-width="2.7"')
    expect(spring).toContain('text-anchor="middle"')
    expect(spring).toContain('stroke-dasharray="4 4"')
    // force = 100 > 80 picks the warning colour.
    expect(spring).toContain(
      '<circle cx="264.6666666666667" cy="59.333333333333314" r="6" fill="#dc2626"'
    )
    expect(spring).toContain('width="340" height="284"')
    expect(scenario).toContain('d="M36 205 L216 40"')
    expect(scenario).toContain('d="M124 134 L151 99"')
    expect(scenario).not.toContain('Q220 176')
    // Three curves of 181 points each, from a block-bodied arrow function.
    const curves = Array.from(energy.matchAll(/<path d="(M45,[^"]*)"/g), match => match[1])
    expect(curves).toHaveLength(3)
    for (const d of curves) expect(d.split(' ')).toHaveLength(181)
    expect(energy).toContain('stroke="#16a34a" stroke-width="2.5" fill="none" opacity="1"')
  })

  it('renders the same output for the same input', () => {
    expect(render(parts, metadata)).toBe(markdown)
  })
})

describe('renderDilMarkdown constructs', () => {
  it('uses the initial state when view_state is missing or has another type', () => {
    const source =
      '{@body const [n,setN]=DIL.useState(3)}\n<card>\n  <slider value={n} min={1} max={9} onChange={setN}/>\n</card>'
    expect(render(source)).toBe('*Slider: 3 (range 1–9)*')
    expect(render(source, { view_state: { root: { n: '7' } } })).toBe('*Slider: 3 (range 1–9)*')
    expect(render(source, { view_state: { root: { n: 7 } } })).toBe('*Slider: 7 (range 1–9)*')
  })

  it('interpolates top-level braces only when they read declared names', () => {
    const source =
      '{@body const total=12.5}\nTotal: £{total}. Sets {a, b} and $x^{2}$ stay, as does {2} and {missing}.\n<card><caption>x</caption></card>'
    expect(render(source)).toBe(
      'Total: £12.5. Sets {a, b} and $x^{2}$ stay, as does {2} and {missing}.\n\nx'
    )
  })

  it('never interprets code spans, fences or math', () => {
    const source =
      '{@body const k=1}\n`{k}` and \\({k}\\)\n\n```js\nconst a = {k}\n<card>\n```\n\n<card><caption>{k}</caption></card>'
    expect(render(source)).toBe('`{k}` and \\({k}\\)\n\n```js\nconst a = {k}\n<card>\n```\n\n1')
  })

  it('renders else-if chains and each loops at the top level', () => {
    const source =
      '{@body const [n,s]=DIL.useState(2)}\n{#if n===1}\nOne\n{:else if n===2}\nTwo\n{:else}\nMany\n{/if}\n{#each [1,2] as v, i}\n- {v}:{i}\n{/each}\n<card><divider/></card>'
    expect(render(source)).toBe('Two\n- 1:0\n- 2:1\n\n---')
  })

  it('renders math, badges, labels and unknown lowercase wrappers', () => {
    const source =
      '<card>\n  <math value="\\\\frac{1}{2}"/>\n  <row><badge>New</badge><label>Label</label><math block value="x^2"/></row>\n  <stack><title>Inside</title></stack>\n</card>'
    expect(render(source)).toBe(
      '\\(\\frac{1}{2}\\)\n\n**New** Label\n\n\\[\nx^2\n\\]\n\n**Inside**'
    )
  })

  it('drops unresolved images silently', () => {
    expect(render('<card>\n  <AsyncImage query="nothing"/>\n  Text\n</card>')).toBe('Text')
  })

  it('maps colours to the nearest circle emoji', () => {
    expect(colorEmoji('#2563eb')).toBe('🔵')
    expect(colorEmoji('#16a34a')).toBe('🟢')
    expect(colorEmoji('#ef4444')).toBe('🔴')
    expect(colorEmoji('#f59e0b')).toBe('🟠')
    expect(colorEmoji('#facc15')).toBe('🟡')
    expect(colorEmoji('#7c3aed')).toBe('🟣')
    expect(colorEmoji('#78350f')).toBe('🟤')
    expect(colorEmoji('#111827')).toBe('⚫')
    expect(colorEmoji('#94a3b8')).toBe('⚪')
    expect(colorEmoji('surface-secondary')).toBeNull()
  })
})

describe('renderDilMarkdown failures return null (callers fall back)', () => {
  it.each([
    ['unknown PascalCase component', '<card><Chart data={x}/></card>'],
    ['unknown top-level component', 'Intro\n<carousel items={products} />'],
    ['unknown identifier in a component', '<card><caption>{nope}</caption></card>'],
    ['unsupported block', '<card>{#await p}x{/await}</card>'],
    ['unclosed component', '<card><caption>x</caption>'],
    ['mismatched closing tag', '<card><row>x</card></row>'],
    ['declaration inside a loop', '{#each [1] as i}\n{@body const x=1}\n{/each}<card/>'],
    ['NaN in a chart', '<svg viewBox="0 0 1 1"><line x1={0/0}/></svg>'],
    ['Infinity in a chart', '<svg viewBox="0 0 1 1"><path d={`M${1/0} 0`}/></svg>'],
    ['object rendered as text', '<card><caption>{({a:1})}</caption></card>'],
    ['calling a state setter', '{@body const [a,b]=DIL.useState(1)}\n<card>{b(2)}</card>'],
    [
      'setter used as a value',
      '{@body const [a,b]=DIL.useState(1)}\n<card><math value={b}/></card>'
    ],
    ['empty output', '<card><spacer/></card>']
  ])('%s', (_name, source) => {
    expect(renderDilMarkdown(source, {})).toBeNull()
  })

  it('names the failed invariant without reply content', () => {
    const result = renderDilMarkdownDetailed('<card><caption>{secretName}</caption></card>', {})
    expect(result.markdown).toBeNull()
    expect('reason' in result && result.reason).toBe('Unknown identifier')
  })

  it('never evaluates event handlers', () => {
    const source =
      '<card>\n  <button onClick={()=>{while(true){}}}>Go</button>\n  <slider value={1} onChange={x=>"x".repeat(1e9)}/>\n</card>'
    expect(render(source)).toBe('*Slider: 1*')
  })

  it('returns null quickly for hostile markup', () => {
    const started = Date.now()
    const hostile = [
      '<card>{Array.from({length:1e9}).length}</card>',
      '<card>{"x".repeat(1e9)}</card>',
      '<card>{"".constructor.constructor("return globalThis")()}</card>',
      '<card>{((f)=>f(f))((f)=>f(f))}</card>',
      '{@body const f=n=>f(n+1)}\n<card>{f(0)}</card>',
      `<card>{Array.from({length:9999},()=>Array.from({length:9999},()=>1).join("")).join("")}</card>`,
      '<card>' + '<box>'.repeat(200) + 'x' + '</box>'.repeat(200) + '</card>',
      '<card>' + '{#if true}'.repeat(5000) + '</card>',
      `<svg viewBox="0 0 1 1">{#each Array.from({length:9999},(_,i)=>i) as i}{#each Array.from({length:9999},(_,j)=>j) as j}<rect x={i} y={j}/>{/each}{/each}</svg>`,
      '<card>' + 'x'.repeat(300_000) + '</card>'
    ]
    for (const source of hostile)
      expect(renderDilMarkdown(source, {}), source.slice(0, 60)).toBeNull()
    expect(Date.now() - started).toBeLessThan(5000)
  })
})

describe('renderDilMarkdown components seen in real replies (synthetic text)', () => {
  const md = (source: string) => renderDilMarkdown(source, {})

  it('accepts unquoted attribute values', () => {
    expect(md('<row align=start gap=0><text>Hi</text></row>')).toBe('Hi')
  })

  it('renders component tables as Markdown tables', () => {
    expect(
      md(
        '<table><table-row><table-cell>Name</table-cell><table-cell align="end">Price</table-cell></table-row>' +
          '{#each [{n:"Tea",p:1200}] as row}<table-row><table-cell>{row.n}</table-cell>' +
          '<table-cell align="end">{row.p.toLocaleString()}</table-cell></table-row>{/each}</table>'
      )
    ).toBe('| Name | Price |\n| --- | ---: |\n| Tea | 1,200 |')
  })

  it('keeps a web link of a button and drops other buttons', () => {
    expect(
      md('<card><button onClick={()=>GenUI.openUrl("https://example.com/a")}>Open</button></card>')
    ).toBe('[Open](https://example.com/a)')
    expect(
      md('<card>Text <button onClick={()=>GenUI.openUrl("javascript:x")}>Bad</button></card>')
    ).toBe('Text')
  })

  it('evaluates spread, destructuring and numeric formatting', () => {
    expect(
      md(
        '{@body const xs = [...[1,2], 3]}\n<text>{xs.map((x,i)=>[x,i]).map(([a,b])=>a*b).join("/")}</text>'
      )
    ).toBe('0/2/6')
  })

  it('renders lists, checkboxes and a single-source citation', () => {
    const markdown = render(
      [
        '{@body const [done,setDone] = DIL.useState({"0-1":true})}',
        '<card>',
        '{#each [["Tea","Milk"]] as g,i}',
        '{#each g as item,j}',
        '<checkbox checked={!!done[i+"-"+j]} onChange={v=>setDone(old=>({...old,[i+"-"+j]:v}))}>{item}</checkbox>',
        '{/each}',
        '{/each}',
        '</card>',
        '',
        '<list marker="number" connector="solid">',
        '  <list-item>**Boil**\n\n    Use fresh water.</list-item>',
        '  <list-item>**Steep**</list-item>',
        '</list>',
        '',
        'Fresh water is best.<Cite ref="turn1search0"/>'
      ].join('\n')
    )
    expect(markdown).toContain('- [ ] Tea\n- [x] Milk')
    expect(markdown).toContain('1. **Boil**\n\n   Use fresh water.\n\n2. **Steep**')
    expect(markdown).toMatch(/best\.\S*turn1search0/)
  })
})
