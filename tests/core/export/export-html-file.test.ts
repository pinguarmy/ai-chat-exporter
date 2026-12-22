// @vitest-environment jsdom
import interactiveScript from 'virtual:html-runtime/interactive'
import pageScript from 'virtual:html-runtime/page'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { conversationToHtmlFile } from '../../../src/core/export-html-file'
import { buildExportOptions } from '../../../src/core/export-options'
import type { ChatMessage, Conversation, ExtensionSettings } from '../../../src/core/types'

const SOURCE =
  '{@body const [n,setN]=DIL.useState(2)}\nIntro.<Cite refs={["s1"]}/>\n\n<card><title>Total {n*3}</title>\n<slider value={n} min={0} max={9} onChange={setN}/>\n<button onClick={()=>GenUI.sendMessage("x")}>Ask</button><AsyncImage query="tea"/></card>'

const interactive: ChatMessage['interactive'] = {
  kind: 'chatgpt-dil',
  source: SOURCE,
  state: { n: 4 },
  images: {
    byQuery: { tea: { title: 'Tea', url: 'https://images.openai.com/tea' } },
    ordered: []
  },
  citations: { s1: 0 }
}

function conversation(over: Partial<Conversation> = {}): Conversation {
  return {
    id: 'c1',
    platform: 'chatgpt',
    title: 'Tea <script>alert(1)</script>',
    url: 'https://chatgpt.com/c/c1',
    messages: [
      { id: 'u1', role: 'user', content: 'Compare **tea**' },
      {
        id: 'a1',
        role: 'assistant',
        content: 'Static text',
        interactive,
        references: [
          { type: 'web', title: 'Source A', url: 'https://example.com/a', private: false }
        ],
        activity: [{ kind: 'thinking', text: 'Weigh it' }]
      } as ChatMessage
    ],
    ...over
  } as Conversation
}

const render = (value: Conversation, settings: Partial<ExtensionSettings> = {}) =>
  conversationToHtmlFile(
    value,
    buildExportOptions('html', { referenceExportMode: 'safe-links', ...settings })
  )
const parse = (html: string) => new DOMParser().parseFromString(html, 'text/html')

describe('conversationToHtmlFile', () => {
  it('is one self-contained page with escaped provider text', () => {
    const html = render(conversation())
    const page = parse(html)
    expect(page.title).toBe('Tea <script>alert(1)</script>')
    expect(page.querySelector('h1 script')).toBeNull()
    expect(html).not.toMatch(/<link|<script[^>]+src=|@import|url\(/)
    expect(page.querySelectorAll('script:not([type])')).toHaveLength(2)
  })

  it('draws interactive replies with their saved state and numbered sources', () => {
    const page = parse(render(conversation()))
    expect(page.querySelector('.ui .ui-title')?.textContent).toBe('Total 12')
    expect(page.querySelector('.ui input')?.getAttribute('value')).toBe('4')
    expect(page.querySelector('.ui sup.cite a')?.getAttribute('href')).toBe('https://example.com/a')
    expect(page.querySelector('.ui sup.cite')?.textContent).toBe('1')
    const data = JSON.parse(page.querySelector('script.ui-data')!.textContent!)
    expect(data.source).toBe(SOURCE)
    expect(page.body.textContent).not.toContain('Static text')
  })

  it('uses downloaded pictures instead of their web address', () => {
    const value = conversation()
    value.messages[1].attachments = [
      {
        type: 'image',
        url: 'data:image/png;base64,AAAA',
        inlineKey: 'https://images.openai.com/tea',
        assetStatus: 'embedded'
      }
    ]
    const html = render(value)
    expect(parse(html).querySelector('.ui img')?.getAttribute('src')).toMatch(/^data:/)
    expect(html).not.toContain('images.openai.com')
  })

  it('falls back to the static text', () => {
    const broken = conversation()
    broken.messages[1].interactive = { ...interactive!, source: '<card><Mystery/></card>' }
    expect(parse(render(broken)).body.textContent).toContain('Static text')
    const plain = render(conversation(), { includeImages: false })
    expect(plain).toContain('Static text')
    expect(plain).not.toContain('ui-data')
  })

  it('never puts reply markup into a share copy', () => {
    const html = render(conversation(), { safeShare: true })
    expect(html).toContain('Static text')
    expect(html).not.toContain('class="ui-data"')
    expect(html).not.toContain('sendMessage')
  })

  it('shows thinking only when asked, folded', () => {
    expect(render(conversation())).not.toContain('Weigh it')
    const page = parse(render(conversation(), { includeThinking: true }))
    const details = page.querySelector<HTMLDetailsElement>('details.activity')!
    expect(details.open).toBe(false)
    expect(details.textContent).toContain('Weigh it')
  })

  it('shows web page artifacts in an isolated frame at their message', () => {
    const code = '<!DOCTYPE html><title>T</title><script>top.x="1"</script>'
    const page = parse(
      render(
        conversation({
          artifacts: [
            { type: 'html', title: 'App', content: code, language: 'html', messageId: 'a1' },
            { type: 'code', title: 'Lib', content: 'let a = "<b>"', language: 'js' }
          ]
        })
      )
    )
    const frame = page.querySelector('#m2 .artifact iframe')!
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin')
    expect(frame.getAttribute('srcdoc')).toContain(code)
    expect(page.querySelector('#m2 .artifact pre')?.textContent).toBe(code)
    expect(page.querySelector('.artifacts .artifact pre')?.textContent).toBe('let a = "<b>"')
    expect(page.querySelectorAll('.artifact')).toHaveLength(2)
  })

  it('previews a whole web page written in the reply, but not a fragment', () => {
    const value = conversation()
    value.messages[1] = {
      id: 'a1',
      role: 'assistant',
      content: '```html\n<!DOCTYPE html>\n<p>Hi "x"</p>\n```\n\n```html\n<p>part</p>\n```'
    } as ChatMessage
    const page = parse(render(value))
    expect(page.querySelectorAll('iframe')).toHaveLength(1)
    expect(page.querySelector('iframe')?.getAttribute('srcdoc')).toContain('<p>Hi "x"</p>')
    expect(page.querySelectorAll('.code')).toHaveLength(2)
  })

  it('leaves artifacts out when they are turned off', () => {
    const artifacts = [
      { type: 'code' as const, title: 'Lib', content: 'libraryCode()', language: 'js' }
    ]
    expect(render(conversation({ artifacts }), { exportArtifacts: false })).not.toContain(
      'libraryCode'
    )
  })

  it('lists the questions of a longer chat', () => {
    const ask = (i: number) =>
      ({ id: `u${i}`, role: 'user', content: `# Question *${i}*` }) as ChatMessage
    const page = parse(render(conversation({ messages: [ask(1), ask(2), ask(3)] })))
    const links = Array.from(page.querySelectorAll('.toc a'))
    expect(links.map(link => link.textContent)).toEqual(['Question 1', 'Question 2', 'Question 3'])
    for (const link of links) expect(page.querySelector(link.getAttribute('href')!)).not.toBeNull()
  })
})

describe('scripts of the exported page', () => {
  afterEach(() => vi.unstubAllGlobals())

  const run = (code: string) => new Function(code)()
  const frame = () => new Promise(resolve => setTimeout(resolve, 50))

  it('redraws a reply when a control changes and explains what cannot work', async () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }))
    const page = parse(render(conversation()))
    document.body.replaceWith(document.importNode(page.body, true))
    run(pageScript)
    run(interactiveScript)
    const slider = document.querySelector<HTMLInputElement>('.ui-slider')!
    expect(document.querySelector('.ui-title')?.textContent).toBe('Total 12')
    slider.value = '7'
    slider.dispatchEvent(new Event('input', { bubbles: true }))
    await frame()
    expect(document.querySelector('.ui-title')?.textContent).toBe('Total 21')
    expect(document.querySelector('.ui-slider')).toBe(slider)
    expect(document.querySelector('.toast')).toBeNull()

    document.querySelector<HTMLElement>('.ui-button')!.click()
    expect(document.querySelector('.toast')?.textContent).toMatch(/offline copy/)
  })
})
