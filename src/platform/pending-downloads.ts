import { RECENT_CHATGPT_STAGING_FOLDER, recentChatGptVersionKey } from '../core/recent-chatgpt'
import { markAsExported } from './export-history'
import type { ExportedConversationRecord } from '../core/types'

export const PENDING_DOWNLOADS_KEY = 'scheduledExport-pendingDownloads'
interface RecentChatGptPendingDownload {
  kind: 'recent-chatgpt'
  id: string
  providerUpdatedAt: number
  expectedFilename: string
}

export class RecentChatGptStagingPathError extends Error {
  constructor() {
    super('Recent ChatGPT download completed outside its staging folder or format')
  }
}

type PendingDownload = ExportedConversationRecord | RecentChatGptPendingDownload
type PendingDownloads = Record<string, PendingDownload>
let writes: Promise<unknown> = Promise.resolve()

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = writes.catch(() => undefined).then(operation)
  writes = result
  return result
}

async function read(): Promise<PendingDownloads> {
  const stored =
    await chrome.storage.local.get<Record<string, PendingDownloads | undefined>>(
      PENDING_DOWNLOADS_KEY
    )
  return stored[PENDING_DOWNLOADS_KEY] || {}
}

export function retainPendingDownload(id: number, record: PendingDownload): Promise<void> {
  return serialize(async () => {
    const pending = await read()
    pending[id] = record
    await chrome.storage.local.set({ [PENDING_DOWNLOADS_KEY]: pending })
  })
}

function isRecentStagingPath(filename: string | undefined, expectedFilename?: string): boolean {
  const path = filename?.replace(/\\/g, '/')
  const parent = path?.slice(0, path.lastIndexOf('/'))
  if (!path || !expectedFilename || !parent?.endsWith(`/${RECENT_CHATGPT_STAGING_FOLDER}`))
    return false
  const leaf = path.slice(path.lastIndexOf('/') + 1)
  const expectedLeaf = expectedFilename.slice(expectedFilename.lastIndexOf('/') + 1)
  if (leaf === expectedLeaf) return true
  // Browser uniquification can append " (1)" or "-1" before the extension.
  const stem = expectedLeaf.slice(0, -3)
  return leaf.startsWith(stem) && /^(?: \(\d+\)|-\d+)\.md$/.test(leaf.slice(stem.length))
}

async function recordCompletion(
  record: PendingDownload,
  download?: chrome.downloads.DownloadItem
): Promise<boolean> {
  if (!('kind' in record)) {
    await markAsExported(record)
    return true
  }

  if (
    download?.state !== 'complete' ||
    download.exists === false ||
    !isRecentStagingPath(download.filename, record.expectedFilename)
  ) {
    return false
  }

  const key = recentChatGptVersionKey(record.id)
  const previous = (await chrome.storage.local.get(key))[key]
  if (
    typeof previous !== 'number' ||
    !Number.isFinite(previous) ||
    previous < record.providerUpdatedAt
  ) {
    await chrome.storage.local.set({ [key]: record.providerUpdatedAt })
  }
  return true
}

export function completePendingDownload(id: number): Promise<void> {
  return serialize(async () => {
    const pending = await read()
    const record = pending[id]
    if (!record) throw new Error('Download history registration is missing')
    const download = 'kind' in record ? (await chrome.downloads.search({ id }))[0] : undefined
    if (!(await recordCompletion(record, download))) {
      if (
        'kind' in record &&
        download?.state === 'complete' &&
        download.filename &&
        !isRecentStagingPath(download.filename, record.expectedFilename)
      ) {
        throw new RecentChatGptStagingPathError()
      }
      throw new Error('Recent ChatGPT staging completion could not be verified')
    }
    delete pending[id]
    await chrome.storage.local.set({ [PENDING_DOWNLOADS_KEY]: pending })
  })
}

/** Keep uncertain downloads durable; release only absent/interrupted or recorded files. */
export function reconcilePendingDownloads(cancel = false): Promise<boolean> {
  return serialize(async () => {
    const pending = await read()
    for (const id of Object.keys(pending)) {
      let [download] = await chrome.downloads.search({ id: Number(id) })
      if (cancel && download?.state === 'in_progress') {
        try {
          await chrome.downloads.cancel(Number(id))
        } catch {
          /* Recheck the browser state below. */
        }
        ;[download] = await chrome.downloads.search({ id: Number(id) })
      }
      if (download && download.state !== 'complete' && download.state !== 'interrupted') continue
      if (download?.state === 'complete') await recordCompletion(pending[id], download)
      delete pending[id]
      await chrome.storage.local.set({ [PENDING_DOWNLOADS_KEY]: pending })
    }
    return Object.keys(pending).length === 0
  })
}
