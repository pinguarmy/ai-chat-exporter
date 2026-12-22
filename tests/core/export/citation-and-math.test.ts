// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { formatHtmlContent } from '../../../src/core/export-html'

const count = (html: string, selector: string) =>
  new DOMParser().parseFromString(html, 'text/html').querySelectorAll(selector).length

describe('numbered citations and formulas in the same text', () => {
  it('draws a linked citation as a small number, not as a formula', () => {
    const html = formatHtmlContent(
      'Prices rose.[\\[1\\]](https://example.com/a)[\\[12\\]](https://example.com/b) Then \\[x = 1\\] follows.'
    )
    expect(html).toContain('<sup class="cite"><a href="https://example.com/a">1</a></sup>')
    expect(html).toContain('<sup class="cite"><a href="https://example.com/b">12</a></sup>')
    const page = new DOMParser().parseFromString(html, 'text/html')
    expect(page.body.textContent).toContain('rose.1,12 Then')
    expect(count(html, '.latex-display')).toBe(1)
  })

  it('draws a citation without a link the same way', () => {
    const html = formatHtmlContent('Prices rose.[\\[1\\]](cite:1)')
    expect(html).toContain('<sup class="cite"><span>1</span></sup>')
    expect(count(html, 'a')).toBe(0)
  })

  it.each(['$20 \\times 1 + 10 \\times 2 = 40$', '$20X + 10Y = 60$', '$\\le 60$', '$> 60$'])(
    'draws %s as a formula',
    source => {
      expect(count(formatHtmlContent(`So ${source} holds.`), '.latex-inline')).toBe(1)
    }
  )

  it.each(['It costs $60M / $40M.', 'From $5 to $10 a month', 'Pay $20 + $5 now'])(
    'keeps the prices in "%s"',
    source => {
      const html = formatHtmlContent(source)
      expect(count(html, '.latex')).toBe(0)
      expect(html).toContain(source)
    }
  )
})
