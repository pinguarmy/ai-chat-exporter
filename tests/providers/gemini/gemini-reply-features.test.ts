// @vitest-environment jsdom
// Synthetic payloads. Grounding groups follow our capture; documents and `[cite: N]`
// groups follow an open-source client and were not captured by us.
import { describe, expect, it } from 'vitest'
import { conversationToHtmlFile } from '../../../src/core/export-html-file'
import { conversationToMarkdown } from '../../../src/core/export-markdown'
import type { Conversation, ExportOptions } from '../../../src/core/types'
import { extractGeminiDetail } from '../../../src/providers/gemini/batchexecute'
import { renderGeminiMarkup } from '../../../src/providers/gemini/markup'
import { cleanDocumentTitle } from '../../../src/providers/page-metadata'
import { renderCitationContent } from '../../../src/core/message-references'

const IMG = 'https://lh3.googleusercontent.com/gg/SyntheticToken'

function detail(text: string, fill: (candidate: unknown[]) => void = () => {}, model?: string) {
  const candidate: unknown[] = ['rc_x', [text]]
  fill(candidate)
  const reply: unknown[] = [[candidate]]
  reply[21] = model
  return extractGeminiDetail([[[['c_x', 'r_x'], null, [['Hi']], reply, [1_700_000_000]]]])
}

describe('Gemini markup', () => {
  it('places an <Image> tag by order, whatever number it carries', () => {
    const { messages } = detail(
      'Here.\n\n<Image alt="A cafe" src="image_generation_content/2897584329105165833"/>\n\nEnd.',
      candidate => {
        candidate[12] = [
          null,
          null,
          null,
          null,
          null,
          null,
          null,
          [[[[null, null, null, [null, null, 'Cafe', IMG]]]]]
        ]
      }
    )
    expect(messages[1].content).toBe('Here.\n\n![Cafe](provider-image:gemini-0)\n\nEnd.')
    expect(messages[1].attachments).toHaveLength(1)
  })

  it('reduces widget instructions to one line and follow-ups to a list', () => {
    const text = [
      'Report.',
      '',
      '<GenerateWidget height="800px" type="inline_visualization">',
      '<skills>chart</skills>',
      '',
      '**Idea:** A budget dashboard',
      '**Data specification:** many lines',
      '</GenerateWidget>',
      '',
      '<ElicitationsGroup message="Next:">',
      '  <Elicitation label="Compare > cities" query="long prompt"/>',
      '</ElicitationsGroup>'
    ].join('\n')
    expect(renderGeminiMarkup(text)).toBe(
      'Report.\n\n> **Interactive chart (only on Gemini)** — A budget dashboard\n\nNext:\n\n- Compare > cities'
    )
  })

  it('exports the page of an inline visualization where the reply shows it', () => {
    const page = '<!DOCTYPE html>\n<html><title>Budget board</title><body>x</body></html>'
    const { messages, artifacts } = detail(
      'Before\n\n<GenerateWidget component_placeholder_id="im_1">\n**Idea:** A board\n</GenerateWidget>\n\nAfter',
      candidate => {
        candidate[41] = [['im_1', null, null, null, `\`\`\`html\n${page}\n\`\`\``]]
      }
    )
    expect(messages[1].content).toBe(
      'Before\n\n> **Budget board** (interactive) — A board\n\nAfter'
    )
    expect(artifacts[0]).toMatchObject({ content: page, inline: true, title: 'Budget board' })
    const conversation: Conversation = {
      id: 'c',
      title: 'T',
      url: 'https://gemini.google.com/app/c',
      platform: 'gemini',
      messages,
      artifacts
    }
    const options = { exportArtifacts: true, includeMetadata: false } as ExportOptions
    const html = conversationToHtmlFile(conversation, { ...options, format: 'html' })
    expect(html).toMatch(/Before[\s\S]*<iframe sandbox="allow-scripts[\s\S]*After/)
    expect(html).not.toContain('(interactive)')
    // The source of a chart is no reading text.
    expect(conversationToMarkdown(conversation, { ...options, format: 'markdown' })).not.toContain(
      '<!DOCTYPE'
    )
  })

  it('leaves code alone', () => {
    const code = '```html\n<Image alt="a" src="b"/>\n```\n\nand `<Image alt="a"/>`'
    expect(renderGeminiMarkup(code)).toBe(code)
  })
})

describe('Gemini documents', () => {
  const chip = 'http://googleusercontent.com/immersive_entry_chip/0'

  it('exports a Canvas next to its message', () => {
    const { messages, artifacts } = detail(`Intro\n\n${chip}\n\nOutro`, candidate => {
      candidate[30] = [['id', null, 'notes.html', null, '<!DOCTYPE html><html></html>']]
    })
    expect(messages[1].content).toBe('Intro\n\n> **notes.html**\n\nOutro')
    expect(artifacts).toEqual([
      expect.objectContaining({
        type: 'html',
        title: 'notes.html',
        messageId: 'r_x',
        content: '<!DOCTYPE html><html></html>'
      })
    ])
  })

  it('says so when the Canvas is not in the data', () => {
    const { messages, artifacts } = detail(`Intro\n\n${chip}`)
    expect(messages[1].content).toContain('**Canvas** — its content was not part of the data')
    expect(messages[1].content).not.toContain('googleusercontent')
    expect(artifacts).toEqual([])
  })

  it('resolves [cite: N] markers of a research report', () => {
    const { artifacts } = detail('Done', candidate => {
      const entry = (url: string, title: string) => [null, null, null, [[null, url, title]]]
      const groups = [
        [[' [cite: 1, 2]'], [entry('https://a.example/', 'A'), entry('https://b.example/', 'B')]]
      ]
      candidate[30] = [
        [
          'id',
          null,
          'Report',
          'task',
          '# Report\n\n## One\n\nTea is old [cite: 2]. Rest [cite: 9].',
          [{ '44': groups }]
        ]
      ]
    })
    expect(artifacts[0]).toMatchObject({ type: 'document', language: 'markdown' })
    expect(renderCitationContent(artifacts[0], 'safe-links')).toBe(
      '# Report\n\n## One\n\nTea is old[\\[2\\]](https://b.example/). Rest.'
    )
  })
})

describe('Gemini sources, thoughts and names', () => {
  it('cites a grounded passage where it is found word for word', () => {
    const { messages } = detail(
      'Tea is old. Coffee is newer.',
      candidate => {
        candidate[2] = [
          null,
          [
            [['Tea is old.'], [1], [['https://a.example/', 'A', null, 'snippet']]],
            [['Not in the text'], [1], [['https://b.example/', 'B']]]
          ]
        ]
        candidate[37] = [['**Planning**\n\nThink.']]
      },
      '3.5 Flash'
    )
    const reply = messages[1]
    expect(reply.references?.map(reference => reference.title)).toEqual(['A', 'B'])
    expect(reply.citationSpans).toEqual([{ start: 11, end: 11, referenceIndexes: [0] }])
    expect(reply.activity).toEqual([{ kind: 'thinking', text: '**Planning**\n\nThink.' }])
    expect(reply.modelName).toBe('Gemini 3.5 Flash')
    expect(detail('x', undefined, 'Synthetic message').messages[1].modelName).toBeUndefined()
  })

  it('drops both forms of the brand from a title', () => {
    expect(cleanDocumentTitle('Tea notes - Google Gemini', 'Gemini')).toBe('Tea notes')
    expect(cleanDocumentTitle('Tea notes - Gemini', 'Gemini')).toBe('Tea notes')
    expect(cleanDocumentTitle('Google Gemini', 'Gemini')).toBeNull()
  })
})

describe('Gemini research plans and steps', () => {
  it('writes the plan where Gemini shows its confirmation card', () => {
    const { messages } = detail(
      'Here is the plan.\nhttp://googleusercontent.com/deep_research_confirmation_content/0\n',
      candidate => {
        candidate[12] = [
          {
            56: [
              'Tea prices',
              [
                [1, 'Research websites', '(1) Find prices:\n   (a) Green tea\n(2) Compare'],
                [2, 'Report']
              ]
            ]
          }
        ]
      }
    )
    expect(messages[1].content).toBe(
      [
        'Here is the plan.',
        '',
        '**Tea prices**',
        '',
        '1. Research websites',
        '   1. Find prices:',
        '      - Green tea',
        '   2. Compare',
        '2. Report'
      ].join('\n')
    )
  })

  it('removes the card without printing its address when the plan is missing', () => {
    const { messages } = detail(
      'Plan.\nhttp://googleusercontent.com/deep_research_confirmation_content/0'
    )
    expect(messages[1].content).toBe('Plan.')
  })

  it('names thinking steps and lists the pages of a search', () => {
    const { messages } = detail('Done', candidate => {
      candidate[37] = [
        ['**Weighing options**\n\nThink.'],
        [
          [
            [''],
            'Searched the web',
            'Google Search',
            'icon',
            [],
            'Searched the web',
            '',
            [['icon', 'https://a.example/', 'A']]
          ],
          [['x'], '', '', '', [], 'Weighing options', 'Think.']
        ]
      ]
    })
    expect(messages[1].activity).toEqual([
      {
        kind: 'search',
        title: 'Searched the web',
        results: [expect.objectContaining({ title: 'A', url: 'https://a.example/' })]
      },
      { kind: 'thinking', title: 'Weighing options', text: 'Think.' }
    ])
  })

  it('describes an image by its alt text when the payload only has a file name', () => {
    const { messages } = detail(
      '<Image alt="A cafe" src="image_generation_content/9"/>',
      candidate => {
        const rich: unknown[] = []
        rich[7] = [[[[null, null, null, [null, 1, 'watermarked_img_1.jpg', IMG]]]]]
        candidate[12] = rich
      }
    )
    expect(messages[1].attachments?.[0].name).toBe('A cafe')
  })
})
