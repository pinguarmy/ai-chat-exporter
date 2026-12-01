// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { paintMathForRaster } from '../../../src/core/pdf-math-paint'

type Rect = { left: number; right: number; top: number; bottom: number }
const rects = new Map<Element, Rect>()

function place(element: Element | null, rect: Rect): void {
  if (!element) throw new Error('missing element')
  rects.set(element, rect)
}

function host(markup: string): HTMLElement {
  document.body.innerHTML = `<div class="latex">${markup}</div>`
  const element = document.querySelector<HTMLElement>('.latex')
  if (!element) throw new Error('missing host')
  place(element, { left: 0, right: 200, top: 0, bottom: 80 })
  return element
}

beforeEach(() => {
  rects.clear()
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const rect = rects.get(this) ?? { left: 0, right: 0, top: 0, bottom: 0 }
    return {
      ...rect,
      x: rect.left,
      y: rect.top,
      width: rect.right - rect.left,
      height: rect.bottom - rect.top,
      toJSON: () => rect
    } as DOMRect
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  document.body.innerHTML = ''
})

describe('paintMathForRaster', () => {
  it('draws a fraction bar between numerator and denominator across the fraction', () => {
    const element = host('<math><mfrac><mi>a</mi><mi>b</mi></mfrac></math>')
    place(element.querySelector('mfrac'), { left: 10, right: 60, top: 5, bottom: 45 })
    place(element.querySelector('mi'), { left: 30, right: 40, top: 5, bottom: 22 })
    place(element.querySelectorAll('mi')[1], { left: 30, right: 40, top: 28, bottom: 45 })

    const restore = paintMathForRaster(document.body)
    const bar = element.querySelector('svg.pdf-math-paint rect')
    expect(bar?.getAttribute('x')).toBe('10')
    expect(bar?.getAttribute('width')).toBe('50')
    const y = Number(bar?.getAttribute('y'))
    const height = Number(bar?.getAttribute('height'))
    expect(y + height / 2).toBeCloseTo(25, 1)

    restore()
    expect(element.querySelector('svg')).toBeNull()
  })

  it('leaves fractions with a zero line thickness, such as binomials, without a bar', () => {
    const element = host('<math><mfrac linethickness="0px"><mi>n</mi><mi>k</mi></mfrac></math>')
    place(element.querySelector('mfrac'), { left: 10, right: 30, top: 5, bottom: 45 })
    paintMathForRaster(document.body)
    expect(element.querySelector('svg')).toBeNull()
  })

  it('draws a radical sign and its bar over the radicand', () => {
    const element = host('<math><msqrt><mi>x</mi></msqrt></math>')
    place(element.querySelector('msqrt'), { left: 10, right: 50, top: 2, bottom: 30 })
    place(element.querySelector('mi'), { left: 24, right: 50, top: 8, bottom: 28 })

    paintMathForRaster(document.body)
    const d = element.querySelector('svg.pdf-math-paint path')?.getAttribute('d') ?? ''
    expect(d.match(/[ML]/g)).toHaveLength(5)
    expect(d.endsWith(' 5')).toBe(true)
    expect(d).toContain('L50 5')
  })

  it('stretches delimiters to the fenced content and hides the text-size glyph', () => {
    const element = host(
      '<math><mrow><mo fence="true">(</mo><mfrac><mi>a</mi><mi>b</mi></mfrac><mo fence="true">)</mo></mrow></math>'
    )
    const [open, close] = Array.from(element.querySelectorAll<HTMLElement>('mo'))
    place(open, { left: 10, right: 16, top: 16, bottom: 32 })
    place(element.querySelector('mfrac'), { left: 16, right: 40, top: 4, bottom: 44 })
    place(close, { left: 40, right: 46, top: 16, bottom: 32 })

    const restore = paintMathForRaster(document.body)
    const paths = Array.from(element.querySelectorAll('svg.pdf-math-paint path'))
    const fences = paths.filter(path => /^M[\d.]+ 4 Q/.test(path.getAttribute('d') ?? ''))
    expect(fences).toHaveLength(2)
    expect(open.getAttribute('style')).toContain('color: transparent')

    restore()
    expect(open.getAttribute('style')).toBeNull()
    expect(element.querySelector('svg')).toBeNull()
  })

  it('keeps delimiters that are not meant to stretch', () => {
    const element = host(
      '<math><mrow><mo stretchy="false">(</mo><mfrac><mi>a</mi><mi>b</mi></mfrac></mrow></math>'
    )
    const open = element.querySelector<HTMLElement>('mo')
    place(open, { left: 10, right: 16, top: 16, bottom: 32 })
    place(element.querySelector('mfrac'), { left: 16, right: 40, top: 4, bottom: 44 })
    paintMathForRaster(document.body)
    expect(open?.getAttribute('style')).toBeNull()
  })
})
