#!/usr/bin/env node
/** Native Chrome names/conflictAction; no provider requests or personal files. */
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const ext = path.join(root, 'ai-chat-exporter')
const profile = mkdtempSync(path.join(os.tmpdir(), 'aice-native-download-'))
const destination = path.join(profile, 'downloads')
mkdirSync(path.join(profile, 'Default'), { recursive: true })
mkdirSync(destination)
writeFileSync(
  path.join(profile, 'Default', 'Preferences'),
  JSON.stringify({
    download: {
      default_directory: destination,
      prompt_for_download: false,
      directory_upgrade: true
    }
  })
)
// Guard the recursive cleanup below before doing any work; throwing from `finally` would mask the real failure.
if (!path.resolve(profile).startsWith(path.join(os.tmpdir(), 'aice-native-download-')))
  throw new Error('Unexpected cleanup path')
// Use synthetic HTTP responses with the real parser, scheduled job, alarms and downloads API.
async function checkRecentChatGpt(context, options, worker, destination) {
  const id = '11111111-1111-4111-8111-111111111111'
  let version = Math.floor(Date.now() / 1000) - 10
  let pages = 0
  let details = 0
  await context.route(/^https?:\/\//, async route => {
    const url = new URL(route.request().url())
    if (url.origin !== 'https://chatgpt.com') return route.abort()
    if (url.pathname === '/')
      return route.fulfill({ contentType: 'text/html', body: '<title>Fixture</title>' })
    if (url.pathname === '/api/auth/session')
      return route.fulfill({ json: { accessToken: 'synthetic' } })
    if (
      url.pathname === '/backend-api/conversations' &&
      url.searchParams.get('offset') === '0' &&
      url.searchParams.get('order') === 'updated'
    ) {
      pages++
      return route.fulfill({ json: { items: [{ id, update_time: version }], total: 1 } })
    }
    if (url.pathname === `/backend-api/conversation/${id}`) {
      details++
      return route.fulfill({
        json: {
          id,
          title: 'Recent fixture',
          update_time: version,
          current_node: 'answer',
          mapping: {
            root: { parent: null, children: ['answer'] },
            answer: {
              parent: 'root',
              children: [],
              message: {
                id: 'answer',
                author: { role: 'assistant' },
                create_time: version,
                content: {
                  content_type: 'text',
                  parts: [`Answer from fixture version ${version}`]
                }
              }
            }
          }
        }
      })
    }
    return route.abort()
  })
  // Extension-created tabs can start navigation before Playwright attaches its
  // route on Linux. Navigate an attached tab first, then lend it to the worker.
  const fixturePage = await context.newPage()
  await fixturePage.goto('https://chatgpt.com/')
  await worker.evaluate(async () => {
    const [fixture] = await chrome.tabs.query({ url: 'https://chatgpt.com/' })
    if (!fixture?.id) throw new Error('Synthetic ChatGPT tab not found')
    chrome.tabs.create = async () => fixture
    chrome.tabs.remove = async () => {}
  })
  await options.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings')
    const scheduledExport = {
      enabled: true,
      platforms: Object.fromEntries(
        ['chatgpt', 'claude', 'gemini', 'deepseek', 'grok'].map(platform => [
          platform,
          {
            enabled: platform === 'chatgpt',
            frequency: 'daily',
            recentChangedOnly: platform === 'chatgpt'
          }
        ])
      )
    }
    await chrome.storage.local.set({ settings: { ...settings, locale: 'en', scheduledExport } })
  })
  const waitForRun = previousRun =>
    options.evaluate(async previous => {
      const deadline = Date.now() + 30_000
      while (Date.now() < deadline) {
        const state = await chrome.storage.local.get([
          'scheduledExportStatus',
          'scheduledExport-activeRun'
        ])
        const status = state.scheduledExportStatus
        if (
          status?.runId &&
          status.runId !== previous &&
          !status.isRunning &&
          !state['scheduledExport-activeRun']
        )
          return
        await new Promise(resolve => setTimeout(resolve, 50))
      }
      throw new Error('ChatGPT check did not complete')
    }, previousRun)
  // Move only the schedule clock forward; leave the saved conversation version intact.
  for (let run = 1; run <= 3; run++) {
    if (run === 3) version += 1
    // Reload through the attached route so every due check starts a fresh parser.
    if (run > 1) await fixturePage.reload()
    const previousRun = await options.evaluate(async () => {
      const previous = (await chrome.storage.local.get('scheduledExportStatus'))
        .scheduledExportStatus
      await chrome.storage.local.remove('scheduledExport-chatgptRecentSchedule')
      await chrome.alarms.create('scheduled-export-check', { when: Date.now() + 250 })
      return previous?.runId || ''
    })
    await waitForRun(previousRun)
    const { status, rows } = await options.evaluate(async () => ({
      status: (await chrome.storage.local.get('scheduledExportStatus')).scheduledExportStatus,
      rows: (await chrome.downloads.search({ orderBy: ['-startTime'] })).map(
        ({ state, filename }) => ({
          state,
          filename
        })
      )
    }))
    if (
      pages !== run ||
      details !== (run === 3 ? 2 : 1) ||
      rows.length !== details ||
      rows.some(row => row.state !== 'complete') ||
      status.lastRunFailed ||
      status.lastRunExported !== (run === 2 ? 0 : 1) ||
      status.recentChatGpt?.upToDate !== (run === 2 ? 1 : 0)
    )
      throw new Error(
        `Recent run ${run}: pages=${pages}, details=${details}, files=${rows.length}, exported=${status.lastRunExported}, failures=${JSON.stringify(status.lastRunFailureBreakdown)}`
      )
    const filename = path.resolve(rows[0].filename)
    if (
      !filename.startsWith(destination + path.sep) ||
      !filename.endsWith('.md') ||
      !readFileSync(filename, 'utf8').includes(`Answer from fixture version ${version}`)
    )
      throw new Error('Missing recent Markdown output in isolated downloads')
  }
  console.log(
    'Recent ChatGPT: three alarm checks, two changed versions saved, no detail read on the unchanged run.'
  )
  version++
  await options.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings')
    settings.scheduledExport.enabled = false
    settings.includeMetadata = true
    await chrome.storage.local.set({ settings })
  })
  await options.reload()
  const expander = options.locator('.schedule-collapse-button')
  if ((await expander.getAttribute('aria-expanded')) === 'false') await expander.click()
  for (const action of ['preview', 'apply']) {
    await fixturePage.reload()
    const previous = await options.evaluate(
      async () =>
        (await chrome.storage.local.get('scheduledExportStatus')).scheduledExportStatus.runId
    )
    await options
      .getByRole('button', {
        name: action === 'preview' ? 'Preview history page' : 'Download previewed batch'
      })
      .click()
    await waitForRun(previous)
    const { page, enabled, rows } = await options.evaluate(async () => {
      const { settings, scheduledExportStatus } = await chrome.storage.local.get([
        'settings',
        'scheduledExportStatus'
      ])
      return {
        page: scheduledExportStatus.recentChatGpt,
        enabled: settings.scheduledExport.enabled,
        rows: await chrome.downloads.search({ orderBy: ['-startTime'] })
      }
    })
    if (
      enabled ||
      page.mode !== action ||
      pages !== 4 ||
      rows.length !== details ||
      (action === 'preview'
        ? details !== 2 || page.pending !== 1 || !page.previewId
        : details !== 3 || page.downloaded !== 1 || !page.endOfList)
    )
      throw new Error('Unexpected history coverage or schedule change')
    if (action === 'apply') {
      const filename = path.resolve(rows[0].filename)
      if (!filename.startsWith(destination + path.sep)) throw new Error('Unexpected download path')
      if (!readFileSync(filename, 'utf8').includes(`Answer from fixture version ${version}`))
        throw new Error('History downloaded a stale version')
    }
  }
  console.log(
    'ChatGPT history: preview read only metadata, manual download saved the current version.'
  )
}

let context
try {
  // acceptDownloads:false avoids Playwright's allowAndName UUID renaming. The
  // browser CDP policy below explicitly allows native downloads to our temp dir.
  context = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: true,
    acceptDownloads: false,
    args: [
      `--disable-extensions-except=${ext}`,
      `--load-extension=${ext}`,
      '--headless=new',
      '--no-proxy-server',
      '--host-resolver-rules=MAP * ~NOTFOUND'
    ],
    ignoreDefaultArgs: ['--disable-extensions']
  })
  const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'))
  const extensionId = new URL(worker.url()).hostname
  const page = await context.newPage()
  await page.goto(`chrome-extension://${extensionId}/options.html`)
  const session = await context.newCDPSession(page)
  await session.send('Browser.setDownloadBehavior', { behavior: 'default', eventsEnabled: true })
  await checkRecentChatGpt(context, page, worker, destination)
  await worker.evaluate(async () => {
    globalThis.__revision = 'Revision one'
    chrome.tabs.create = async () => ({ id: 876543, status: 'complete' })
    chrome.tabs.get = async () => ({ id: 876543, status: 'complete', url: 'https://chatgpt.com/' })
    chrome.tabs.remove = async () => {}
    chrome.tabs.sendMessage = async (_id, message) => {
      if (message.type === 'DETECT_PLATFORM') return { data: { platform: 'chatgpt' } }
      if (message.type === 'FETCH_ALL_CONVERSATIONS')
        return {
          data: [
            // A repeat run capped at one must pick the newer activity, not the first row.
            { id: 'older-listed-first', platform: 'chatgpt', title: 'Older chat', updatedAt: 1000 },
            {
              id: 'repeat-synthetic-full-id',
              updatedAt: 2000,
              title: 'Synthetic scheduled chat',
              platform: 'chatgpt',
              url: 'https://chatgpt.com/c/repeat-synthetic-full-id'
            }
          ],
          meta: { source: 'api', complete: true }
        }
      return {
        data: {
          id: 'repeat-synthetic-full-id',
          title: 'Synthetic scheduled chat',
          platform: 'chatgpt',
          url: 'https://chatgpt.com/c/repeat-synthetic-full-id',
          source: 'api',
          sourceCompleteness: 'verified',
          messages: [
            {
              id: 'a',
              role: 'assistant',
              content: globalThis.__revision,
              timestamp: Date.parse('2026-10-22T00:30:00Z')
            }
          ]
        }
      }
    }
    const { settings } = await chrome.storage.local.get('settings')
    const platforms = Object.fromEntries(
      ['chatgpt', 'claude', 'gemini', 'deepseek', 'grok'].map(platform => [
        platform,
        {
          enabled: platform === 'chatgpt',
          frequency: 'daily',
          skipAlreadyExported: false,
          overwriteExistingFiles: true,
          maxPerRun: 1,
          maxConcurrentConversations: 1
        }
      ])
    )
    await chrome.storage.local.set({
      settings: {
        ...settings,
        locale: 'en',
        includeMetadata: true,
        filenamePattern: '{platform}-{full_id}-{last_message_datetime}',
        downloadFolder: 'custom',
        customFolderName: 'scheduled-review',
        scheduledExport: {
          enabled: false,
          checkIntervalMinutes: 15,
          platforms,
          defaultFormat: 'markdown',
          closeTabAfterExport: true,
          requestDelayMs: 1000,
          maxTotalPerRun: 1,
          maxConcurrentPlatforms: 1
        }
      }
    })
  })
  async function run(revision, overwrite) {
    const marker = await worker.evaluate(
      async ({ revision, overwrite }) => {
        globalThis.__revision = revision
        const { settings } = await chrome.storage.local.get('settings')
        settings.scheduledExport.platforms.chatgpt.overwriteExistingFiles = overwrite
        await chrome.storage.local.set({ settings })
        return (await chrome.downloads.search({})).reduce((max, row) => Math.max(max, row.id), 0)
      },
      { revision, overwrite }
    )
    const start = await page.evaluate(() =>
      chrome.runtime.sendMessage({ type: 'SCHEDULED_EXPORT_RUN' })
    )
    if (start?.data !== true) throw new Error('Run did not start')
    await page.evaluate(async marker => {
      const deadline = Date.now() + 30000
      while (Date.now() < deadline) {
        const rows = await chrome.downloads.search({})
        const status = (await chrome.storage.local.get('scheduledExportStatus'))
          .scheduledExportStatus
        if (
          rows.some(row => row.id > marker && row.state === 'complete') &&
          status?.isRunning === false
        )
          return
        await new Promise(resolve => setTimeout(resolve, 50))
      }
      throw new Error('Native scheduled download timed out')
    }, marker)
    const rows = await worker.evaluate(
      async marker => (await chrome.downloads.search({})).filter(row => row.id > marker),
      marker
    )
    if (rows.length !== 1 || rows[0].state !== 'complete')
      throw new Error(
        'Expected exactly one completed download: ' +
          JSON.stringify(
            rows.map(row => ({ id: row.id, filename: row.filename, state: row.state }))
          )
      )
    const filename = path.resolve(rows[0].filename)
    if (!filename.startsWith(path.resolve(profile) + path.sep))
      throw new Error('Download escaped isolated profile')
    const text = readFileSync(filename, 'utf8')
    if (!text.includes(revision)) throw new Error('Downloaded stale content')
    console.log(`Completed ${revision}: ${path.basename(filename)}`)
    return filename
  }
  const first = await run('Revision one', true)
  const second = await run('Revision two', true)
  if (first !== second || readFileSync(first, 'utf8').includes('Revision one'))
    throw new Error('Native overwrite failed')
  const third = await run('Revision three', false)
  if (third === second || !readFileSync(second, 'utf8').includes('Revision two'))
    throw new Error('Opt-out did not preserve previous file')
  // The filename uses the worker's local day, which can precede the UTC date.
  const localDay = await worker.evaluate(() =>
    new Date('2026-10-22T00:30:00Z').toLocaleDateString('sv-SE')
  )
  const files = readdirSync(path.dirname(second)).filter(name => name.endsWith('.md'))
  if (
    files.length !== 2 ||
    !path.basename(second).includes('repeat-synthetic-full-id') ||
    !path.basename(second).includes(`-${localDay}T`) ||
    !/T\d{6}[+-]\d{4}\.md$/.test(second)
  )
    throw new Error('Filename tokens or file count wrong')
  // The worker ships English only; a configured non-English locale must be
  // fetched from the extension's own files before the document is rendered.
  if (/[\u3400-\u9fff]/.test(readFileSync(first, 'utf8')))
    throw new Error('English scheduled export unexpectedly contains CJK text')
  await worker.evaluate(async () => {
    const { settings } = await chrome.storage.local.get('settings')
    await chrome.storage.local.set({ settings: { ...settings, locale: 'zh-CN' } })
  })
  const localized = await run('Revision four', true)
  if (!/[\u3400-\u9fff]/.test(readFileSync(localized, 'utf8')))
    throw new Error('Scheduled export did not use the zh-CN catalogue loaded in the worker')
  console.log(
    'Native scheduled download smoke passed: same-path overwrite, fresh bytes, opt-out uniquify, full ID, local last-message timestamp and worker-loaded zh-CN copy.'
  )
} finally {
  if (context) await context.close()
  rmSync(profile, { recursive: true, force: true })
}
