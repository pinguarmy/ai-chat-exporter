// @vitest-environment jsdom
/** Reading an AI Mode page: structure from a real capture, synthetic text (jsdom). */
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  conversationUrl,
  currentThreadId,
  parseGoogleAiModePage
} from '../../../src/providers/google-ai-mode/page'
import {
  cleanSourceUrl,
  replyMarkdown,
  SourceList
} from '../../../src/providers/google-ai-mode/markdown'
import { isGoogleAiModeUrl } from '../../../src/providers/google-ai-mode/url'
import { isTranscriptVerified } from '../../../src/core/conversation-integrity'

const html = readFileSync('tests/fixtures/providers/google-ai-mode/conversation.html', 'utf8')
const URL_WITH_SESSION = 'https://www.google.com/search?q=private&udm=50&ved=abc&sxsrf=token'

const markdownOf = (markup: string) => {
  const root = document.createElement('div')
  root.innerHTML = markup
  return replyMarkdown(root, new SourceList()).content
}

beforeEach(() => {
  document.body.innerHTML = html
})

describe('AI Mode addresses', () => {
  it.each([
    ['https://www.google.com/search?q=a&udm=50', true],
    ['https://www.google.co.uk/search?udm=50&mtid=x', true],
    ['https://www.google.com/search?q=a', false],
    ['https://www.google.com/search?q=a&udm=2', false],
    ['https://google.com.evil.example/search?udm=50', false],
    ['https://evilgoogle.com/search?udm=50', false],
    ['not a url', false]
  ])('%s -> %s', (url, expected) => expect(isGoogleAiModeUrl(url)).toBe(expected))

  it('keeps no session parameter or query in the exported address', () => {
    expect(conversationUrl(URL_WITH_SESSION, 'thread-synthetic-1')).toBe(
      'https://www.google.com/search?udm=50&mtid=thread-synthetic-1'
    )
    expect(
      conversationUrl('https://www.google.com/search?smstk=s&smstidx=0&q=p&udm=50&ved=1', null)
    ).toBe('https://www.google.com/search?udm=50&smstk=s&smstidx=0')
  })

  it('strips the tracking parameter and text fragment from sources', () => {
    expect(cleanSourceUrl('https://example.com/a?b=1&googsrc=x#part:~:text=t')).toBe(
      'https://example.com/a?b=1#part'
    )
    expect(cleanSourceUrl('javascript:alert(1)')).toBeUndefined()
  })
})

describe('AI Mode conversation', () => {
  it('reads every turn in order and never calls the result verified', () => {
    const conversation = parseGoogleAiModePage(document, URL_WITH_SESSION)!
    expect(conversation).toMatchObject({
      id: 'thread-synthetic-1',
      title: 'Synthetic guide',
      platform: 'google-ai-mode',
      source: 'dom'
    })
    expect(conversation.messages.map(message => message.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant'
    ])
    expect(isTranscriptVerified(conversation)).toBe(false)
    expect(conversation.verification?.transcript).toMatchObject({
      verified: false,
      method: 'dom-unverified',
      reasons: ['rendered_page_only']
    })
  })

  it('keeps formatting, drops page controls, and places citations', () => {
    const [question, reply] = parseGoogleAiModePage(document, URL_WITH_SESSION)!.messages
    expect(question.content).toBe('How do I start?')
    expect(reply.content).toBe(
      [
        'Begin **early and often**, see [the docs](https://docs.example.com/a).',
        '### Steps',
        '- **One**：first\n  - nested\n- Two',
        'Closing with key point.',
        '1. alpha\n2. beta'
      ].join('\n\n')
    )
    const at = reply.content.indexOf('\n\n### Steps')
    expect(reply.citationSpans).toEqual([{ start: at, end: at, referenceIndexes: [0] }])
    expect(reply.references).toEqual([
      expect.objectContaining({
        title: 'Example guide in full',
        url: 'https://example.com/guide',
        private: false
      }),
      expect.objectContaining({ title: 'Second source', url: 'https://second.example.com/' })
    ])
  })

  it('keeps the quoted selection, tables, formulas and code', () => {
    const [, , question, reply] = parseGoogleAiModePage(document, URL_WITH_SESSION)!.messages
    expect(question.content).toBe('> alpha\n\nCompare them')
    expect(reply.content).toBe(
      [
        '| Item | Note |\n| --- | --- |\n| **A\\|B** | line 1<br>line 2 |',
        'Costs \\$5 $x^2$ with `npm test`.',
        '````markdown\n# Title\n```js\nrun()\n```\n````'
      ].join('\n\n')
    )
  })

  it('does not change the page it reads', () => {
    const before = document.body.innerHTML
    parseGoogleAiModePage(document, URL_WITH_SESSION)
    expect(document.body.innerHTML).toBe(before)
  })

  it('names what is missing when a turn has no question or reply', () => {
    document.querySelector('[jsname="y5v2y"]')!.remove()
    document.querySelectorAll('[data-container-id="main-col"]')[1].remove()
    const conversation = parseGoogleAiModePage(document, URL_WITH_SESSION)!
    expect(conversation.messages).toHaveLength(2)
    expect(conversation.verification?.transcript.reasons).toEqual([
      'rendered_page_only',
      'question_not_found',
      'reply_not_found'
    ])
  })

  it('returns nothing for a page without turns', () => {
    document.body.innerHTML = '<div>Search results</div>'
    expect(parseGoogleAiModePage(document, URL_WITH_SESSION)).toBeNull()
  })

  it('takes no thread id while the page names two', () => {
    document
      .querySelector('[data-session-thread-id]')!
      .setAttribute('data-session-thread-id', 'thread-synthetic-2')
    expect(currentThreadId(document, URL_WITH_SESSION)).toBeNull()
  })
})

describe('AI Mode Markdown details', () => {
  it.each([
    ['<p><strong>“a”</strong>b</p>', '**“a”** b'],
    ['<p>x<strong> y </strong>z</p>', 'x **y** z'],
    ['<p><strong>a <strong>b</strong></strong></p>', '**a b**'],
    ['<p>2 * 3 ` $1 &lt;b&gt;</p>', '2 \\* 3 \\` \\$1 \\<b>'],
    ['<blockquote><p>one</p><p>two</p></blockquote>', '> one\n>\n> two'],
    ['<p>a</p><hr><p>b</p>', 'a\n\n---\n\nb'],
    ['<p><img src="blob:https://www.google.com/x">t</p>', 't'],
    ['<p>a<a href="javascript:alert(1)">b</a></p>', 'ab'],
    [
      '<div><span data-xpm-latex="a+b" data-xpm-math-type="block"><math>a+b</math></span></div>',
      '$$a+b$$'
    ]
  ])('%s', (markup, expected) => expect(markdownOf(markup)).toBe(expected))
})
