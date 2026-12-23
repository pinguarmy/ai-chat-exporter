// @vitest-environment jsdom
/** Opening AI Mode threads without the history request: a simulated page that switches chats (jsdom, fake timers). */
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const html = readFileSync('tests/fixtures/providers/google-ai-mode/conversation.html', 'utf8')
type Listener = (message: unknown, sender: unknown, respond: (value: unknown) => void) => unknown
let listeners: Listener[]

const SECOND = 'thread-synthetic-2'
const button = (id: string) => document.querySelector<HTMLElement>(`[data-thread-id="${id}"]`)!

function showIds(id: string) {
  document.querySelector('[data-session-thread-id]')!.setAttribute('data-session-thread-id', id)
  document.querySelectorAll('[data-thread-id]').forEach(b => b.removeAttribute('aria-current'))
  button(id).setAttribute('aria-current', 'true')
}

function showTurn(text: string, done = true) {
  document.querySelectorAll('[data-scope-id="turn"]').forEach(turn => turn.remove())
  document
    .querySelector('[data-xid="aim-mars-turn-root"]')!
    .insertAdjacentHTML(
      'beforeend',
      `<div data-scope-id="turn"${done ? ' data-last-turn="true"' : ''}><h2>You said</h2><div><span jsname="y5v2y">Next question</span></div><div data-container-id="main-col"><p>${text}</p></div></div>`
    )
}

/** Send a popup message to the injected parser. */
const send = (message: unknown) =>
  new Promise<{ data?: unknown; error?: string; meta?: unknown }>(resolve =>
    listeners[0](message, {}, value => resolve(value as never))
  )
const open = (id: string) => send({ type: 'FETCH_CONVERSATION_DETAIL', data: { id } })

beforeEach(async () => {
  vi.useFakeTimers()
  document.body.innerHTML = html
  listeners = []
  delete (globalThis as { __aceGoogleAiMode?: true }).__aceGoogleAiMode
  vi.stubGlobal('chrome', {
    runtime: { onMessage: { addListener: (l: Listener) => listeners.push(l) } }
  })
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('', { status: 404 }))
  )
  vi.resetModules()
  await import('../../../src/contents/google-ai-mode-parser')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('AI Mode parser messages', () => {
  it('registers one listener however often it is injected', async () => {
    vi.resetModules()
    await import('../../../src/contents/google-ai-mode-parser')
    expect(listeners).toHaveLength(1)
  })

  it('lists the history panel and says it may be partial', async () => {
    const pending = send({ type: 'FETCH_ALL_CONVERSATIONS' })
    await vi.advanceTimersByTimeAsync(5_000)
    const response = await pending
    expect(response.data).toEqual([
      expect.objectContaining({ id: 'thread-synthetic-1', title: 'Synthetic guide' }),
      expect.objectContaining({ id: SECOND, title: 'Second chat', platform: 'google-ai-mode' })
    ])
    expect(response.meta).toMatchObject({ source: 'sidebar', complete: false })
  })

  it('reads the open chat without clicking', async () => {
    const click = vi.spyOn(button('thread-synthetic-1'), 'click')
    const pending = open('thread-synthetic-1')
    await vi.advanceTimersByTimeAsync(3_000)
    expect((await pending).data).toMatchObject({ id: 'thread-synthetic-1' })
    expect(click).not.toHaveBeenCalled()
  })

  it('waits for the new chat, not the old one under the new id', async () => {
    button(SECOND).addEventListener('click', () => {
      showIds(SECOND)
      setTimeout(() => showTurn('Partial', false), 3_000)
      setTimeout(() => showTurn('Whole second reply'), 6_000)
    })
    let settled = false
    const pending = open(SECOND).finally(() => (settled = true))
    await vi.advanceTimersByTimeAsync(5_900)
    expect(settled).toBe(false)
    await vi.advanceTimersByTimeAsync(3_000)
    const conversation = (await pending).data as { id: string; messages: { content: string }[] }
    expect(conversation.id).toBe(SECOND)
    expect(conversation.messages.map(message => message.content)).toEqual([
      'Next question',
      'Whole second reply'
    ])
  })

  it.each([
    ['nothing happens', () => {}],
    ['the old turns stay', () => showIds(SECOND)],
    ['another chat opens', () => showTurn('Other chat')]
  ])('fails when %s', async (_name, onClick) => {
    button(SECOND).addEventListener('click', onClick)
    const pending = open(SECOND)
    await vi.advanceTimersByTimeAsync(30_000)
    const response = await pending
    expect(response.data ?? null).toBeNull()
    expect(response.error).toBe('Provider read timed out')
  })

  it('fails for a chat that is not in the panel', async () => {
    const pending = open('thread-synthetic-9')
    await vi.advanceTimersByTimeAsync(100)
    expect((await pending).error).toMatch(/history panel/)
  })
})
