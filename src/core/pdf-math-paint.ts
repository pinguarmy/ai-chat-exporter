/**
 * html2canvas paints text and CSS boxes, but not what the MathML engine draws
 * itself: fraction bars, radical signs and stretched delimiters. Before a PDF
 * page is rasterized, draw those parts as SVG from the browser's own layout and
 * hide the unstretched delimiter glyphs html2canvas would otherwise paint at
 * text size. The returned function removes everything that was added.
 */
const SVG_NS = 'http://www.w3.org/2000/svg'
const FENCES = new Set([
  '(',
  ')',
  '[',
  ']',
  '{',
  '}',
  '|',
  '‖',
  '∥',
  '⟨',
  '⟩',
  '〈',
  '〉',
  '⌊',
  '⌋',
  '⌈',
  '⌉'
])

interface Box {
  left: number
  right: number
  top: number
  bottom: number
}

type Shape = { tag: 'rect' | 'path'; attrs: Record<string, string> }

const round = (value: number) => String(Math.round(value * 100) / 100)

function fontSize(element: Element): number {
  return parseFloat(getComputedStyle(element).fontSize) || 16
}

function union(boxes: Box[]): Box {
  return {
    left: Math.min(...boxes.map(box => box.left)),
    right: Math.max(...boxes.map(box => box.right)),
    top: Math.min(...boxes.map(box => box.top)),
    bottom: Math.max(...boxes.map(box => box.bottom))
  }
}

function stroke(d: string, width: number, color: string): Shape {
  return {
    tag: 'path',
    attrs: {
      d,
      fill: 'none',
      stroke: color,
      'stroke-width': round(width),
      'stroke-linejoin': 'round',
      'stroke-linecap': 'round'
    }
  }
}

function line(points: Array<[number, number]>): string {
  return points.map(([x, y], index) => `${index ? 'L' : 'M'}${round(x)} ${round(y)}`).join(' ')
}

/** Ruler thickness from a MathML `linethickness` value; null means no bar. */
function ruleThickness(value: string | null, em: number): number | null {
  const fallback = em / 18
  if (value === null || value.trim() === '') return Math.max(0.75, fallback)
  const amount = parseFloat(value)
  if (!Number.isFinite(amount)) return Math.max(0.75, fallback)
  if (amount === 0) return null
  const unit = value.trim().replace(/^[\d.+-]+/, '')
  const pixels =
    unit === 'px'
      ? amount
      : unit === 'em'
        ? amount * em
        : unit === ''
          ? amount * fallback
          : fallback
  return Math.max(0.75, pixels)
}

function fencePath(text: string, box: Box, em: number): string {
  const top = box.top
  const bottom = box.bottom
  const middle = (top + bottom) / 2
  const width = Math.max(box.right - box.left, 0.35 * em)
  const left = (box.left + box.right) / 2 - width / 2
  const x = (fraction: number) => left + fraction * width
  switch (text) {
    case '(':
      return `M${round(x(0.8))} ${round(top)} Q${round(x(0.05))} ${round(middle)} ${round(x(0.8))} ${round(bottom)}`
    case ')':
      return `M${round(x(0.2))} ${round(top)} Q${round(x(0.95))} ${round(middle)} ${round(x(0.2))} ${round(bottom)}`
    case '[':
      return line([
        [x(0.8), top],
        [x(0.3), top],
        [x(0.3), bottom],
        [x(0.8), bottom]
      ])
    case ']':
      return line([
        [x(0.2), top],
        [x(0.7), top],
        [x(0.7), bottom],
        [x(0.2), bottom]
      ])
    case '⌊':
      return line([
        [x(0.3), top],
        [x(0.3), bottom],
        [x(0.8), bottom]
      ])
    case '⌋':
      return line([
        [x(0.7), top],
        [x(0.7), bottom],
        [x(0.2), bottom]
      ])
    case '⌈':
      return line([
        [x(0.8), top],
        [x(0.3), top],
        [x(0.3), bottom]
      ])
    case '⌉':
      return line([
        [x(0.2), top],
        [x(0.7), top],
        [x(0.7), bottom]
      ])
    case '⟨':
    case '〈':
      return line([
        [x(0.8), top],
        [x(0.2), middle],
        [x(0.8), bottom]
      ])
    case '⟩':
    case '〉':
      return line([
        [x(0.2), top],
        [x(0.8), middle],
        [x(0.2), bottom]
      ])
    case '|':
      return line([
        [x(0.5), top],
        [x(0.5), bottom]
      ])
    case '‖':
    case '∥':
      return `${line([
        [x(0.3), top],
        [x(0.3), bottom]
      ])} ${line([
        [x(0.7), top],
        [x(0.7), bottom]
      ])}`
    case '{':
    case '}': {
      const flip = text === '}'
      const at = (fraction: number) => round(x(flip ? 1 - fraction : fraction))
      const quarter = top + (bottom - top) / 4
      const threeQuarters = top + ((bottom - top) * 3) / 4
      return [
        `M${at(0.85)} ${round(top)}`,
        `Q${at(0.45)} ${round(top)} ${at(0.45)} ${round(quarter)}`,
        `L${at(0.45)} ${round(middle - 0.1 * em)}`,
        `Q${at(0.45)} ${round(middle)} ${at(0.1)} ${round(middle)}`,
        `Q${at(0.45)} ${round(middle)} ${at(0.45)} ${round(middle + 0.1 * em)}`,
        `L${at(0.45)} ${round(threeQuarters)}`,
        `Q${at(0.45)} ${round(bottom)} ${at(0.85)} ${round(bottom)}`
      ].join(' ')
    }
    default:
      return ''
  }
}

/** Make an element's own glyphs transparent; returns the undo step. */
function hideGlyph(element: Element): () => void {
  const style = (element as Partial<ElementCSSInlineStyle>).style
  if (style) {
    const previous = style.getPropertyValue('color')
    const priority = style.getPropertyPriority('color')
    style.setProperty('color', 'transparent', 'important')
    return () => {
      if (previous) style.setProperty('color', previous, priority)
      else style.removeProperty('color')
    }
  }
  // DOM shims without MathML inline styles still honour the attribute.
  const previous = element.getAttribute('style')
  element.setAttribute('style', `${previous ? `${previous};` : ''}color: transparent !important`)
  return () => {
    if (previous === null) element.removeAttribute('style')
    else element.setAttribute('style', previous)
  }
}

export function paintMathForRaster(root: HTMLElement): () => void {
  const undo: Array<() => void> = []
  root.querySelectorAll<HTMLElement>('.latex').forEach(host => {
    const math = host.querySelector('math')
    if (!math) return
    const hostRect = host.getBoundingClientRect()
    const local = (element: Element): Box => {
      const rect = element.getBoundingClientRect()
      const dx = host.scrollLeft - hostRect.left - host.clientLeft
      const dy = host.scrollTop - hostRect.top - host.clientTop
      return {
        left: rect.left + dx,
        right: rect.right + dx,
        top: rect.top + dy,
        bottom: rect.bottom + dy
      }
    }
    const color = getComputedStyle(math).color || '#202124'
    const shapes: Shape[] = []

    math.querySelectorAll('mfrac').forEach(fraction => {
      const [numerator, denominator] = Array.from(fraction.children)
      if (!numerator || !denominator) return
      const thickness = ruleThickness(fraction.getAttribute('linethickness'), fontSize(fraction))
      if (thickness === null) return
      const box = local(fraction)
      if (box.right <= box.left) return
      const y = (local(numerator).bottom + local(denominator).top) / 2
      shapes.push({
        tag: 'rect',
        attrs: {
          x: round(box.left),
          y: round(y - thickness / 2),
          width: round(box.right - box.left),
          height: round(thickness),
          fill: color
        }
      })
    })

    math.querySelectorAll('msqrt, mroot').forEach(radical => {
      const children = Array.from(radical.children)
      const radicand = radical.localName === 'mroot' ? children.slice(0, 1) : children
      if (radicand.length === 0) return
      const outer = local(radical)
      const inner = union(radicand.map(local))
      if (inner.right <= inner.left) return
      const em = fontSize(radical)
      const thickness = Math.max(0.8, em / 16)
      const barY = Math.max(outer.top + thickness / 2, (outer.top + inner.top) / 2)
      const signRight = inner.left - 0.05 * em
      const width =
        radical.localName === 'mroot'
          ? 0.7 * em
          : Math.min(Math.max(inner.left - outer.left, 0.45 * em), 0.9 * em)
      const signLeft = signRight - width
      const bottom = Math.min(outer.bottom, inner.bottom + 0.08 * em)
      const height = bottom - barY
      shapes.push(
        stroke(
          line([
            [signLeft, barY + 0.6 * height],
            [signLeft + 0.2 * width, barY + 0.5 * height],
            [signLeft + 0.55 * width, bottom],
            [signRight, barY],
            [Math.max(outer.right, inner.right), barY]
          ]),
          thickness,
          color
        )
      )
    })

    math.querySelectorAll<HTMLElement>('mo').forEach(operator => {
      const text = (operator.textContent || '').trim()
      if (!FENCES.has(text) || operator.getAttribute('stretchy') === 'false') return
      const em = fontSize(operator)
      const own = local(operator)
      // Use the browser's stretched box when it has one. Without a math font the
      // browser leaves the glyph at text size, so stretch to the fenced content.
      let box: Box | null = own.bottom - own.top >= 1.45 * em ? own : null
      if (!box && operator.parentElement) {
        const content = Array.from(operator.parentElement.children).filter(
          child =>
            child !== operator &&
            !(child.localName === 'mo' && FENCES.has((child.textContent || '').trim()))
        )
        if (content.length > 0) {
          const extent = union(content.map(local))
          const target = extent.bottom - extent.top
          if (target >= 1.45 * em && own.bottom - own.top < 0.8 * target) {
            box = { left: own.left, right: own.right, top: extent.top, bottom: extent.bottom }
          }
        }
      }
      if (!box) return
      const d = fencePath(text, box, em)
      if (!d) return
      shapes.push(stroke(d, Math.max(0.8, em / 14), color))
      undo.push(hideGlyph(operator))
    })

    if (shapes.length === 0) return
    if (getComputedStyle(host).position === 'static') {
      const previous = host.style.position
      host.style.position = 'relative'
      undo.push(() => {
        host.style.position = previous
      })
    }
    const width = Math.max(host.scrollWidth, hostRect.width, 1)
    const height = Math.max(host.scrollHeight, hostRect.height, 1)
    const svg = document.createElementNS(SVG_NS, 'svg')
    svg.setAttribute('class', 'pdf-math-paint')
    svg.setAttribute('aria-hidden', 'true')
    svg.setAttribute('width', round(width))
    svg.setAttribute('height', round(height))
    svg.setAttribute('viewBox', `0 0 ${round(width)} ${round(height)}`)
    svg.setAttribute('style', 'position:absolute;left:0;top:0;overflow:visible;pointer-events:none')
    for (const shape of shapes) {
      const element = document.createElementNS(SVG_NS, shape.tag)
      for (const [name, value] of Object.entries(shape.attrs)) element.setAttribute(name, value)
      svg.appendChild(element)
    }
    host.appendChild(svg)
    undo.push(() => svg.remove())
  })
  return () => {
    for (const step of undo.reverse()) step()
  }
}
