import type { BackgroundRequestOf, BackgroundResponse } from '../platform/background-messages'
import { storePreviewSnapshot } from '../platform/preview-snapshots'
import type { Conversation } from '../core/types'

export async function handleStorePreviewSnapshot({
  data
}: BackgroundRequestOf<'STORE_PREVIEW_SNAPSHOT'>): Promise<BackgroundResponse> {
  try {
    await storePreviewSnapshot(data as Conversation)
    return { data: true }
  } catch {
    return { error: 'Preview snapshot could not be stored' }
  }
}
