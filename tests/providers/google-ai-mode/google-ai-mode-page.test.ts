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

  it('offers only an address that opens the chat, without session or query', () => {
    // Google ignores an own thread's id without its state token.
    expect(conversationUrl(URL_WITH_SESSION)).toBe('')
    expect(
      conversationUrl('https://www.google.com/search?smstk=s&smstidx=0&q=p&udm=50&ved=1')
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

describe('AI Mode without an account', () => {
  // Signed out, the question stands before its turn and sources are redirects.
  const asked = (text: string) =>
    `<div><span role="heading"><span jsname="y5v2y">${text}</span></span><button>Copy</button></div>`
  const answered = (text: string) =>
    `<div data-scope-id="turn"><h3>AI Mode reply</h3><div data-container-id="main-col"><p>${text}</p></div><div data-container-id="rhs-col"><div data-src-id="1"><a aria-label="Synthetic source" href="/goto?url=CAES-synthetic_token"></a></div></div></div>`
  const read = (html: string) => {
    document.body.innerHTML = `<div data-session-thread-id="thread-synthetic-9"></div>${html}`
    return parseGoogleAiModePage(document, URL_WITH_SESSION)!
  }
  const texts = (conversation: ReturnType<typeof read>) =>
    conversation.messages.map(message => message.content)

  it('pairs each question with the reply after it and takes the title from the first', () => {
    const conversation = read(asked('Q1') + answered('A1') + asked('Q2') + answered('A2'))
    expect(conversation.title).toBe('Q1')
    expect(conversation.messages.map(message => message.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant'
    ])
    expect(texts(conversation)).toEqual(['Q1', 'A1', 'Q2', 'A2'])
    expect(conversation.verification?.transcript.reasons).toEqual(['rendered_page_only'])
  })

  it('keeps a question that has no reply yet and says so', () => {
    const conversation = read(asked('Q1') + answered('A1') + asked('Q2') + asked('Q3'))
    expect(texts(conversation)).toEqual(['Q1', 'A1', 'Q2', 'Q3'])
    expect(new Set(conversation.messages.map(message => message.id)).size).toBe(4)
    expect(conversation.verification?.transcript.reasons).toContain('reply_not_found')
  })

  it('does not give a turn the question of another one', () => {
    const conversation = read(asked('Q1') + answered('A1') + answered('A2'))
    expect(texts(conversation)).toEqual(['Q1', 'A1', 'A2'])
    expect(conversation.verification?.transcript.reasons).toContain('question_not_found')
  })

  it('keeps sources behind the redirect as links that work outside the page', () => {
    expect(read(asked('Q1') + answered('A1')).messages[1].references).toEqual([
      expect.objectContaining({
        title: 'Synthetic source',
        url: 'https://www.google.com/goto?url=CAES-synthetic_token'
      })
    ])
    expect(cleanSourceUrl('/search?q=a')).toBeUndefined()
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
