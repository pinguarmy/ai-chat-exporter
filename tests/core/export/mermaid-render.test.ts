// @vitest-environment jsdom
// The real library needs layout, which jsdom lacks: this mocks it and checks
// only the loading, configuration and DOM cleanup around it.
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mermaid = vi.hoisted(() => ({
  initialize: vi.fn(),
  render: vi.fn()
}))
vi.mock('mermaid', () => ({ default: mermaid }))

import {
  MERMAID_CONFIG,
  foreignObjectLabelsToText,
  loadMermaidRenderer
} from '../../../src/core/mermaid-render'

beforeEach(() => {
  mermaid.render.mockReset()
})

describe('mermaid renderer', () => {
  it('initializes the library once with strict, SVG-label settings', async () => {
    mermaid.render.mockResolvedValue({ svg: '<svg></svg>' })
    const first = await loadMermaidRenderer()
    const second = await loadMermaidRenderer()
    await first('flowchart TD\n  A --> B')
    await second('flowchart TD\n  A --> B')
    expect(mermaid.initialize).toHaveBeenCalledTimes(1)
    expect(mermaid.initialize).toHaveBeenCalledWith(MERMAID_CONFIG)
    expect(MERMAID_CONFIG).toMatchObject({
      securityLevel: 'strict',
      htmlLabels: false,
      flowchart: { htmlLabels: false },
      deterministicIds: true,
      startOnLoad: false
    })
    expect(MERMAID_CONFIG.secure).toContain('htmlLabels')
    const [firstId] = mermaid.render.mock.calls[0]
    const [secondId] = mermaid.render.mock.calls[1]
    expect(firstId).not.toBe(secondId)
  })

  it('removes its layout host after success and after failure', async () => {
    const render = await loadMermaidRenderer()
    const before = document.body.childElementCount
    mermaid.render.mockImplementationOnce(async (_id: string, _code: string, host: Element) => {
      expect(host.isConnected).toBe(true)
      return { svg: '<svg></svg>' }
    })
    await render('flowchart TD\n  A --> B')
    mermaid.render.mockRejectedValueOnce(new Error('Parse error'))
    await expect(render('flowchart TD\n  A -->')).rejects.toThrow('Parse error')
    expect(document.body.childElementCount).toBe(before)
  })

  it('turns leftover foreignObject labels into SVG text', () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50"><g><foreignObject x="10" y="10" width="40" height="20"><div xmlns="http://www.w3.org/1999/xhtml"><span>Hello  world</span></div></foreignObject><foreignObject width="5" height="5"></foreignObject></g></svg>'
    const converted = foreignObjectLabelsToText(svg)
    expect(converted).not.toContain('foreignObject')
    const doc = new DOMParser().parseFromString(converted, 'image/svg+xml')
    const text = doc.querySelector('text')!
    expect(text.textContent).toBe('Hello world')
    expect(text.getAttribute('x')).toBe('30')
    expect(text.getAttribute('y')).toBe('20')
    expect(foreignObjectLabelsToText('<svg></svg>')).toBe('<svg></svg>')
  })
})
