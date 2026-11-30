// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { formatHtmlContent } from '../../../src/core/export-html'
import { splitFencedCode } from '../../../src/core/markdown-fence'

const lines = (...parts: string[]) => parts.join('\n')

describe('splitFencedCode', () => {
  it('keeps a nested triple-backtick block inside a longer fence', () => {
    expect(
      splitFencedCode(lines('Before', '````md', '```js', 'const a = 1', '```', '````', 'After'))
    ).toEqual([
      { type: 'text', content: 'Before' },
      { type: 'code', info: 'md', code: lines('```js', 'const a = 1', '```') },
      { type: 'text', content: 'After' }
    ])
  })

  it('closes a fence only with the same character, at least as long, and nothing after it', () => {
    expect(splitFencedCode(lines('~~~', '```', '~~', '~~~~ note', 'x', '~~~~'))).toEqual([
      { type: 'code', info: '', code: lines('```', '~~', '~~~~ note', 'x') }
    ])
  })

  it('keeps triple-backtick spans on one line as text', () => {
    expect(splitFencedCode(lines('Use ```npm i``` now', '```npm i``` is inline too'))).toEqual([
      { type: 'text', content: lines('Use ```npm i``` now', '```npm i``` is inline too') }
    ])
  })

  it('accepts fences indented inside list items and runs an unclosed fence to the end', () => {
    expect(
      splitFencedCode(lines('1. Run:', '    ```bash', '    npm i', '    ```', '```', 'tail'))
    ).toEqual([
      { type: 'text', content: '1. Run:' },
      { type: 'code', info: 'bash', code: '    npm i' },
      { type: 'code', info: '', code: 'tail' }
    ])
  })
})

describe('formatHtmlContent fences', () => {
  it('renders a four-backtick fence with a nested fence as one code block', () => {
    const html = formatHtmlContent(lines('````md', '```js', 'const a = 1', '```', '````'))
    expect(html.match(/<pre/g)).toHaveLength(1)
    expect(html).toContain('data-language="md"')
    expect(html).toContain(lines('```js', 'const a = 1', '```'))
  })

  it('does not read dollar signs inside tilde fences as math', () => {
    const html = formatHtmlContent(lines('~~~sh', 'echo $HOME and $PATH', '~~~'))
    expect(html.match(/<pre/g)).toHaveLength(1)
    expect(html).toContain('data-language="sh"')
    expect(html).toContain('echo $HOME and $PATH')
  })

  it('keeps the language when the info string has attributes', () => {
    const html = formatHtmlContent(lines('```js title=a', 'run()', '```'))
    expect(html).toContain('data-language="js"')
    expect(html).toContain('<code>run()</code>')
  })
})
