import { describe, expect, it } from 'vitest'
import {
  buildScheduledExportOptions,
  scheduledFilenameConversation
} from '../../src/background/scheduled-policy'
import type { Conversation } from '../../src/core/types'

const conversation = (id: string, title = 'Synthetic notes'): Conversation =>
  ({
    id,
    platform: 'chatgpt',
    title,
    url: `https://chatgpt.com/c/${id}`,
    messages: []
  }) as unknown as Conversation

describe('scheduled share copy', () => {
  it('passes the share-copy setting to scheduled Markdown', () => {
    expect(buildScheduledExportOptions('markdown', { safeShare: true }).safeShare).toBe(true)
    expect(buildScheduledExportOptions('markdown', {}).safeShare).toBe(false)
  })

  it('keeps the original conversation for filenames when sharing is off', () => {
    const original = conversation('conv-123')
    expect(scheduledFilenameConversation(original, false)).toBe(original)
  })

  it('names share copies with a stable pseudonym and a redacted title', () => {
    const named = scheduledFilenameConversation(
      conversation('conv-123', 'Notes password=example-private-value'),
      true
    )
    expect(named.id).toMatch(/^[0-9a-f]{28}$/)
    expect(named.title).not.toContain('example-private-value')
    expect(named.url).toBe('')
    expect(scheduledFilenameConversation(conversation('conv-123'), true).id).toBe(named.id)
    expect(scheduledFilenameConversation(conversation('conv-456'), true).id).not.toBe(named.id)
  })
})
