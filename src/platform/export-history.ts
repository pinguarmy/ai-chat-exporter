import type {
  ConversationListItem,
  ExportablePlatform,
  ExportedConversationRecord
} from '../core/types'
import { createLogger } from '../core/logger'

const log = createLogger('Export History')

/**
 * Exports remembered per platform. A forgotten chat is exported again, so this
 * covers large accounts; about 300 bytes each stays well inside the quota.
 */
const MAX_REMEMBERED = 5_000

let writes: Promise<unknown> = Promise.resolve()

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = writes.catch(() => undefined).then(operation)
  writes = result
  return result
}

export async function getExportedIds(platform: ExportablePlatform): Promise<Set<string>> {
  const key = `exportedIds-${platform}`
  const stored = await chrome.storage.local.get(key)
  return new Set(
    Array.isArray(stored[key]) ? stored[key].filter((id: unknown) => typeof id === 'string') : []
  )
}

/**
 * Of `chats`, the ones whose exported file is still current. A chat that the
 * provider reports as active after it was exported needs a new export.
 */
export async function getArchivedIds(
  platform: ExportablePlatform,
  chats: readonly Pick<ConversationListItem, 'id' | 'updatedAt'>[]
): Promise<Set<string>> {
  const exported = await getExportedIds(platform)
  const candidates = chats.filter(chat => exported.has(chat.id))
  const recordKey = (id: string) => `exportedRecord-${platform}-${id}`
  const records = await chrome.storage.local.get<
    Record<string, Partial<ExportedConversationRecord> | undefined>
  >(candidates.map(chat => recordKey(chat.id)))
  const isCurrent = ({ id, updatedAt }: (typeof candidates)[number]) => {
    const record = records[recordKey(id)]
    // The provider's own time when known: the two clocks can differ.
    const exportedState = record?.sourceUpdatedAt ?? record?.exportedAt
    // Without both times there is no evidence of a change.
    return !updatedAt || !exportedState || updatedAt <= exportedState
  }
  return new Set(candidates.filter(isCurrent).map(chat => chat.id))
}

/** Publish the dedup index and its history record in the same storage write. */
export function markAsExported(record: ExportedConversationRecord): Promise<void> {
  return serialize(async () => {
    const key = `exportedIds-${record.platform}`
    const exported = await getExportedIds(record.platform)
    // Latest export last: the chats exported longest ago are forgotten first.
    exported.delete(record.id)
    const ids = [...exported, record.id]
    const evicted = ids.splice(0, Math.max(0, ids.length - MAX_REMEMBERED))
    await chrome.storage.local.set({
      [key]: ids,
      [`exportedRecord-${record.platform}-${record.id}`]: record
    })
    if (evicted.length) {
      // The export is already committed. Cleanup failure must not turn it into
      // a failed export or poison the next history writer.
      try {
        await chrome.storage.local.remove(
          evicted.map(id => `exportedRecord-${record.platform}-${id}`)
        )
      } catch {
        log.warn('Could not remove expired history records')
      }
    }
  })
}

/** Clear uses the same queue as writers so it cannot orphan a concurrent record. */
export function clearPlatformHistory(platforms: ExportablePlatform[]): Promise<void> {
  return serialize(async () => {
    const keys = platforms.map(platform => `exportedIds-${platform}`)
    const stored = await chrome.storage.local.get(keys)
    await chrome.storage.local.remove(
      platforms.flatMap(platform => {
        const key = `exportedIds-${platform}`
        const ids: string[] = Array.isArray(stored[key]) ? stored[key] : []
        return [key, ...ids.map(id => `exportedRecord-${platform}-${id}`)]
      })
    )
  })
}
