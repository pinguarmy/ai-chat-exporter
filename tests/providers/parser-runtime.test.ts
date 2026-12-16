import { describe, expect, it, vi } from 'vitest'
import { registerParserMessageHandler } from '../../src/providers/parser-runtime'
import type { Conversation, ConversationListItem } from '../../src/core/types'
import {
  must,
  replyTo,
  type RuntimeMessageListener,
  type RuntimeResponse
} from '../helpers/chrome-mock'

describe('parser runtime FETCH_ALL_CONVERSATIONS', () => {
  it('rejects malformed detail requests before calling a provider and ignores unrelated messages', () => {
    type Handler = (
      message: unknown,
      sender: unknown,
      response: (value: unknown) => void
    ) => unknown
    let listener: Handler | undefined
    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: {
          addListener: (next: Handler) => {
            listener = next
          }
        }
      }
    })
    const fetchConversationDetail = vi.fn(async () => null)
    registerParserMessageHandler({
      platform: 'chatgpt',
      parser: {
        isConversationPage: () => false,
        parseCurrentConversation: async () => null,
        getConversationTitle: () => null,
        getConversationList: () => [],
        fetchConversationDetail,
        isAuthenticationRequired: () => false
      }
    })
    const response = vi.fn()
    const handle = must(listener, 'registered message listener')
    handle({ type: 'FETCH_CONVERSATION_DETAIL', data: { id: 123 } }, {}, response)
    expect(response).toHaveBeenCalledWith({ error: 'Invalid provider request' })
    expect(fetchConversationDetail).not.toHaveBeenCalled()
    response.mockClear()
    expect(() => handle(null, {}, response)).not.toThrow()
    handle({ type: 'UNRELATED_MESSAGE' }, {}, response)
    expect(response).not.toHaveBeenCalled()
  })

  it('returns sidebar fallback with incomplete metadata when the API list rejects', async () => {
    const sidebarList: ConversationListItem[] = [
      {
        id: 'sidebar-1',
        title: 'Sidebar chat',
        url: 'https://chatgpt.com/c/sidebar-1',
        platform: 'chatgpt'
      }
    ]
    const listeners: Array<RuntimeMessageListener> = []
    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: {
          addListener: vi.fn((listener: (typeof listeners)[number]) => {
            listeners.push(listener)
          })
        }
      }
    })

    registerParserMessageHandler({
      platform: 'chatgpt',
      parser: {
        isConversationPage: () => false,
        parseCurrentConversation: async () => null,
        getConversationTitle: () => null,
        getConversationList: () => sidebarList,
        fetchAllConversations: async () => {
          throw new Error('history request failed')
        },
        getConversationListMeta: () => ({ source: 'api', complete: true, pagesFetched: 3 }),
        fetchConversationDetail: async () => null as Conversation | null,
        isAuthenticationRequired: () => true
      }
    })

    const response = await new Promise<RuntimeResponse>(resolve => {
      expect(listeners[0]({ type: 'FETCH_ALL_CONVERSATIONS' }, {}, replyTo(resolve))).toBe(true)
    })

    expect(response).toEqual({
      data: sidebarList,
      meta: { source: 'sidebar', complete: false, authRequired: true }
    })
  })
})

describe('current export on a provider homepage', () => {
  it('returns an empty current-chat state without reading details, while account history remains available', async () => {
    let listener!: RuntimeMessageListener
    vi.stubGlobal('window', { location: { href: 'https://chatgpt.com/' } })
    vi.stubGlobal('chrome', {
      runtime: {
        onMessage: {
          addListener: (next: typeof listener) => {
            listener = next
          }
        }
      }
    })
    const parse = vi.fn(async () => null)
    const detail = vi.fn(async () => null)
    const items = [
      {
        id: 'account-chat',
        title: 'Account history',
        url: 'https://chatgpt.com/c/account-chat',
        platform: 'chatgpt' as const
      }
    ]
    registerParserMessageHandler({
      platform: 'chatgpt',
      requireApiDetailForCurrentExport: true,
      extractConversationId: () => null,
      parser: {
        isConversationPage: () => false,
        parseCurrentConversation: parse,
        getConversationTitle: () => null,
        getConversationList: () => [],
        fetchConversationDetail: detail,
        fetchAllConversations: async () => items,
        getConversationListMeta: () => ({ source: 'api', complete: true }),
        isAuthenticationRequired: () => false
      }
    })
    const response = vi.fn()
    listener({ type: 'PARSE_CONVERSATION' }, {}, response)
    expect(response).toHaveBeenCalledWith({ data: null, meta: { noConversation: true } })
    expect(parse).not.toHaveBeenCalled()
    expect(detail).not.toHaveBeenCalled()
    const list = await new Promise<RuntimeResponse>(resolve =>
      listener({ type: 'FETCH_ALL_CONVERSATIONS' }, {}, replyTo(resolve))
    )
    expect(list.data).toEqual(items)
    expect(must(list.meta).complete).toBe(true)
    vi.unstubAllGlobals()
  })
})

describe('parser runtime RESOLVE_ASSET', () => {
  type Handler = (message: unknown, sender: unknown, response: (value: unknown) => void) => unknown
  function register(resolveAsset?: () => Promise<unknown>, platform = 'chatgpt') {
    let listener: Handler | undefined
    vi.stubGlobal('chrome', {
      runtime: { onMessage: { addListener: (next: Handler) => (listener = next) } }
    })
    registerParserMessageHandler({
      platform,
      parser: {
        isConversationPage: () => false,
        parseCurrentConversation: async () => null,
        getConversationTitle: () => null,
        getConversationList: () => [],
        fetchConversationDetail: async () => null,
        isAuthenticationRequired: () => false,
        ...(resolveAsset ? { resolveAsset: resolveAsset as never } : {})
      }
    })
    return must(listener, 'registered message listener')
  }
  const ref = { provider: 'chatgpt', fileId: 'file_a', conversationId: 'c' }
  const ask = (handle: Handler, message: unknown) =>
    new Promise(resolve => {
      handle(message, {}, resolve)
    })

  it('answers the parser outcome and turns a throw into a failure', async () => {
    const outcome = { status: 'resolved', dataUrl: 'data:image/png;base64,AA==' }
    expect(
      await ask(
        register(async () => outcome),
        { type: 'RESOLVE_ASSET', data: { ref } }
      )
    ).toEqual({ data: outcome })
    expect(
      await ask(
        register(async () => {
          throw new Error('boom')
        }),
        { type: 'RESOLVE_ASSET', data: { ref } }
      )
    ).toEqual({ data: { status: 'failed', reason: 'network' } })
  })

  it('rejects malformed references and providers without a resolver', async () => {
    const resolveAsset = vi.fn(async () => ({ status: 'failed', reason: 'unavailable' }))
    const handle = register(resolveAsset)
    expect(await ask(handle, { type: 'RESOLVE_ASSET', data: { ref: { fileId: 1 } } })).toEqual({
      error: 'Invalid provider request'
    })
    expect(
      await ask(handle, { type: 'RESOLVE_ASSET', data: { ref: { ...ref, provider: 'other' } } })
    ).toEqual({ data: { status: 'failed', reason: 'unavailable' } })
    expect(resolveAsset).not.toHaveBeenCalled()
    expect(await ask(register(), { type: 'RESOLVE_ASSET', data: { ref } })).toEqual({
      data: { status: 'failed', reason: 'unavailable' }
    })
  })

  it('routes Grok references by URL to the Grok parser only', async () => {
    const outcome = { status: 'resolved', dataUrl: 'data:image/png;base64,AA==' }
    const resolveAsset = vi.fn(async () => outcome)
    const grokRef = { provider: 'grok', url: 'https://assets.grok.com/users/u/x.png' }
    const grok = register(resolveAsset, 'grok')
    expect(await ask(grok, { type: 'RESOLVE_ASSET', data: { ref: grokRef } })).toEqual({
      data: outcome
    })
    expect(resolveAsset).toHaveBeenCalledWith(grokRef)
    expect(
      await ask(grok, { type: 'RESOLVE_ASSET', data: { ref: { provider: 'grok', url: 1 } } })
    ).toEqual({ error: 'Invalid provider request' })
    // A Gemini reference is never resolved by a provider page.
    expect(
      await ask(grok, {
        type: 'RESOLVE_ASSET',
        data: { ref: { provider: 'gemini', url: 'https://lh3.google.com/rd-gg/x' } }
      })
    ).toEqual({ error: 'Invalid provider request' })
  })
})
