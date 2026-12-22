import { describe, expect, it, vi } from 'vitest'
import { Closure, Evaluator, parseDilExpression, type Value } from '../../src/core/dil-expression'
import { renderDilHtml, type DilHtmlOptions, type DilState } from '../../src/core/dil-html'
import { storedState } from '../../src/core/dil-html-data'
import { parseDilMarkup } from '../../src/core/dil-markup'
import { drawFormula, rememberFormula, type FormulaTable } from '../../src/core/dil-math'
import { codeBlockHtml } from '../../src/core/markdown-html'

const options: DilHtmlOptions = {
  hooks: { latex: source => `<i>${source}</i>`, code: codeBlockHtml },
  images: {
    forComponent: query =>
      query === 'tea' ? { title: 'A "cup"', url: 'https://img.example/t.png' } : null,
    forQuery: () => null
  },
  cite: id => (id === 's1' ? { number: 3, url: 'https://example.com/a' } : null)
}

function draw(source: string, state: DilState = {}, extra: Partial<DilHtmlOptions> = {}) {
  const change = vi.fn((name: string, value: Value) => {
    state[name] = value
  })
  const drawn = renderDilHtml(parseDilMarkup(source), state, { ...options, ...extra }, change)
  const use = (index: number, ...args: Value[]) => {
    const { source: action, env } = drawn.handlers[index]
    const evaluator = new Evaluator()
    return evaluator.call(evaluator.evaluate(parseDilExpression(action), env), args)
  }
  return { ...drawn, state, change, use }
}

const COUNTER =
  '{@body const [n,setN]=DIL.useState(2)}\n<card><title>Total {n*3}</title>\n<slider value={n} min={0} max={9} onChange={setN}/>\n<button onClick={()=>{setN(5);setN(v=>v+1)}}>Reset</button></card>'

describe('renderDilHtml', () => {
  it('draws controls with the current state', () => {
    const { html } = draw(COUNTER)
    expect(html).toContain('<div class="ui-title">Total 6</div>')
    expect(html).toContain('type="range" class="ui-slider" min="0" max="9" value="2" data-act="0"')
    expect(html).toContain('data-act="1">Reset</button>')
    expect(draw(COUNTER, { n: 4 }).html).toContain('Total 12')
  })

  it('changes state only when a control is used', () => {
    const page = draw(COUNTER)
    expect(page.change).not.toHaveBeenCalled()
    page.use(0, 7)
    expect(page.state.n).toBe(7)
    page.use(1)
    expect(page.state.n).toBe(6)
    expect(() => draw('{@body const [n,setN]=DIL.useState(1)}\n<card>{setN(2)}</card>')).toThrow()
  })

  it('keeps a checklist usable after its state was stored', () => {
    const source =
      '{@body const [done,setDone]=DIL.useState({})}\n<card>{#each ["Tea","Milk"] as item,j}\n<checkbox checked={!!done["i-"+j]} onChange={v=>setDone(old=>({...old,["i-"+j]:v}))}>{item}</checkbox>\n{/each}</card>'
    const page = draw(source)
    expect(page.html.match(/type="checkbox"/g)).toHaveLength(2)
    page.use(1, true)
    const stored = storedState(JSON.parse(JSON.stringify(page.state)) as DilState)
    expect(draw(source, stored).html).toMatch(/type="checkbox" checked data-act="1"/)
    expect(() => new Evaluator().evaluate(parseDilExpression('({["__proto__"]:1})'))).toThrow()
  })

  it('draws numbered lists and single-source citations', () => {
    const { html } = draw(
      '<list marker="number"><list-item>**A**<Cite ref="s1"/></list-item><list-item>B</list-item></list>'
    )
    expect(html).toContain('<ol class="ui-list"><li>')
    expect(html).toContain('<sup class="cite"><a href="https://example.com/a">3</a></sup>')
  })

  it('mixes Markdown with inline and block components', () => {
    const { html } = draw(
      '| Plan | State |\n| --- | --- |\n| A | <badge color="success">New</badge> |\n\nText.<Cite refs={["s1","gone"]}/>\n\n<row justify="between"><text>Left</text><text>Right</text></row>'
    )
    expect(html).toContain('<span class="ui-badge tone-green">New</span></td>')
    expect(html).toContain(
      '<p>Text.<sup class="cite"><a href="https://example.com/a">3</a></sup></p>'
    )
    expect(html).toContain('<div class="ui-row" style="justify-content:space-between">')
    expect(html).not.toMatch(/<p>\s*<div|[\uE000\uE001]/)
  })

  it('escapes text and refuses unsafe values', () => {
    const { html } = draw(
      '{@body const s="<img src=x onerror=alert(1)>"}\n<card background="red;position:fixed"><text color="url(x)">{s}</text><button onClick={()=>GenUI.openUrl("javascript:alert(1)")}>Go</button><AsyncImage query="tea"/></card>'
    )
    expect(html).not.toMatch(/<img src=x|javascript:|position|url\(/)
    expect(html).toContain('alt="A &quot;cup&quot;"')
  })

  it('opens only web pages, and only from a control', () => {
    const openUrl = vi.fn()
    const page = draw(
      '{@body const [n,s]=DIL.useState(0)}\n<card><button onClick={()=>{s(1);GenUI.openUrl("https://example.com/x")}}>A</button><button onClick={()=>{GenUI.openUrl("javascript:1");s(2)}}>B</button><button onClick={()=>GenUI.sendMessage("hi")}>C</button></card>',
      {},
      { openUrl }
    )
    page.use(0)
    expect(openUrl).toHaveBeenCalledExactlyOnceWith('https://example.com/x')
    expect(() => page.use(1)).toThrow()
    expect(() => page.use(2)).toThrow()
    expect(openUrl).toHaveBeenCalledOnce()
  })

  it('keeps dark text on fixed light backgrounds', () => {
    expect(draw('<box background="#E2F0E7">Hi</box>').html).toContain('color:#1f2328')
    expect(draw('<box background="#123456">Hi</box>').html).toContain('color:#fff')
  })

  it('throws for unknown components so the static text is used', () => {
    expect(() => draw('<card><Mystery/></card>')).toThrow()
  })

  it('has closures as handlers', () => {
    const { handlers } = draw(COUNTER)
    expect(
      new Evaluator().evaluate(parseDilExpression(handlers[1].source), handlers[1].env)
    ).toBeInstanceOf(Closure)
  })
})

describe('formulas drawn without a formula renderer', () => {
  const html =
    '<math><mn>20</mn><mi>X</mi><annotation>20X = 3</annotation><mo>=</mo><mn>3</mn></math>'

  it('puts new numbers into the stored formula', () => {
    const table: FormulaTable = {}
    rememberFormula(table, '20X = 3', false, html)
    expect(drawFormula(table, '20X = 3', false)).not.toContain('annotation')
    expect(drawFormula(table, '4.5X = 12', false)).toBe(
      '<math><mn>4.5</mn><mi>X</mi><mo>=</mo><mn>12</mn></math>'
    )
  })

  it('shows the source of a formula with another shape', () => {
    expect(drawFormula({}, 'a<b', true)).toBe('<div class="latex latex-source">a&lt;b</div>')
  })
})
