/**
 * Script of every exported HTML file: theme, copy buttons, outline, enlarged
 * images and the height of embedded pages. It runs in the reader's browser,
 * outside the extension; without it the page still shows everything.
 */
const root = document.documentElement
const label = (name: string) => document.body.getAttribute(`data-${name}`) ?? ''
root.classList.add('js')

const THEME_KEY = 'ai-chat-export-theme'
const dark = () =>
  root.dataset.theme
    ? root.dataset.theme === 'dark'
    : matchMedia('(prefers-color-scheme: dark)').matches
try {
  const saved = localStorage.getItem(THEME_KEY)
  if (saved === 'dark' || saved === 'light') root.dataset.theme = saved
} catch {
  // Storage can be blocked for local files.
}

let toastTimer = 0
function toast(text: string): void {
  let box = document.querySelector<HTMLElement>('.toast')
  if (!box) {
    box = document.createElement('div')
    box.className = 'toast'
    box.setAttribute('role', 'status')
    document.body.append(box)
  }
  box.textContent = text
  box.classList.add('shown')
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => box.classList.remove('shown'), 3200)
}
document.addEventListener('ace-unavailable', () => toast(label('offline')))

async function copyText(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // The clipboard API is missing on some local files.
    const area = document.createElement('textarea')
    area.value = text
    area.style.position = 'fixed'
    area.style.opacity = '0'
    document.body.append(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  }
}

/** Show an image or an embedded page over the whole window. */
function enlarge(content: Element): void {
  const dialog = document.createElement('dialog')
  dialog.className = content instanceof HTMLIFrameElement ? 'viewer frame' : 'viewer'
  const close = document.createElement('button')
  close.type = 'button'
  close.className = 'viewer-close'
  close.textContent = label('close')
  close.addEventListener('click', () => dialog.close())
  dialog.append(content, close)
  dialog.addEventListener('click', event => {
    if (event.target === dialog || event.target instanceof HTMLImageElement) dialog.close()
  })
  dialog.addEventListener('close', () => dialog.remove())
  document.body.append(dialog)
  dialog.showModal()
}

document.addEventListener('click', event => {
  const target = event.target
  if (!(target instanceof Element)) return
  const button = target.closest('button')
  if (button?.matches('.copy')) {
    const code = button.closest('.code')?.querySelector('pre')?.textContent ?? ''
    void copyText(code).then(() => {
      button.textContent = label('copied')
      setTimeout(() => (button.textContent = label('copy')), 1600)
    })
  } else if (button?.matches('.theme-toggle')) {
    root.dataset.theme = dark() ? 'light' : 'dark'
    try {
      localStorage.setItem(THEME_KEY, root.dataset.theme)
    } catch {
      // The choice then lasts until the page is closed.
    }
  } else if (button?.matches('.print')) print()
  else if (button?.matches('.enlarge')) {
    const frame = button.closest('.artifact')?.querySelector('iframe')
    if (!frame) return
    const copy = frame.cloneNode() as HTMLIFrameElement
    copy.removeAttribute('style')
    copy.removeAttribute('loading')
    enlarge(copy)
  } else if (target instanceof HTMLImageElement && !target.closest('a, dialog')) {
    const image = document.createElement('img')
    image.src = target.src
    image.alt = target.alt
    enlarge(image)
  } else {
    // Web links leave the saved page open.
    const link = target.closest<HTMLAnchorElement>('a[href]')
    if (link && /^https?:$/.test(link.protocol) && link.getAttribute('href')?.[0] !== '#') {
      link.target = '_blank'
      link.rel = 'noopener noreferrer'
    }
  }
})

// Embedded pages report their height; they have no other access to this page.
addEventListener('message', event => {
  const height = (event.data as { aceHeight?: unknown } | null)?.aceHeight
  if (typeof height !== 'number' || !Number.isFinite(height)) return
  for (const frame of Array.from(document.querySelectorAll<HTMLIFrameElement>('.artifact iframe')))
    if (frame.contentWindow === event.source)
      frame.style.height = `${Math.min(900, Math.max(160, Math.ceil(height)))}px`
})

// Folded parts belong on paper too.
let folded: HTMLDetailsElement[] = []
addEventListener('beforeprint', () => {
  folded = Array.from(document.querySelectorAll<HTMLDetailsElement>('details:not([open])'))
  for (const details of folded) if (!details.matches('.source')) details.open = true
})
addEventListener('afterprint', () => {
  for (const details of folded) details.open = false
})

const entries = new Map(
  Array.from(document.querySelectorAll<HTMLAnchorElement>('.toc a')).map(
    link => [link.hash.slice(1), link] as const
  )
)
if (entries.size && 'IntersectionObserver' in window) {
  const mark = () => {
    let current: HTMLAnchorElement | undefined
    for (const [id, link] of entries) {
      const top = document.getElementById(id)?.getBoundingClientRect().top ?? Infinity
      if (top < innerHeight * 0.4) current = link
      link.removeAttribute('aria-current')
    }
    current?.setAttribute('aria-current', 'true')
    current?.scrollIntoView({ block: 'nearest' })
  }
  let queued = 0
  addEventListener(
    'scroll',
    () => {
      queued ||= requestAnimationFrame(() => {
        queued = 0
        mark()
      })
    },
    { passive: true }
  )
  mark()
}
export {}
