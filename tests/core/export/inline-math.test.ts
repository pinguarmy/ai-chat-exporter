// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { formatHtmlContent } from '../../../src/core/export-html'

describe('inline formulas', () => {
  it('stay inside their sentence instead of becoming a block', () => {
    const html = formatHtmlContent('Half is $\\frac{1}{2}$ here.')
    expect(html).toMatch(
      /<p>Half is <span class="latex latex-inline" data-latex-source="\\frac\{1\}\{2\}">[\s\S]*<mfrac>[\s\S]*<\/span> here\.<\/p>/
    )
    expect(html).not.toContain('<div class="latex')
  })

  it('keep display formulas as their own block', () => {
    const html = formatHtmlContent('Before\n\n$$x^2$$\n\nAfter')
    expect(html).toContain('<div class="latex latex-display"')
    expect(html).toContain('<p>Before</p>')
    expect(html).toContain('<p>After</p>')
  })

  it('ignore dollar signs inside inline code', () => {
    const html = formatHtmlContent('Run `echo $HOME` and then `$PATH` again.')
    expect(html).toContain('<code>echo $HOME</code>')
    expect(html).toContain('<code>$PATH</code>')
    expect(html).not.toContain('latex')
  })

  it('pass the original source to the renderer, not escaped HTML', () => {
    const html = formatHtmlContent('If $a<b$ then $b>a$.')
    expect(html).toContain('<mo>&lt;</mo>')
    expect(html).toContain('<mo>&gt;</mo>')
  })

  it('work inside list items and headings', () => {
    const html = formatHtmlContent('## Solve $x$\n\n- where $y>0$')
    expect(html).toMatch(/<h2>Solve <span class="latex latex-inline"/)
    expect(html).toMatch(/<li>where <span class="latex latex-inline"/)
  })
})
