import { describe, expect, it } from 'vitest'
import { filenameConversation } from '../../src/background/scheduled-export'
import type { Conversation } from '../../src/core/types'

const conversation = (id: string, title = 'Synthetic notes'): Conversation =>
  ({
    id,
    platform: 'chatgpt',
    title,
    url: `https://chatgpt.com/c/${id}`,
    messages: []
  }) as unknown as Conversation

describe('scheduled share copy filenames', () => {
  it('keeps the original conversation when sharing is off', () => {
    const original = conversation('conv-123')
    expect(filenameConversation(original, { safeShare: false })).toBe(original)
  })

  it('names share copies with a stable pseudonym and a redacted title', () => {
    const on = { safeShare: true }
    const named = filenameConversation(
      conversation('conv-123', 'Notes password=example-private-value'),
      on
    )
    expect(named.id).toMatch(/^[0-9a-f]{28}$/)
    expect(named.title).not.toContain('example-private-value')
    expect(named.url).toBe('')
    expect(filenameConversation(conversation('conv-123'), on).id).toBe(named.id)
    expect(filenameConversation(conversation('conv-456'), on).id).not.toBe(named.id)
  })
})
