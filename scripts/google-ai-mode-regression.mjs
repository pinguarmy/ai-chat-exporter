#!/usr/bin/env node
/**
 * Chromium check for reading Google AI Mode chats inside the user's tab.
 *
 * Runs the built parser in a real isolated world against a simulated AI Mode:
 * every request to google.com is answered here with synthetic pages that carry
 * Google's framing and script policies. It never reaches Google.
 *
 * Requires `npm run build`. Set CHROMIUM_PATH to use another Chromium.
 */
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const built = path.join(repoRoot, 'build', 'chrome-mv3')
if (!existsSync(path.join(built, 'google-ai-mode.js'))) {
  console.error('Missing build/chrome-mv3. Run `npm run build` first.')
  process.exit(1)
}

const OPEN = 'thread-synthetic-open'
const LONG = 'thread-synthetic-long'
const REFUSED = 'thread-synthetic-refused'
const WRONG = 'thread-synthetic-wrong'
const CHALLENGED = 'thread-synthetic-challenged'
const threads = [OPEN, LONG, REFUSED, WRONG, CHALLENGED]
const token = id => `state-token-of-${id}`

const history = `)]}'\n${JSON.stringify([
  threads.map(id => {
    const row = Array(25).fill(null)
    row[0] = [token(id), id]
    row[1] = `Title ${id}`
    row[5] = [1760000000, 0]
    row[20] = `${id} question 1`
    return row
  }),
  null,
  1
])}`

/** A page that renders `shown` late; the long chat adds its oldest turns on scrolling up. */
const aiModePage = shown => `<!DOCTYPE html><title>Synthetic AI Mode</title>
<style>[data-scope-id]{min-height:90vh}</style>
<div data-xid="threads-list-root">${threads
  .map(id => `<button data-thread-id="${id}">Title ${id}</button>`)
  .join('')}</div><main></main>
<script nonce="synthetic">
const main = document.querySelector('main')
const turn = (id, n, last) => {
  const element = document.createElement('div')
  element.dataset.scopeId = 'turn'
  if (last) element.dataset.lastTurn = 'true'
  const question = document.createElement('div')
  question.setAttribute('jsname', 'y5v2y')
  question.textContent = id + ' question ' + n
  const reply = document.createElement('div')
  reply.dataset.containerId = 'main-col'
  const text = document.createElement('p')
  text.textContent = id + ' reply ' + n
  reply.append(text)
  element.append(question, reply)
  return element
}
function show(id) {
  const session = document.createElement('div')
  session.dataset.sessionThreadId = id
  const newest = id === '${LONG}' ? 4 : 1
  main.replaceChildren(session, turn(id, newest, true))
  if (newest === 1) return
  scrollTo(0, document.body.scrollHeight)
  let next = newest - 1
  const observer = new IntersectionObserver(entries => {
    if (!next || !entries.some(entry => entry.isIntersecting)) return
    observer.disconnect()
    setTimeout(() => {
      session.after(turn(id, next--, false))
      if (next) observer.observe(session.nextSibling)
    }, 700)
  })
  observer.observe(session.nextSibling)
}
document.addEventListener('click', event => {
  const id = event.target.closest('[data-thread-id]')?.dataset.threadId
  if (id) setTimeout(show, 300, id)
})
setTimeout(show, 500, ${JSON.stringify(shown)})
if (top !== self) try { top.location.href = '/search?udm=50&framebusted=1' } catch {}
</script>`

const requests = []
async function answer(route) {
  const url = new URL(route.request().url())
  const headers = {
    'x-frame-options': 'SAMEORIGIN',
    'content-security-policy':
      "object-src 'none'; base-uri 'self'; script-src 'nonce-synthetic' 'strict-dynamic'; require-trusted-types-for 'script'"
  }
  const respond = (body, contentType = 'text/html; charset=utf-8') =>
    route.fulfill({ body, contentType, headers })
  if (url.origin !== 'https://www.google.com') return route.abort()
  requests.push(url)
  if (url.pathname === '/httpservice/web/AimThreadsService/ListThreads')
    return respond(history, 'application/json; charset=utf-8')
  if (url.pathname.startsWith('/sorry/')) return respond('<p>Synthetic human check')
  if (url.pathname !== '/search') return route.abort()
  // Like Google, the state token decides which chat opens; the id alone does not.
  const id = threads.find(thread => token(thread) === url.searchParams.get('mstk')) ?? OPEN
  if (id === REFUSED) headers['x-frame-options'] = 'DENY'
  // A real redirect would leave Playwright's interception.
  if (id === CHALLENGED)
    return respond('<script nonce="synthetic">location.replace("/sorry/index")</script>')
  return respond(aiModePage(id === WRONG ? OPEN : id))
}

const workDir = mkdtempSync(path.join(os.tmpdir(), 'ace-ai-mode-'))
const extension = path.join(workDir, 'extension')
cpSync(built, extension, { recursive: true })
// Stands in for activeTab, which only a real toolbar click grants.
const manifestPath = path.join(extension, 'manifest.json')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
manifest.host_permissions = [...(manifest.host_permissions ?? []), 'https://www.google.com/*']
writeFileSync(manifestPath, JSON.stringify(manifest))

const failures = []
function check(name, passed) {
  console.log(`${passed ? 'PASS' : 'FAIL'} ${name}`)
  if (!passed) failures.push(name)
}

const context = await chromium.launchPersistentContext(path.join(workDir, 'profile'), {
  headless: true,
  channel: process.env.CHROMIUM_PATH ? undefined : 'chromium',
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
  args: [
    // Whatever is not answered here must not reach the network.
    '--proxy-server=127.0.0.1:9',
    `--disable-extensions-except=${extension}`,
    `--load-extension=${extension}`
  ]
})
try {
  await context.route('**/*', route =>
    route.request().url().startsWith('chrome-extension:') ? route.continue() : answer(route)
  )
  const openPage = async () => {
    const page = await context.newPage()
    await page.goto('https://www.google.com/search?udm=50')
    await page.waitForSelector('[data-last-turn]')
    return page
  }
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'))
  const newestTab = () =>
    worker.evaluate(async () => {
      const tabs = await chrome.tabs.query({ url: 'https://www.google.com/*' })
      return Math.max(...tabs.map(tab => tab.id))
    })
  const send = (tabId, message) =>
    worker.evaluate(
      async ({ tabId, message }) => {
        await chrome.scripting.executeScript({ target: { tabId }, files: ['google-ai-mode.js'] })
        return chrome.tabs.sendMessage(tabId, message)
      },
      { tabId, message }
    )
  const detail = id => ({ type: 'FETCH_CONVERSATION_DETAIL', data: { id } })

  // Runs into the read timeout, so it waits in a tab of its own meanwhile.
  const other = await openPage()
  await other.evaluate(id => document.querySelector(`[data-thread-id="${id}"]`).remove(), WRONG)
  const wrongRead = send(await newestTab(), detail(WRONG))

  const page = await openPage()
  const tabId = await newestTab()
  const read = id => send(tabId, detail(id))
  const shownInTab = () =>
    page.evaluate(() => document.querySelector('[data-session-thread-id]').dataset.sessionThreadId)
  const texts = reply => reply.data?.messages.map(message => message.content)

  const list = await send(tabId, { type: 'FETCH_ALL_CONVERSATIONS' })
  check(
    'lists the history without tokens or a completeness claim',
    list.data?.length === threads.length &&
      list.meta?.source === 'api' &&
      list.meta.complete === false &&
      !JSON.stringify(list).includes('state-token')
  )

  const long = await read(LONG)
  check(
    'reads every turn of a long chat in order',
    JSON.stringify(texts(long)) ===
      JSON.stringify([1, 2, 3, 4].flatMap(n => [`${LONG} question ${n}`, `${LONG} reply ${n}`]))
  )
  check('keeps it labelled unverified', long.data?.sourceCompleteness === 'unverified')
  check('keeps the state token out of it', !JSON.stringify(long).includes('state-token'))

  const challenged = await read(CHALLENGED)
  check('stops at a human check', challenged.meta?.rateLimited === true && !challenged.data)

  check(
    'leaves the tab, its address and its document alone',
    (await shownInTab()) === OPEN &&
      page.url() === 'https://www.google.com/search?udm=50' &&
      (await page.locator('iframe').count()) === 0
  )

  const refused = await read(REFUSED)
  check(
    'opens the chat in the tab when the browser refuses the frame',
    refused.data?.id === REFUSED && (await shownInTab()) === REFUSED
  )

  const wrong = await wrongRead
  check('never answers with another chat', !wrong.data && !!wrong.error)
  check('frames never moved the tab', !requests.some(url => url.searchParams.has('framebusted')))
} finally {
  await context.close()
  rmSync(workDir, { recursive: true, force: true })
}
if (failures.length) {
  console.error(`${failures.length} AI Mode check(s) failed`)
  process.exit(1)
}
console.log('Google AI Mode regression passed')
