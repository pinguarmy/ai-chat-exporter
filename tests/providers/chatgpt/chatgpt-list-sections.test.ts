// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('chrome', {
  storage: { local: { get: vi.fn(), set: vi.fn(), remove: vi.fn() } },
  runtime: { onMessage: { addListener: vi.fn() } }
})
const { ChatGPTParser } = await import('../../../src/contents/chatgpt-parser')

const chat = (id: string, day: number) => ({
  id,
  title: id,
  update_time: new Date(Date.UTC(2026, 0, day)).toISOString()
})
const project = (id: string, items: unknown[], cursor: string | null = null) => ({
  gizmo: { gizmo: { id } },
  conversations: { items, cursor }
})
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const MAIN = '/backend-api/conversations?offset=0&limit=100&order=updated'
const ARCHIVED = `${MAIN}&is_archived=true`
const PROJECTS = '/backend-api/gizmos/snorlax/sidebar?conversations_per_gizmo=5'
const projectPage = (id: string, cursor: string) =>
  `/backend-api/gizmos/${id}/conversations?cursor=${cursor}`

/** Serve these answers by path; anything else is a 404. */
function serve(answers: Record<string, () => Response>) {
  const requested: string[] = []
  const all: Record<string, () => Response> = {
    '/api/auth/session': () => json({ accessToken: 'synthetic' }),
    [MAIN]: () => json({ items: [chat('main', 5)] }),
    [ARCHIVED]: () => json({ items: [] }),
    [PROJECTS]: () => json({ items: [], cursor: null }),
    ...answers
  }
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      const path = url.replace('https://chatgpt.com', '')
      requested.push(path)
      return (all[path] ?? (() => json({}, 404)))()
    })
  )
  return requested
}

async function list() {
  const parser = new ChatGPTParser()
  const items = await parser.fetchAllConversations()
  return { ids: items.map(item => item.id), meta: parser.getConversationListMeta(), parser }
}

describe('ChatGPT history sections', () => {
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}))
  afterEach(() => vi.restoreAllMocks())

  it('adds archived and project chats once each, most recently active first', async () => {
    serve({
      [ARCHIVED]: () => json({ items: [chat('archived', 9)] }),
      [PROJECTS]: () =>
        json({ items: [project('g-p-1', [chat('main', 5), chat('work', 3)])], cursor: null }),
      [projectPage('g-p-1', '0')]: () => json({ items: [chat('main', 5)], cursor: 'next page' }),
      [projectPage('g-p-1', 'next%20page')]: () => json({ items: [chat('work', 3)], cursor: null })
    })
    const { ids, meta } = await list()
    expect(ids).toEqual(['archived', 'main', 'work'])
    expect(meta).toEqual({ source: 'api', complete: true, pagesFetched: 5 })
  })

  it('does not page through projects whose chats are all known', async () => {
    const requested = serve({
      [PROJECTS]: () =>
        json({ items: [project('g-p-1', [chat('main', 5)]), project('g-p-2', [])], cursor: null })
    })
    expect((await list()).meta.complete).toBe(true)
    expect(requested.filter(path => path.includes('/gizmos/g-p-'))).toEqual([])
  })

  it('pages through a project that has older chats than the ones shown', async () => {
    serve({
      [PROJECTS]: () =>
        json({ items: [project('g-p-1', [chat('main', 5)], 'more')], cursor: null }),
      [projectPage('g-p-1', '0')]: () =>
        json({ items: [chat('main', 5), chat('older', 1)], cursor: null })
    })
    expect((await list()).ids).toEqual(['main', 'older'])
  })

  it('reads every page of the project list', async () => {
    serve({
      [PROJECTS]: () => json({ items: [project('g-p-1', [])], cursor: 'p2' }),
      [`${PROJECTS}&cursor=p2`]: () =>
        json({ items: [project('g-p-2', [chat('work', 3)])], cursor: null }),
      [projectPage('g-p-2', '0')]: () => json({ items: [chat('work', 3)], cursor: null })
    })
    const { ids, meta } = await list()
    expect(ids).toEqual(['main', 'work'])
    expect(meta.complete).toBe(true)
  })

  it.each([
    ['the archived list', ARCHIVED, () => json({}, 500)],
    ['the project list', PROJECTS, () => json({}, 404)],
    ['a project list without a cursor', PROJECTS, () => json({ items: [] })],
    [
      'the chats of one project',
      PROJECTS,
      () => json({ items: [project('g-p-404', [chat('work', 3)])], cursor: null })
    ]
  ])('keeps the main list but not its completeness when %s fails', async (_name, path, answer) => {
    serve({ [path]: answer })
    const { ids, meta, parser } = await list()
    expect(ids).toEqual(['main'])
    expect(meta).toMatchObject({ source: 'api', complete: false })
    expect(parser.isAuthenticationRequired()).toBe(false)
  })

  it('still reads project chats when the archived list fails', async () => {
    serve({
      [ARCHIVED]: () => json({}, 403),
      [PROJECTS]: () => json({ items: [project('g-p-1', [chat('work', 3)])], cursor: null }),
      [projectPage('g-p-1', '0')]: () => json({ items: [chat('work', 3)], cursor: null })
    })
    const { ids, meta, parser } = await list()
    expect(ids).toEqual(['main', 'work'])
    expect(meta.complete).toBe(false)
    expect(parser.isAuthenticationRequired()).toBe(false)
  })

  it('stops asking once the account is throttled, and says so', async () => {
    const requested = serve({
      [ARCHIVED]: () => new Response('', { status: 429, headers: { 'retry-after': '900' } })
    })
    const { ids, meta } = await list()
    expect(ids).toEqual(['main'])
    expect(meta).toMatchObject({ complete: false, rateLimited: true, retryAfterMs: 900_000 })
    expect(requested).not.toContain(PROJECTS)
  })

  it('reports a signed-out account instead of listing the sidebar', async () => {
    serve({ '/api/auth/session': () => json({}, 401) })
    await expect(new ChatGPTParser().fetchAllConversations()).rejects.toThrow(
      'Authentication required'
    )
  })
})
