// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import {
  MAX_SVG_DIAGRAM_BYTES,
  diagramFenceKey,
  fenceBareSvgBlocks,
  findSvgElementEnd,
  isDiagramFence,
  isSvgDocument,
  linkDiagramAssets
} from '../../../src/core/svg-diagram'
import { sanitizeSvg, svgDataUrl, svgDiagramDataUrl } from '../../../src/core/svg-sanitize'
import { removeInlineMarkdownCodeBlocks } from '../../../src/core/inline-media'

const BOX =
  '<svg viewBox="0 0 320 120"><rect x="10" y="10" width="100" height="50" fill="#36c"/></svg>'

function decode(dataUrl: string): string {
  const base64 = dataUrl.replace(/^data:image\/svg\+xml;base64,/, '')
  return new TextDecoder().decode(Uint8Array.from(atob(base64), c => c.charCodeAt(0)))
}

describe('svg diagram detection', () => {
  it('recognizes fenced svg, and xml/html/empty fences holding a single svg root', () => {
    expect(isDiagramFence('svg', BOX)).toBe(true)
    expect(isDiagramFence('SVG', `\n${BOX}\n`)).toBe(true)
    expect(isDiagramFence('xml', `<?xml version="1.0" encoding="UTF-8"?>\n${BOX}`)).toBe(true)
    expect(isDiagramFence('html', BOX)).toBe(true)
    expect(isDiagramFence('', `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "x">\n${BOX}`)).toBe(
      true
    )
    expect(isDiagramFence('html', `<div>${BOX}</div>`)).toBe(false)
    expect(isDiagramFence('xml', `${BOX}\n<p>after</p>`)).toBe(false)
    expect(isDiagramFence('python', BOX)).toBe(false)
    expect(isDiagramFence('svg', '<svg viewBox="0 0 1 1"><rect/>')).toBe(false)
  })

  it('matches nested svg elements and ignores svg tags in comments', () => {
    const nested = '<svg><svg x="1"><rect/></svg><!-- </svg> --><circle r="1"/></svg>'
    expect(findSvgElementEnd(nested, 0)).toBe(nested.length)
    expect(isSvgDocument(nested)).toBe(true)
    expect(findSvgElementEnd('<svg><svg></svg>', 0)).toBe(-1)
  })

  it('fences bare block-level svg, including svg spanning blank lines', () => {
    const content = `Here is the chart:\n<svg viewBox="0 0 10 10">\n  <rect width="5" height="5"/>\n\n  <text>A</text>\n</svg>\nAfter.`
    expect(fenceBareSvgBlocks(content)).toBe(
      'Here is the chart:\n```svg\n<svg viewBox="0 0 10 10">\n  <rect width="5" height="5"/>\n\n  <text>A</text>\n</svg>\n```\nAfter.'
    )
  })

  it('uses a fence longer than any backtick run inside the svg', () => {
    const content = '<svg><text>````</text><rect/></svg>'
    expect(fenceBareSvgBlocks(content)).toBe(`\`\`\`\`\`svg\n${content}\n\`\`\`\`\``)
  })

  it('leaves inline code, fenced code, inline markup and unclosed svg untouched', () => {
    const inline = 'Use `<svg viewBox="0 0 1 1"></svg>` in HTML.'
    expect(fenceBareSvgBlocks(inline)).toBe(inline)
    const fenced = '```html\n<div>\n<svg><rect/></svg>\n</div>\n```'
    expect(fenceBareSvgBlocks(fenced)).toBe(fenced)
    const unclosed = 'Broken:\n<svg viewBox="0 0 1 1">\n<rect/>'
    expect(fenceBareSvgBlocks(unclosed)).toBe(unclosed)
    const trailing = '<svg><rect/></svg> and more text'
    expect(fenceBareSvgBlocks(trailing)).toBe(trailing)
    const multiline = 'Text `with\n<svg><rect/></svg>` span'
    expect(fenceBareSvgBlocks(multiline)).toBe(multiline)
  })

  it('bounds the work spent on many unclosed svg tags', () => {
    const text = '<svg>\n'.repeat(20000)
    const started = Date.now()
    expect(fenceBareSvgBlocks(text)).toBe(text)
    expect(Date.now() - started).toBeLessThan(2000)
  })

  it('is idempotent and keeps unrelated text byte for byte', () => {
    const content = `A  \n\n${BOX}\n\n~~~js\nconst a = '<svg>'\n~~~\n\tB`
    const once = fenceBareSvgBlocks(content)
    expect(fenceBareSvgBlocks(once)).toBe(once)
    expect(once).toBe(`A  \n\n\`\`\`svg\n${BOX}\n\`\`\`\n\n~~~js\nconst a = '<svg>'\n~~~\n\tB`)
  })
})

describe('svg sanitization', () => {
  it('removes script, event handlers, foreignObject and javascript: links', () => {
    const svg = sanitizeSvg(
      '<svg viewBox="0 0 10 10" onload="alert(1)"><script>alert(2)</script>' +
        '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">html</div></foreignObject>' +
        '<a href="javascript:alert(3)"><rect width="5" height="5" onclick="alert(4)"/></a></svg>'
    )!
    expect(svg).not.toMatch(/script|alert|onload|onclick|foreignObject|javascript|html/i)
    expect(svg).toContain('<rect')
  })

  it('allows only fragment references and raster data: images', () => {
    const svg = sanitizeSvg(
      '<svg viewBox="0 0 10 10"><defs><path id="p" d="M0 0L1 1"/></defs>' +
        '<use href="#p"/><use xlink:href="#p" x="1"/><use href="https://evil.test/x.svg#p"/>' +
        '<image href="https://evil.test/a.png" width="1" height="1"/>' +
        '<image href="data:image/png;base64,iVBORw0KGgo=" width="2" height="2"/>' +
        '<image href="data:image/svg+xml;base64,PHN2Zy8+" width="3" height="3"/></svg>'
    )!
    expect(svg).not.toContain('evil.test')
    expect(svg).not.toContain('xlink')
    expect(svg.match(/<use [^>]*href="#p"/g)).toHaveLength(2)
    expect(svg).toContain('data:image/png;base64')
    expect(svg).not.toContain('data:image/svg+xml')
  })

  it('neutralizes external url() and @import in styles', () => {
    const svg = sanitizeSvg(
      '<svg viewBox="0 0 10 10"><style>@import url("https://evil.test/a.css"); ' +
        '.a{fill:url(https://evil.test/p.svg#x)} .b{fill:url(#g)}</style>' +
        '<linearGradient id="g"/><rect class="a" width="1" height="1" ' +
        'style="fill:url(\'http://evil.test/i.png\')" filter="url(http://evil.test/f)"/>' +
        '<rect fill="url(#g)" width="2" height="2"/></svg>'
    )!
    expect(svg).not.toContain('evil.test')
    expect(svg).not.toContain('@import')
    expect(svg).toContain('url(#g)')
  })

  it('adds xmlns and an intrinsic size derived from viewBox or width/height', () => {
    const fromBox = sanitizeSvg(BOX)!
    expect(fromBox).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
    expect(fromBox).toContain('width="320"')
    expect(fromBox).toContain('height="120"')
    const fromSize = sanitizeSvg('<svg width="200px" height="100"><circle r="5"/></svg>')!
    expect(fromSize).toContain('viewBox="0 0 200 100"')
    const percent = sanitizeSvg('<svg viewBox="0 0 40 20" width="100%"><circle r="5"/></svg>')!
    expect(percent).toContain('width="40"')
    expect(percent).toContain('height="20"')
    const oneSide = sanitizeSvg('<svg viewBox="0 0 40 20" width="80"><circle r="5"/></svg>')!
    expect(oneSide).toContain('height="40"')
  })

  it('serializes as well-formed XML even for HTML entities', () => {
    const svg = sanitizeSvg('<svg viewBox="0 0 10 10"><text>a&nbsp;b &amp; c</text></svg>')!
    const parsed = new DOMParser().parseFromString(svg, 'image/svg+xml')
    expect(parsed.getElementsByTagName('parsererror')).toHaveLength(0)
    expect(parsed.documentElement.textContent).toBe('a b & c')
  })

  it('returns null for oversized, malformed or empty diagrams', () => {
    const huge = `<svg viewBox="0 0 1 1"><path d="${'M0 0'.repeat(MAX_SVG_DIAGRAM_BYTES / 4)}"/></svg>`
    expect(sanitizeSvg(huge)).toBeNull()
    expect(sanitizeSvg('<svg><rect/>')).toBeNull()
    expect(sanitizeSvg('<svg><title>only a title</title></svg>')).toBeNull()
    expect(sanitizeSvg('<svg><script>alert(1)</script></svg>')).toBeNull()
    expect(sanitizeSvg('<div>not svg</div>')).toBeNull()
  })

  it('builds UTF-8 safe base64 data URLs', () => {
    const url = svgDiagramDataUrl('<svg viewBox="0 0 10 10"><text>图表 — ✓</text></svg>')!
    expect(url).toMatch(/^data:image\/svg\+xml;base64,[A-Za-z0-9+/=]+$/)
    expect(decode(url)).toContain('图表 — ✓')
    expect(decode(svgDataUrl('<svg/>'))).toBe('<svg/>')
  })
})

describe('diagram fences in Markdown helpers', () => {
  it('keeps diagram fences when code blocks are removed with a keep predicate', () => {
    const content = 'A\n```svg\n' + BOX + '\n```\n```js\nx()\n```\nB'
    expect(removeInlineMarkdownCodeBlocks(content)).toBe('A\nB')
    expect(removeInlineMarkdownCodeBlocks(content, isDiagramFence)).toBe(
      'A\n```svg\n' + BOX + '\n```\nB'
    )
  })

  it('links stored diagram files right before their fence', () => {
    const paths: string[] = []
    const content = `Intro\n\n  \`\`\`svg\n${BOX}\n  \`\`\`\n\n\`\`\`js\nx()\n\`\`\``
    const linked = linkDiagramAssets(content, source => {
      expect(source).toBe(BOX)
      paths.push('assets/diagram-1.svg')
      return paths[0]
    })
    expect(linked).toBe(
      `Intro\n\n  ![Diagram](assets/diagram-1.svg)\n\n  \`\`\`svg\n${BOX}\n  \`\`\`\n\n\`\`\`js\nx()\n\`\`\``
    )
    expect(linkDiagramAssets(content, () => null)).toBe(content)
  })

  it('keys pre-rendered diagrams by language and trimmed code', () => {
    expect(diagramFenceKey('Mermaid ', '\ngraph TD; A-->B\n')).toBe('mermaid\ngraph TD; A-->B')
  })
})
