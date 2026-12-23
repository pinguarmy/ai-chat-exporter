// @vitest-environment jsdom
/**
 * Bulk export of chats that are read in the user's own tab (Google AI Mode).
 * Mocked runtime and fake timers; nothing here talks to Google.
 */
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import type { ConversationListItem, ExtensionSettings } from '../../../src/core/types'
import { createVerificationEvidence } from '../../../src/core/verification'

vi.mock('../../../src/platform/export-download', () => ({ exportConversationFile: vi.fn() }))

import { exportConversationFile } from '../../../src/platform/export-download'
import { useBulkExport } from '../../../src/components/popup/hooks/useBulkExport'

const exportMock = vi.mocked(exportConversationFile)
const PAGE = 'https://www.google.com/search?udm=50'
const items = ['thread-a', 'thread-b'].map(id => ({
  id,
  title: `Title ${id}`,
  url: PAGE,
  platform: 'google-ai-mode'
})) as ConversationListItem[]

const detail = (id: string) => ({
  data: {
    id,
    title: `Title ${id}`,
    url: PAGE,
    platform: 'google-ai-mode',
    messages: [
      { id: 'q', role: 'user', content: 'Question' },
      { id: 'r', role: 'assistant', content: 'Reply' }
    ],
    verification: createVerificationEvidence({
      provider: 'google-ai-mode',
      source: 'dom',
      transcript: { verified: false, method: 'dom-unverified', reasons: ['rendered_page_only'] }
    })
  }
})

let tabUrl: string
let reply: (id: string) => unknown
let executeScript: ReturnType<typeof vi.fn>
let runtimeSendMessage: ReturnType<typeof vi.fn>
let sent: string[]

function setup() {
  const setExportedConversationIds = vi.fn()
  const run = {
    setLoading: vi.fn(),
    setStoppingExport: vi.fn(),
    activeExportControllerRef: { current: null as AbortController | null },
    activeBackgroundFetchIdsRef: { current: new Set<string>() },
    backgroundFetchSequenceRef: { current: 0 }
  }
  const hook = renderHook(() =>
    useBulkExport({
      T: (key: string) => key,
      format: 'markdown',
      settings: { archiveBundle: true, includeRawPayload: true } as ExtensionSettings,
      selectedIds: items.map(item => item.id),
      conversationList: items,
      exportedConversationIds: [],
      setExportedConversationIds,
      setManualJob: vi.fn(),
      run: run as never,
      status: {
        setError: vi.fn(),
        setSuccess: vi.fn(),
        setExportNotice: vi.fn(),
        setExportResult: vi.fn()
      } as never
    })
  )
  const start = () => {
    let finished!: Promise<void>
    act(() => {
      finished = hook.result.current.handleBulkExport()
    })
    return finished
  }
  return { hook, run, start, setExportedConversationIds }
}
const advance = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)))

beforeEach(() => {
  vi.useFakeTimers()
  tabUrl = PAGE
  sent = []
  reply = detail
  exportMock.mockReset()
  exportMock.mockResolvedValue(undefined as never)
  executeScript = vi.fn(async () => [])
  runtimeSendMessage = vi.fn(async () => ({}))
  vi.stubGlobal('chrome', {
    tabs: {
      query: vi.fn(async () => [{ id: 7, url: tabUrl }]),
      get: vi.fn(async () => ({ id: 7, url: tabUrl, status: 'complete' })),
      sendMessage: vi.fn(async (_tab: number, message: { data: { id: string } }) => {
        sent.push(message.data.id)
        return reply(message.data.id)
      })
    },
    scripting: { executeScript },
    runtime: { sendMessage: runtimeSendMessage }
  })
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

it('saves each chat as a labelled copy, outside the background queue and history', async () => {
  const { start, setExportedConversationIds } = setup()
  const finished = start()
  await advance(20_000)
  await finished
  expect(exportMock).toHaveBeenCalledTimes(2)
  for (const [conversation, options] of exportMock.mock.calls) {
    expect(conversation.sourceCompleteness).toBe('unverified')
    expect(options).toMatchObject({ archiveBundle: false, includeRawPayload: false })
  }
  expect(executeScript).toHaveBeenCalledWith(
    expect.objectContaining({ target: { tabId: 7 }, files: ['google-ai-mode.js'] })
  )
  expect(runtimeSendMessage).not.toHaveBeenCalled()
  expect(setExportedConversationIds).not.toHaveBeenCalled()
})

it('reads again when opening the chat replaced the page', async () => {
  let first = true
  reply = id => {
    if (first) {
      first = false
      throw new Error('The message port closed before a response was received.')
    }
    return detail(id)
  }
  const { start } = setup()
  const finished = start()
  await advance(20_000)
  await finished
  expect(sent).toEqual(['thread-a', 'thread-a', 'thread-b'])
  expect(exportMock).toHaveBeenCalledTimes(2)
})

it('never saves another chat under the requested title', async () => {
  reply = () => detail('thread-x')
  const { start, hook } = setup()
  const finished = start()
  await advance(30_000)
  await finished
  expect(exportMock).not.toHaveBeenCalled()
  expect(hook.result.current.bulkProgress.failed).toBe(2)
})

it('stops at Google’s human check instead of retrying into it', async () => {
  tabUrl = 'https://www.google.com/sorry/index?continue=x'
  const { start, hook } = setup()
  const finished = start()
  await advance(5_000)
  await finished
  expect(sent).toEqual([])
  expect(exportMock).not.toHaveBeenCalled()
  expect(hook.result.current.bulkProgress.failed).toBe(1)
})

it('pauses when the parser meets the human check', async () => {
  reply = () => ({
    error: 'AI_CHAT_EXPORTER_RATE_LIMITED',
    meta: { rateLimited: true, retryAfterMs: 1_800_000 }
  })
  const { start, hook } = setup()
  const finished = start()
  await advance(5_000)
  await finished
  expect(sent).toEqual(['thread-a'])
  expect(hook.result.current.bulkProgress.failed).toBe(1)
})

it('stops while a chat is still opening', async () => {
  reply = () => new Promise(() => {})
  const { start, run } = setup()
  const finished = start()
  await advance(2_000)
  run.activeExportControllerRef.current!.abort()
  await advance(1_000)
  await finished
  expect(exportMock).not.toHaveBeenCalled()
})
