import { beforeEach, describe, expect, it, vi } from 'vitest'
import { storePreviewConversation } from '../../src/platform/preview-handoff'
import type { Conversation } from '../../src/core/types'

const store: Record<string, unknown> = {}

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key]
  vi.stubGlobal('chrome', {
    storage: {
      session: {
        get: vi.fn(async () => ({ ...store })),
        remove: vi.fn(async () => undefined),
        set: vi.fn(async (items: Record<string, unknown>) => Object.assign(store, items))
      }
    }
  })
})

describe('preview hand-off', () => {
  it('stores image references but never downloaded bytes', async () => {
    // Synthetic: 40 images, each "downloaded" as a 1 MB data URL.
    const big = `data:image/png;base64,iVBORw0KGgo${'A'.repeat(1_000_000)}`
    const conversation: Conversation = {
      id: 'c',
      title: 'Synthetic',
      url: 'https://chatgpt.com/c/c',
      platform: 'chatgpt',
      rawProviderPayload: '{}',
      messages: [
        {
          id: 'a',
          role: 'assistant',
          content: 'Images',
          attachments: Array.from({ length: 40 }, (_, index) => ({
            type: 'image' as const,
            url: big,
            assetStatus: 'embedded' as const,
            assetRef: { provider: 'chatgpt' as const, fileId: `file_${index}` }
          }))
        }
      ]
    }
    await storePreviewConversation(conversation)
    const stored = JSON.stringify(store['preview:c'])
    expect(stored.length).toBeLessThan(10_000)
    expect(stored).not.toContain('data:')
    expect(stored).not.toContain('rawProviderPayload')
  })
})
