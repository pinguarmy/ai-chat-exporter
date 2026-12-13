// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest'
import claudeRealFixture from '../../fixtures/providers/claude/2026-08-24-normal.json'

const ok = (body: unknown) => ({
  ok: true,
  status: 200,
  headers: new Headers(),
  json: async () => body
})
const status = (code: number) => ({
  ok: false,
  status: code,
  headers: new Headers(),
  json: async () => ({})
})

describe('fallbacks instead of dead ends', () => {
  beforeAll(() => {
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: vi.fn(async () => ({})),
          set: vi.fn(async () => {}),
          remove: vi.fn(async () => {})
        }
      },
      runtime: { onMessage: { addListener: vi.fn() }, getURL: vi.fn((path: string) => path) }
    })
  })

  it('opens a Claude conversation that lives under another membership', async () => {
    const { ClaudeParser } = await import('../../../src/contents/claude-parser')
    const detail = claudeRealFixture.payload.raw.details[0]
    const pageOrg = '11111111-1111-4111-8111-111111111111'
    const otherOrg = '22222222-2222-4222-8222-222222222222'
    document.body.innerHTML = `<script>https://claude.ai/api/organizations/${pageOrg}/chat_conversations</script>`
    const fetchMock = vi.fn(async (url: string) => {
      const target = String(url)
      if (target.endsWith('/api/bootstrap')) {
        return ok({
          account: {
            memberships: [{ organization: { uuid: pageOrg } }, { organization: { uuid: otherOrg } }]
          }
        })
      }
      if (target.includes(`/organizations/${pageOrg}/chat_conversations/`)) return status(404)
      if (target.includes(`/organizations/${otherOrg}/chat_conversations/`)) return ok(detail)
      return status(404)
    })
    vi.stubGlobal('fetch', fetchMock)
    const parser = new ClaudeParser()
    const conversation = await parser.fetchConversationDetail(detail.uuid)
    expect(conversation?.sourceCompleteness).toBe('verified')
    expect(parser.isAuthenticationRequired()).toBe(false)
    document.body.innerHTML = ''
  })
})
