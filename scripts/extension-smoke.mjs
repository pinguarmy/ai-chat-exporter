#!/usr/bin/env node
/**
 * Chromium smoke for the built MV3 extension (build/chrome-mv3).
 *
 * Starts the service worker, renders the popup, options and preview pages, and
 * downloads real Markdown, HTML, ZIP and PDF files from the preview page using a
 * synthetic conversation. It never visits a provider site and never logs in.
 *
 * Requires `npm run build`. Set EXTENSION_SMOKE_HEADED=1 to watch it, and
 * CHROMIUM_PATH to use a Chromium other than Playwright's own.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { unzipSync, strFromU8 } from 'fflate'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const extDir = path.join(repoRoot, 'build', 'chrome-mv3')
const PROVIDER_HOST_RE =
  /chatgpt\.com|chat\.openai\.com|claude\.ai|gemini\.google\.com|deepseek\.com|grok\.com/i

// A bare SVG diagram, as ChatGPT emits it, must render as a picture.
const DIAGRAM = '<svg viewBox="0 0 160 80">\n  <rect width="160" height="80" fill="#f00"/>\n</svg>'

// A Mermaid fence renders with the bundled, lazily loaded library under the
// extension's CSP; Markdown keeps the fence as it is.
const MERMAID = 'flowchart LR\n  A[Smoke start] --> B[Smoke end]'

const conversation = {
  id: 'smoke',
  title: 'Synthetic smoke chat',
  platform: 'claude',
  url: 'https://example.invalid/smoke',
  source: 'api',
  sourceCompleteness: 'verified',
  messages: [
    { id: 'u', role: 'user', content: 'Synthetic question with 中文 and émoji 🙂' },
    {
      id: 'a',
      role: 'assistant',
      content: `Synthetic answer\n\n\`\`\`js\nconst smoke = 1\n\`\`\`\n\n${DIAGRAM}\n\n\`\`\`mermaid\n${MERMAID}\n\`\`\``
    }
  ]
}

// An Intelligent UI reply and a web page artifact must keep working in the HTML file.
const interactiveConversation = {
  ...conversation,
  id: 'smoke-html',
  platform: 'chatgpt',
  messages: [
    { id: 'u', role: 'user', content: 'Synthetic question' },
    {
      id: 'a',
      role: 'assistant',
      content: 'Static answer',
      interactive: {
        kind: 'chatgpt-dil',
        source:
          '{@body const [n,setN]=DIL.useState(2)}\n<card><title>Total {n*3}</title>\n' +
          '<slider value={n} min={0} max={9} onChange={setN}/>\n' +
          '<button onClick={()=>{setN(1)}}>Reset</button>\n' +
          '<button onClick={()=>GenUI.sendMessage("x")}>Ask more</button></card>',
        images: { byQuery: {}, ordered: [] }
      }
    }
  ],
  artifacts: [
    {
      type: 'html',
      language: 'html',
      title: 'Synthetic counter',
      messageId: 'a',
      content: `<!DOCTYPE html><button onclick="this.textContent='Count '+ ++n">Count 0</button><p id="leak"></p><script>let n=0,r='blocked';try{parent.document.title;r='open'}catch{}leak.textContent=r</script>`
    }
  ]
}

function fail(message) {
  throw new Error(message)
}

async function main() {
  if (!existsSync(path.join(extDir, 'manifest.json'))) fail('Run `npm run build` first.')
  const userDataDir = mkdtempSync(path.join(os.tmpdir(), 'ai-chat-exporter-smoke-'))
  const headed = process.env.EXTENSION_SMOKE_HEADED === '1'
  const errors = []
  let context
  try {
    context = await chromium.launchPersistentContext(userDataDir, {
      channel: 'chromium',
      // Use a preinstalled Chromium when Playwright's own download is unavailable.
      ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
      headless: !headed,
      acceptDownloads: true,
      args: [
        `--disable-extensions-except=${extDir}`,
        `--load-extension=${extDir}`,
        ...(headed ? [] : ['--headless=new'])
      ],
      ignoreDefaultArgs: ['--disable-extensions']
    })
    context.on('weberror', error => errors.push(`weberror: ${error.error()}`))

    const worker =
      context.serviceWorkers()[0] ??
      (await context.waitForEvent('serviceworker', { timeout: 20_000 }))
    const extensionId = new URL(worker.url()).host

    const open = async relativePath => {
      const page = await context.newPage()
      page.on('pageerror', error => errors.push(`${relativePath}: ${error.message}`))
      page.on('console', msg => {
        if (msg.type() === 'error' && !/favicon|DevTools/i.test(msg.text()))
          errors.push(`${relativePath} console: ${msg.text()}`)
      })
      page.on('framenavigated', frame => {
        if (PROVIDER_HOST_RE.test(frame.url()))
          errors.push(`${relativePath} navigated to a provider: ${frame.url()}`)
      })
      await page.goto(`chrome-extension://${extensionId}/${relativePath}`)
      return page
    }

    const popup = await open('popup.html')
    await popup.getByText('No Chat Detected').waitFor({ timeout: 15_000 })
    console.log('popup.html rendered')

    const options = await open('options.html')
    await options.getByRole('heading', { name: 'General & Appearance' }).waitFor()
    await options.getByRole('heading', { name: 'Scheduled Auto-Export' }).waitFor()
    console.log('options.html rendered')

    const setSettings = patch =>
      options.evaluate(async patch => {
        const { settings } = await chrome.storage.local.get('settings')
        await chrome.storage.local.set({ settings: { ...settings, ...patch } })
      }, patch)
    await options.evaluate(
      async value => chrome.storage.session.set({ 'preview:smoke': value }),
      conversation
    )
    await options.evaluate(
      async value => chrome.storage.session.set({ 'preview:smoke-html': value }),
      interactiveConversation
    )

    const download = async (page, name) => {
      const event = page.waitForEvent('download', { timeout: 30_000 })
      await page.getByRole('button', { name, exact: true }).click()
      const file = await event
      const filePath = await file.path()
      if (!filePath || (await file.failure())) fail(`${name} did not complete`)
      return { name: file.suggestedFilename(), bytes: readFileSync(filePath) }
    }

    await setSettings({ archiveBundle: false })
    const preview = await open('tabs/preview.html?id=smoke')
    await preview.getByText('Synthetic answer').first().waitFor({ timeout: 15_000 })
    const diagram = preview.locator('figure.image.diagram img').first()
    await diagram.waitFor({ timeout: 15_000 })
    const diagramSize = await diagram.evaluate(async image => {
      await image.decode().catch(() => undefined)
      return { src: image.src.slice(0, 26), width: image.naturalWidth, height: image.naturalHeight }
    })
    if (diagramSize.src !== 'data:image/svg+xml;base64,' || diagramSize.width !== 160)
      fail(`Preview diagram did not render: ${JSON.stringify(diagramSize)}`)
    if (await preview.getByText('<svg viewBox', { exact: false }).count())
      fail('Preview shows raw SVG markup')
    console.log('Preview diagram rendered')
    await preview.locator('figure.image.diagram img').nth(1).waitFor({ timeout: 20_000 })
    const mermaidLabels = await preview
      .locator('figure.image.diagram img')
      .nth(1)
      .evaluate(image => {
        const bytes = Uint8Array.from(atob(image.src.split(',')[1]), c => c.charCodeAt(0))
        const svg = new DOMParser().parseFromString(
          new TextDecoder().decode(bytes),
          'image/svg+xml'
        )
        return Array.from(svg.querySelectorAll('text'), text => text.textContent.trim())
      })
    if (!mermaidLabels.includes('Smoke start') || !mermaidLabels.includes('Smoke end'))
      fail(`Preview Mermaid diagram lost its labels: ${JSON.stringify(mermaidLabels)}`)
    if (await preview.locator('pre[data-language="mermaid"]').count())
      fail('Preview still shows the Mermaid source after rendering')
    console.log('Preview Mermaid diagram rendered')
    const markdown = await download(preview, 'Download Markdown')
    const text = markdown.bytes.toString('utf8')
    if (
      !markdown.name.endsWith('.md') ||
      !text.includes('Synthetic question with 中文 and émoji 🙂')
    )
      fail(`Markdown download is wrong: ${markdown.name}`)
    if (!text.includes('```js\nconst smoke = 1\n```')) fail('Markdown lost the code block')
    if (!text.includes(`\`\`\`svg\n${DIAGRAM}\n\`\`\``)) fail('Markdown did not fence the bare SVG')
    if (!text.includes(`\`\`\`mermaid\n${MERMAID}\n\`\`\``))
      fail('Markdown changed the Mermaid fence')
    console.log('Markdown download ok')

    const pdf = await download(preview, 'Download PDF')
    if (!pdf.name.endsWith('.pdf') || pdf.bytes.subarray(0, 5).toString() !== '%PDF-')
      fail(`PDF download is wrong: ${pdf.name}`)
    console.log('PDF download ok')

    const htmlPreview = await open('tabs/preview.html?id=smoke-html')
    await htmlPreview.getByText('Static answer').first().waitFor({ timeout: 15_000 })
    const html = await download(htmlPreview, 'Download HTML')
    if (!html.name.endsWith('.html')) fail(`HTML download is wrong: ${html.name}`)
    const htmlPath = path.join(userDataDir, 'smoke.html')
    writeFileSync(htmlPath, html.bytes)
    const saved = await context.newPage()
    const savedErrors = []
    saved.on('pageerror', error => savedErrors.push(error.message))
    await saved.goto(pathToFileURL(htmlPath).href)
    await saved.getByText('Total 6', { exact: true }).waitFor()
    await saved.getByRole('slider').fill('7')
    await saved.getByText('Total 21', { exact: true }).waitFor()
    await saved.getByRole('button', { name: 'Reset' }).click()
    await saved.getByText('Total 3', { exact: true }).waitFor()
    await saved.getByRole('button', { name: 'Ask more' }).click()
    await saved.getByText('Saved offline copy.', { exact: false }).waitFor()
    const embedded = saved.frameLocator('.artifact iframe')
    await embedded.getByRole('button', { name: 'Count 0' }).click()
    await embedded.getByRole('button', { name: 'Count 1' }).waitFor()
    if ((await embedded.locator('#leak').innerText()) !== 'blocked')
      fail('An embedded page can reach the exported page')
    if (savedErrors.length) fail(`Errors in the HTML file: ${savedErrors.join('; ')}`)
    await saved.close()
    console.log('HTML download ok, controls and embedded page work')

    await setSettings({ archiveBundle: true })
    const zipPreview = await open('tabs/preview.html?id=smoke')
    await zipPreview.getByText('Synthetic answer').first().waitFor({ timeout: 15_000 })
    const zip = await download(zipPreview, 'Download ZIP')
    const entries = unzipSync(new Uint8Array(zip.bytes))
    const manifest = JSON.parse(strFromU8(entries['manifest.json'] ?? fail('ZIP has no manifest')))
    if (!entries['conversation.md'] || !manifest) fail('ZIP is missing conversation.md')
    // The preview page has a DOM, so the sanitized diagram is bundled and hashed.
    if (!entries['assets/diagram-1.svg']) fail('ZIP is missing assets/diagram-1.svg')
    if (!manifest.files.some(file => file.path === 'assets/diagram-1.svg'))
      fail('ZIP manifest does not hash assets/diagram-1.svg')
    if (!strFromU8(entries['conversation.md']).includes('![Diagram](assets/diagram-1.svg)'))
      fail('conversation.md does not link the diagram file')
    console.log('ZIP download ok')

    if (errors.length) fail(`Errors during smoke:\n  ${errors.join('\n  ')}`)
    console.log('Extension browser smoke passed (no provider login).')
  } finally {
    if (context) await context.close().catch(() => undefined)
    rmSync(userDataDir, { recursive: true, force: true })
  }
}

main().catch(error => {
  console.error(error instanceof Error ? error.stack || error.message : error)
  process.exit(1)
})
