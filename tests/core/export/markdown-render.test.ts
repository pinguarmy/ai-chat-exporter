// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { formatHtmlContent } from '../../../src/core/export-html'

const squash = (html: string) => html.replace(/\s*\n\s*/g, '')

describe('Markdown lists', () => {
  it('nest indented items inside their parent item and keep the numbering', () => {
    const html = squash(
      formatHtmlContent('1. First\n2. Second\n   - nested\n   - more\n     1. deep\n3. Third')
    )
    expect(html).toContain(
      '<ol><li>First</li><li>Second<ul><li>nested</li><li>more<ol><li>deep</li></ol></li></ul></li><li>Third</li></ol>'
    )
  })

  it('keep the source number when a code block splits the list', () => {
    const html = formatHtmlContent('1. Install:\n```bash\nnpm i\n```\n2. Run it')
    expect(html).toContain('<ol start="2">')
  })

  it('keep an indented continuation line inside its item', () => {
    const html = squash(formatHtmlContent('- item\n  continued here\n\nAfter'))
    expect(html).toContain('<ul><li>item<br>continued here</li></ul><p>After</p>')
  })

  it('show task-list markers as ballot boxes', () => {
    const html = formatHtmlContent('- [ ] todo\n- [x] done')
    expect(html).toContain('<li>\u2610 todo')
    expect(html).toContain('<li>\u2611 done')
  })
})

describe('Markdown blockquotes', () => {
  it('keep blank quoted lines inside the quote and render nested quotes', () => {
    const html = squash(formatHtmlContent('> one\n>\n> two\n> > nested'))
    expect(html).toContain(
      '<blockquote><p>one</p><p>two</p><blockquote><p>nested</p></blockquote></blockquote>'
    )
    expect(html).not.toContain('&gt;')
  })
})

describe('Markdown inline syntax', () => {
  it('renders strikethrough', () => {
    expect(formatHtmlContent('~~old~~ new')).toContain('<del>old</del> new')
  })

  it('treats backslash escapes as literal characters', () => {
    const html = formatHtmlContent('\\*not italic\\* costs \\$5, \\_x\\_ and R\\&D')
    expect(html).toContain('*not italic* costs $5, _x_ and R&amp;D')
    expect(html).not.toContain('<em>')
    expect(html).not.toContain('\\')
  })

  it('keeps code spans literal, including stars and backticks', () => {
    const html = formatHtmlContent('Use `*args, **kwargs` and ``a`b`` here')
    expect(html).toContain('<code>*args, **kwargs</code>')
    expect(html).toContain('<code>a`b</code>')
    expect(html).not.toContain('<em>')
  })
})
