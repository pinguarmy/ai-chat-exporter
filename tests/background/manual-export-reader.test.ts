import { afterEach, beforeEach, expect, it, vi, type Mock } from 'vitest'
import type { ConversationListItem } from '../../src/core/types'

interface TabsApi {
  query: Mock
  create: Mock
  get: Mock
  remove: Mock
  sendMessage: Mock
  onUpdated: { addListener: Mock; removeListener: Mock }
}
let tabs: TabsApi
let userTabs: Array<{ id: number; url: string }>
let detail: (message: { data?: { id: string } }) => unknown
let parse: () => unknown
let nextTabId: number

const conversation = (id: string) => ({
  id,
  title: 'Synthetic',
  platform: 'chatgpt',
  url: `https://chatgpt.com/c/${id}`,
  source: 'api',
  sourceCompleteness: 'verified',
  messages: [{ id: 'm', role: 'assistant', content: 'answer' }]
})
const itemFor = (id: string, platform: ConversationListItem['platform'] = 'chatgpt') => ({
  id,
  title: `Chat ${id}`,
  platform,
  url: platform === 'claude' ? `https://claude.ai/chat/${id}` : `https://chatgpt.com/c/${id}`
})
const makeContext = () => ({
  onTab: vi.fn(async () => {}),
  onOwnedTabs: vi.fn(async () => {}),
  beforeRequest: vi.fn(async () => {})
})

beforeEach(() => {
  vi.resetModules()
  userTabs = []
  nextTabId = 100
  detail = message => ({ data: conversation(message.data?.id ?? '') })
  parse = () => ({ data: null })
  tabs = {
    query: vi.fn(async () => userTabs),
    create: vi.fn(async () => ({ id: nextTabId++ })),
    get: vi.fn(async (id: number) => ({ id, status: 'complete', url: 'https://chatgpt.com/' })),
    remove: vi.fn(async () => {}),
    sendMessage: vi.fn(async (_id: number, message: { type: string; data?: { id: string } }) => {
      if (message.type === 'DETECT_PLATFORM') return { data: { platform: 'chatgpt' } }
      if (message.type === 'FETCH_CONVERSATION_DETAIL') return detail(message)
      if (message.type === 'PARSE_CONVERSATION') return parse()
      return undefined
    }),
    onUpdated: { addListener: vi.fn(), removeListener: vi.fn() }
  }
  vi.stubGlobal('chrome', { tabs })
})
afterEach(() => {
  vi.unstubAllGlobals()
})

const fetchCalls = () =>
  tabs.sendMessage.mock.calls.filter(([, message]) => message.type === 'FETCH_CONVERSATION_DETAIL')

it('opens ONE provider tab for many items and closes it on release', async () => {
  const { createManualProviderReader } = await import('../../src/background/manual-export')
  const reader = createManualProviderReader()
  const context = makeContext()
  const signal = new AbortController().signal
  for (const id of ['a', 'b', 'c', 'd', 'e']) {
    const result = await reader.read(itemFor(id), signal, context)
    expect(result.data?.id).toBe(id)
  }
  expect(tabs.create).toHaveBeenCalledTimes(1)
  expect(tabs.create).toHaveBeenCalledWith({ url: 'https://chatgpt.com/', active: false })
  expect(fetchCalls()).toHaveLength(5)
  expect(fetchCalls().every(([tabId]) => tabId === 100)).toBe(true)
  expect(context.onOwnedTabs).toHaveBeenCalledWith([100])
  // Every provider request is paced.
  expect(context.beforeRequest).toHaveBeenCalledTimes(5)
  await reader.release()
  expect(tabs.remove).toHaveBeenCalledTimes(1)
  expect(tabs.remove).toHaveBeenCalledWith(100)
})

it('reuses a tab the user already has open and never closes it', async () => {
  userTabs = [
    { id: 3, url: 'https://example.com/' },
    { id: 4, url: 'https://chatgpt.com/c/open' }
  ]
  const { createManualProviderReader } = await import('../../src/background/manual-export')
  const reader = createManualProviderReader()
  const signal = new AbortController().signal
  await reader.read(itemFor('a'), signal, makeContext())
  await reader.read(itemFor('b'), signal, makeContext())
  expect(tabs.create).not.toHaveBeenCalled()
  expect(fetchCalls().every(([tabId]) => tabId === 4)).toBe(true)
  await reader.release()
  expect(tabs.remove).not.toHaveBeenCalled()
})

it('returns a throttled direct answer as-is without opening a per-item tab', async () => {
  detail = () => ({
    error: 'AI_CHAT_EXPORTER_RATE_LIMITED',
    meta: { rateLimited: true, retryAfterMs: 45_000 }
  })
  const { createManualProviderReader } = await import('../../src/background/manual-export')
  const reader = createManualProviderReader()
  const result = await reader.read(itemFor('a'), new AbortController().signal, makeContext())
  expect(result.meta).toEqual({ rateLimited: true, retryAfterMs: 45_000 })
  // Only the shared provider tab was opened.
  expect(tabs.create).toHaveBeenCalledTimes(1)
  expect(tabs.create).not.toHaveBeenCalledWith(expect.objectContaining({ url: itemFor('a').url }))
})

it('never falls back to a per-item tab for Claude', async () => {
  tabs.sendMessage.mockImplementation(async (_id, message) => {
    if (message.type === 'DETECT_PLATFORM') return { data: { platform: 'claude' } }
    return { error: 'Claude did not return a verifiably complete conversation.' }
  })
  const { createManualProviderReader } = await import('../../src/background/manual-export')
  const reader = createManualProviderReader()
  const result = await reader.read(
    itemFor('a', 'claude'),
    new AbortController().signal,
    makeContext()
  )
  expect(result.data).toBeUndefined()
  expect(result.error).toContain('verifiably complete')
  expect(tabs.create).toHaveBeenCalledTimes(1)
  expect(tabs.create).toHaveBeenCalledWith({ url: 'https://claude.ai/', active: false })
  expect(
    tabs.sendMessage.mock.calls.some(([, message]) => message.type === 'PARSE_CONVERSATION')
  ).toBe(false)
})

it('falls back to one per-item tab for other providers only when the direct answer is unusable', async () => {
  detail = () => ({ error: 'Conversation not available' })
  parse = () => ({ data: conversation('a') })
  const { createManualProviderReader } = await import('../../src/background/manual-export')
  const reader = createManualProviderReader()
  const context = makeContext()
  const result = await reader.read(itemFor('a'), new AbortController().signal, context)
  expect(result.data?.id).toBe('a')
  expect(tabs.create).toHaveBeenCalledTimes(2)
  expect(tabs.create).toHaveBeenLastCalledWith({ url: itemFor('a').url, active: false })
  // Both the direct read and the fallback were paced.
  expect(context.beforeRequest).toHaveBeenCalledTimes(2)
  expect(context.onTab).toHaveBeenLastCalledWith(undefined)
})

it('stops polling a background tab as soon as PARSE_CONVERSATION is rate limited', async () => {
  parse = () => ({
    error: 'AI_CHAT_EXPORTER_RATE_LIMITED',
    meta: { rateLimited: true, retryAfterMs: 12_000 }
  })
  const { handleFetchConversationDetailInBackgroundTab } =
    await import('../../src/background/background-fetch')
  const result = await handleFetchConversationDetailInBackgroundTab(itemFor('a'))
  expect(result).toEqual({
    error: 'AI_CHAT_EXPORTER_RATE_LIMITED',
    meta: { rateLimited: true, retryAfterMs: 12_000 }
  })
  expect(
    tabs.sendMessage.mock.calls.filter(([, message]) => message.type === 'PARSE_CONVERSATION')
  ).toHaveLength(1)
  expect(tabs.remove).toHaveBeenCalledWith(100)
})

it('also stops on the plain rate-limit sentinel string', async () => {
  parse = () => ({ error: 'AI_CHAT_EXPORTER_RATE_LIMITED' })
  const { handleFetchConversationDetailInBackgroundTab } =
    await import('../../src/background/background-fetch')
  const result = await handleFetchConversationDetailInBackgroundTab(itemFor('a'))
  expect(result.meta).toEqual({ rateLimited: true })
  expect(
    tabs.sendMessage.mock.calls.filter(([, message]) => message.type === 'PARSE_CONVERSATION')
  ).toHaveLength(1)
})
