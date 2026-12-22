// @vitest-environment jsdom
// SYNTHETIC test data. These Claude tool shapes (`artifacts` create/update/
// rewrite with MIME types, `visualize:show_widget`, `create_file`, and
// `display_content.code_block`) come from reverse-engineered descriptions in
// other open-source exporters. No captured real fixture contains them and they
// are not live-tested.
import { beforeAll, describe, expect, it, vi } from 'vitest'
import {
  ClaudeArtifactCollector,
  isSingleSvgRoot,
  mapClaudeArtifactMimeType
} from '../../../src/providers/claude-artifact'

const SVG = '<svg xmlns="http://www.w3.org/2000/svg"><circle r="4"/></svg>'

function artifactsTool(input: Record<string, unknown>) {
  return { type: 'tool_use', name: 'artifacts', input }
}

function collect(blocks: Record<string, unknown>[]) {
  const collector = new ClaudeArtifactCollector()
  for (const block of blocks) collector.addBlock(block)
  return collector
}

describe('Claude artifact versions (synthetic)', () => {
  it('reconstructs one final artifact per id from create, update and rewrite', () => {
    const { artifacts } = collect([
      artifactsTool({
        id: 'a1',
        command: 'create',
        type: 'application/vnd.ant.code',
        language: 'python',
        title: 'Script v1',
        content: 'print("one")\nprint("two")\n'
      }),
      artifactsTool({ id: 'a1', command: 'update', old_str: 'one', new_str: 'uno' }),
      artifactsTool({ id: 'a1', command: 'update', old_str: 'two', new_str: 'dos', title: 'v2' })
    ])
    expect(artifacts).toEqual([
      {
        type: 'code',
        language: 'python',
        mimeType: 'application/vnd.ant.code',
        title: 'v2',
        content: 'print("uno")\nprint("dos")\n'
      }
    ])

    const rewritten = collect([
      artifactsTool({ id: 'a1', command: 'create', type: 'text/markdown', content: '# One' }),
      artifactsTool({ id: 'a1', command: 'rewrite', title: 'Doc', content: '# Two' })
    ]).artifacts
    expect(rewritten).toHaveLength(1)
    expect(rewritten[0]).toMatchObject({ type: 'document', title: 'Doc', content: '# Two' })
  })

  it('replaces only the first occurrence of old_str', () => {
    const { artifacts } = collect([
      artifactsTool({ id: 'x', command: 'create', content: 'a a a' }),
      artifactsTool({ id: 'x', command: 'update', old_str: 'a', new_str: 'b' })
    ])
    expect(artifacts[0].content).toBe('b a a')
  })

  it('keeps the last good content and flags an edit that cannot be applied', () => {
    const { artifacts, orphanEdits } = collect([
      artifactsTool({ id: 'x', command: 'create', title: 'Plan', content: 'alpha' }),
      artifactsTool({ id: 'x', command: 'update', old_str: 'missing', new_str: 'beta' }),
      artifactsTool({ id: 'x', command: 'update', old_str: 'alpha' }),
      artifactsTool({ id: 'orphan', command: 'update', old_str: 'a', new_str: 'b' })
    ])
    expect(artifacts).toHaveLength(1)
    expect(artifacts[0].content).toBe('alpha')
    expect(artifacts[0].title).toBe('Plan (2 later edits could not be applied)')
    // An edit with no base version is never turned into a guessed artifact.
    expect(orphanEdits).toBe(1)
  })

  it('clears the unapplied-edit marker after a full rewrite', () => {
    const { artifacts } = collect([
      artifactsTool({ id: 'x', command: 'create', title: 'Plan', content: 'alpha' }),
      artifactsTool({ id: 'x', command: 'update', old_str: 'missing', new_str: 'beta' }),
      artifactsTool({ id: 'x', command: 'rewrite', content: 'gamma' })
    ])
    expect(artifacts[0]).toMatchObject({ title: 'Plan', content: 'gamma' })
  })

  it('keeps separate artifacts for different ids and per-call artifacts without an id', () => {
    const { artifacts } = collect([
      artifactsTool({ id: 'a', command: 'create', content: 'A' }),
      artifactsTool({ id: 'b', command: 'create', content: 'B' }),
      artifactsTool({ title: 'No id', content: 'C' }),
      artifactsTool({ title: 'No id', content: 'C2' })
    ])
    expect(artifacts.map(artifact => artifact.content)).toEqual(['A', 'B', 'C', 'C2'])
  })

  it('maps Claude MIME types onto exported artifact shapes', () => {
    expect(mapClaudeArtifactMimeType('image/svg+xml')).toEqual({
      type: 'code',
      language: 'svg',
      mimeType: 'image/svg+xml'
    })
    expect(mapClaudeArtifactMimeType('application/vnd.ant.mermaid')).toEqual({
      type: 'code',
      language: 'mermaid',
      mimeType: 'application/vnd.ant.mermaid'
    })
    expect(mapClaudeArtifactMimeType('text/html')).toMatchObject({ type: 'html' })
    expect(mapClaudeArtifactMimeType('text/markdown')).toMatchObject({ type: 'document' })
    expect(mapClaudeArtifactMimeType('application/vnd.ant.react')).toEqual({
      type: 'code',
      language: 'jsx',
      mimeType: 'application/vnd.ant.react'
    })
    expect(mapClaudeArtifactMimeType('application/vnd.ant.code', 'rust')).toEqual({
      type: 'code',
      language: 'rust',
      mimeType: 'application/vnd.ant.code'
    })
    expect(mapClaudeArtifactMimeType('html')).toBeNull()

    const { artifacts } = collect([
      artifactsTool({ id: 's', command: 'create', type: 'image/svg+xml', content: SVG })
    ])
    expect(artifacts[0]).toMatchObject({ type: 'code', language: 'svg', mimeType: 'image/svg+xml' })
  })

  it('keeps the older html/document input types working', () => {
    const { artifacts } = collect([
      { type: 'tool_use', name: 'artifacts', input: { type: 'html', content: '<p>x</p>' } },
      { type: 'tool_use', name: 'artifacts', input: { type: 'document', content: 'doc' } },
      { type: 'tool_use', name: 'repl', input: { content: 'x = 1' } }
    ])
    expect(artifacts.map(artifact => [artifact.type, artifact.language])).toEqual([
      ['html', undefined],
      ['document', undefined],
      ['code', undefined]
    ])
  })
})

describe('Claude widget and file artifacts (synthetic)', () => {
  it('maps a single-SVG widget to SVG and other widgets to HTML', () => {
    expect(isSingleSvgRoot(SVG)).toBe(true)
    expect(isSingleSvgRoot(`<?xml version="1.0"?>\n${SVG}`)).toBe(true)
    expect(isSingleSvgRoot(`${SVG}${SVG}`)).toBe(false)
    expect(isSingleSvgRoot(`<div>${SVG}</div>`)).toBe(false)

    const { artifacts } = collect([
      {
        type: 'tool_use',
        name: 'visualize:show_widget',
        input: { title: 'Chart', widget_code: SVG }
      },
      {
        type: 'tool_use',
        name: 'visualize:show_widget',
        input: { title: 'Panel', widget_code: `<div>${SVG}</div>` }
      },
      { type: 'tool_use', name: 'visualize:show_widget', input: { title: 'Empty' } }
    ])
    expect(artifacts).toEqual([
      { type: 'code', language: 'svg', mimeType: 'image/svg+xml', title: 'Chart', content: SVG },
      {
        type: 'html',
        language: 'html',
        mimeType: 'text/html',
        title: 'Panel',
        content: `<div>${SVG}</div>`
      }
    ])
  })

  it('captures create_file text with the file name and extension language', () => {
    const { artifacts } = collect([
      {
        type: 'tool_use',
        name: 'create_file',
        input: { path: '/mnt/out/report.py', file_text: 'print(1)' }
      },
      {
        type: 'tool_use',
        name: 'create_file',
        input: { path: '/mnt/out/notes.md', file_text: '# Notes' }
      },
      { type: 'tool_use', name: 'create_file', input: { path: '/mnt/out/blob.bin' } }
    ])
    expect(artifacts).toEqual([
      { type: 'code', language: 'python', title: 'report.py', content: 'print(1)' },
      {
        type: 'document',
        language: 'markdown',
        mimeType: 'text/markdown',
        title: 'notes.md',
        content: '# Notes'
      }
    ])
  })

  it('de-duplicates files and widgets against display source with identical content', () => {
    const display = (block: Record<string, unknown>) => ({
      type: 'tool_result',
      display_content: block
    })
    const { artifacts } = collect([
      {
        type: 'tool_use',
        name: 'create_file',
        input: { path: 'page.html', file_text: '<p>x</p>' }
      },
      display({
        type: 'json_block',
        json_block: JSON.stringify({ language: 'html', code: '<p>x</p>' })
      }),
      display({ type: 'code_block', language: 'svg', code: SVG }),
      { type: 'tool_use', name: 'visualize:show_widget', input: { title: 'Dot', widget_code: SVG } }
    ])
    expect(artifacts.map(artifact => artifact.title)).toEqual(['page.html', 'Displayed SVG source'])
  })
})

describe('Claude parser artifact integration (synthetic)', () => {
  let ClaudeParser: typeof import('../../../src/contents/claude-parser').ClaudeParser
  beforeAll(async () => {
    vi.stubGlobal('chrome', {
      storage: { local: { get: vi.fn(async () => ({})), set: vi.fn() } },
      runtime: { onMessage: { addListener: vi.fn() } }
    })
    ;({ ClaudeParser } = await import('../../../src/contents/claude-parser'))
  })

  it('exports only the final version of an edited artifact and keeps messages unchanged', async () => {
    document.body.innerHTML =
      '<script>https://claude.ai/api/organizations/11111111-1111-4111-8111-111111111111/chat_conversations</script>'
    const detail = {
      uuid: 'conv-synthetic',
      name: 'Synthetic',
      current_leaf_message_uuid: 'm4',
      chat_messages: [
        {
          uuid: 'm1',
          parent_message_uuid: '00000000-0000-4000-8000-000000000000',
          sender: 'human',
          content: [{ type: 'text', text: 'Draw a dot' }],
          attachments: [{ file_name: 'brief.txt', extracted_content: 'brief' }]
        },
        {
          uuid: 'm2',
          parent_message_uuid: 'm1',
          sender: 'assistant',
          content: [
            { type: 'text', text: 'Here it is.' },
            artifactsTool({ id: 'dot', command: 'create', type: 'image/svg+xml', content: SVG })
          ]
        },
        {
          uuid: 'm3',
          parent_message_uuid: 'm2',
          sender: 'human',
          content: [{ type: 'text', text: 'Bigger' }]
        },
        {
          uuid: 'm4',
          parent_message_uuid: 'm3',
          sender: 'assistant',
          content: [
            { type: 'text', text: 'Done.' },
            artifactsTool({ id: 'dot', command: 'update', old_str: 'r="4"', new_str: 'r="8"' })
          ]
        }
      ]
    }
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: true, status: 200, json: async () => detail }))
    )
    const conversation = await new ClaudeParser().fetchConversationDetail('conv-synthetic')
    expect(conversation?.verification?.transcript.verified).toBe(true)
    expect(conversation?.messages.map(message => message.content)).toEqual([
      'Draw a dot',
      'Here it is.',
      'Bigger',
      'Done.'
    ])
    expect(conversation?.messages[0].attachments).toEqual([
      { type: 'file', name: 'brief.txt', url: '', uploaded: true }
    ])
    const svgArtifacts = conversation?.artifacts?.filter(artifact => artifact.language === 'svg')
    expect(svgArtifacts).toEqual([
      {
        type: 'code',
        language: 'svg',
        mimeType: 'image/svg+xml',
        title: 'Artifact',
        messageId: 'm2',
        content: SVG.replace('r="4"', 'r="8"')
      }
    ])
  })
})
