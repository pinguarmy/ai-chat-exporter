/**
 * Script of an exported HTML file that brings Intelligent UI replies to life.
 *
 * It runs in the reader's browser, outside the extension. Each reply is followed
 * by its saved markup; when a control is used, the reply is drawn again with the
 * same code that drew it for the export (`core/dil-html.ts`). The reply's own
 * code only ever runs in that module's bounded evaluator.
 */
import { Builtin, Closure, Evaluator, parseDilExpression, type Value } from '../core/dil-expression'
import { interactiveOptions, storedState, type InteractiveData } from '../core/dil-html-data'
import { renderDilHtml, type DilHandler, type DilState } from '../core/dil-html'
import { parseDilMarkup } from '../core/dil-markup'

const ACTIVE = /^(?:script|iframe|object|embed|link|meta|base|form)$/i

/** Defence in depth: the renderer emits none of these. */
function strip(root: DocumentFragment): void {
  for (const element of Array.from(root.querySelectorAll('*'))) {
    if (ACTIVE.test(element.localName)) element.remove()
    else
      for (const { name, value } of Array.from(element.attributes))
        if (/^on/i.test(name) || (/^(?:href|src)$/i.test(name) && /^\s*javascript:/i.test(value)))
          element.removeAttribute(name)
  }
}

/** Make `from` equal to `to` in place, so a control that is in use stays in use. */
function morph(from: Element, to: Element): void {
  for (const { name } of Array.from(from.attributes))
    if (!to.hasAttribute(name)) from.removeAttribute(name)
  for (const { name, value } of Array.from(to.attributes))
    if (from.getAttribute(name) !== value) from.setAttribute(name, value)
  if (from instanceof HTMLInputElement) {
    if (from.type === 'checkbox') from.checked = to.hasAttribute('checked')
    else if (from !== document.activeElement || from.type === 'range')
      from.value = to.getAttribute('value') ?? ''
    return
  }
  const before = Array.from(from.childNodes)
  const after = Array.from(to.childNodes)
  after.forEach((next, i) => {
    const current = before[i]
    if (!current) from.append(next)
    else if (
      current instanceof Element &&
      next instanceof Element &&
      current.nodeName === next.nodeName
    )
      morph(current, next)
    else if (current.nodeType === Node.TEXT_NODE && next.nodeType === Node.TEXT_NODE) {
      if (current.nodeValue !== next.nodeValue) current.nodeValue = next.nodeValue
    } else current.replaceWith(next)
  })
  before.slice(after.length).forEach(node => node.remove())
}

function mount(root: HTMLElement, data: InteractiveData): void {
  const parsed = parseDilMarkup(data.source)
  const cache = new Map<string, string>()
  const options = interactiveOptions(data, cache, url =>
    window.open(url, '_blank', 'noopener,noreferrer')
  )
  let state: DilState = storedState(data.state)
  let saved: DilState = { ...state }
  let handlers: DilHandler[] = []
  let frame = 0
  let used = false

  const draw = () => {
    frame = 0
    if (cache.size > 2000) cache.clear()
    try {
      const drawn = renderDilHtml(parsed, state, options, (name, value) => {
        state[name] = value
        frame ||= requestAnimationFrame(draw)
      })
      const template = document.createElement('template')
      template.innerHTML = drawn.html
      strip(template.content)
      const next = document.createElement('div')
      for (const { name, value } of Array.from(root.attributes)) next.setAttribute(name, value)
      next.append(template.content)
      morph(root, next)
      handlers = drawn.handlers
      saved = { ...state }
    } catch {
      // Keep the last state that could be drawn.
      state = { ...saved }
      if (used) refuse()
    }
  }

  const refuse = () => document.dispatchEvent(new CustomEvent('ace-unavailable'))

  const act = (control: Element, args: Value[]) => {
    const handler = handlers[Number(control.getAttribute('data-act'))]
    if (!handler) return
    used = true
    try {
      const evaluator = new Evaluator()
      const action = evaluator.evaluate(parseDilExpression(handler.source), handler.env)
      if (!(action instanceof Closure || action instanceof Builtin)) throw new Error()
      evaluator.call(action, args)
    } catch {
      // Asking the assistant, loading data and the like need the original chat.
      refuse()
    }
  }

  root.addEventListener('click', event => {
    const button = (event.target as Element).closest?.('button[data-act]')
    if (!button) return
    const value = button.getAttribute('data-value')
    act(button, value === null ? [] : [JSON.parse(value) as Value])
  })
  root.addEventListener('input', event => {
    const input = event.target
    if (!(input instanceof HTMLInputElement) || !input.dataset.act) return
    act(input, [
      input.type === 'checkbox'
        ? input.checked
        : input.type === 'text'
          ? input.value
          : Number(input.value)
    ])
  })
  draw()
}

for (const element of Array.from(document.querySelectorAll('script.ui-data'))) {
  const root = element.previousElementSibling
  if (!(root instanceof HTMLElement)) continue
  try {
    mount(root, JSON.parse(element.textContent || '') as InteractiveData)
  } catch {
    // The reply stays as it was exported.
  }
}
