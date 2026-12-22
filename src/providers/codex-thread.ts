/**
 * Codex threads opened on the web (`chatgpt.com/local/{thread id}`).
 *
 * The page talks JSON-RPC over a WebSocket (the Codex app-server protocol) and
 * signs in with the same access token as the ChatGPT API. This client sends
 * read-only requests: `thread/read` for the title and `thread/items/list`,
 * oldest first, until the server returns no further cursor. Item shapes follow a
 * real thread read in December 2026; item kinds not seen there follow the public
 * app-server protocol and are read defensively.
 *
 * Connector (MCP) tools contribute only their name, as their arguments and
 * results may hold private data.
 */
import type { ActivityStep, Attachment, Conversation, MessageReference } from '../core/types'
import { isJsonRecord, readPath, type JsonRecord } from '../core/provider-payload'
import { createVerificationEvidence, syncSourceCompleteness } from '../core/verification'
import {
  isPrivateReferenceUrl,
  normalizeReferenceTitle,
  sanitizeReferenceUrl
} from '../core/message-references'
import { AgentTranscript, clipStepText, rawSessionJson } from './agent-session'

const ENDPOINT = 'wss://codex-cloud-backend.chatgpt.com/'
const PAGE_SIZE = 100
const MAX_PAGES = 1_000
const MAX_RAW_CHARS = 24_000_000

const THREAD_PATH = /^https:\/\/(?:chatgpt|chat\.openai)\.com\/local\/([a-f0-9-]{36})(?=[/?#]|$)/i
const ID_PREFIX = 'codex:'

/** Codex and ChatGPT ids look alike, so a Codex id carries a prefix inside the extension. */
export function codexThreadRequestId(url: string): string | null {
  const id = THREAD_PATH.exec(url)?.[1]
  return id ? ID_PREFIX + id.toLowerCase() : null
}

export function codexThreadId(requestId: string): string | null {
  return requestId.startsWith(ID_PREFIX) ? requestId.slice(ID_PREFIX.length) : null
}

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const baseName = (path: string): string => path.split(/[\\/]/).pop() || path

function webPage(value: unknown): MessageReference | null {
  const url = sanitizeReferenceUrl(readPath(value, 'url'))
  if (!url) return null
  return {
    type: 'web',
    title: normalizeReferenceTitle(readPath(value, 'title'), '') || new URL(url).hostname,
    url,
    private: isPrivateReferenceUrl(url)
  }
}

/** `/bin/bash -lc '…'` around a command says nothing; Codex shows the inside. */
function commandText(item: JsonRecord): string {
  const inner = list(item.commandActions).map(action => str(readPath(action, 'command')))
  const command = Array.isArray(item.command) ? item.command.map(str).join(' ') : str(item.command)
  return inner.length === 1 && inner[0] ? inner[0] : command
}

function searchStep(item: JsonRecord): ActivityStep {
  const action = isJsonRecord(item.action) ? item.action : {}
  const type = str(action.type).toLowerCase()
  if (type.startsWith('open') || type.startsWith('find')) {
    const page = webPage({ url: action.url })
    if (page) return { kind: 'open', results: [page] }
  }
  const queries = [...list(action.queries).map(str), str(action.query), str(item.query)].filter(
    (query, index, all) => query && all.indexOf(query) === index
  )
  return { kind: 'search', ...(queries.length ? { queries } : {}) }
}

/** The steps one non-message item stands for; empty for items the page hides. */
function itemSteps(item: JsonRecord): ActivityStep[] {
  const tool = (title: string, text = '', output = ''): ActivityStep => ({
    kind: 'tool',
    title,
    ...(text.trim() ? { text: clipStepText(text) } : {}),
    ...(output.trim() ? { output: output.trim() } : {})
  })
  switch (item.type) {
    case 'reasoning': {
      const text = [...list(item.summary), ...list(item.content)]
        .map(part => str(part) || str(readPath(part, 'text')))
        .filter(part => part.trim())
        .join('\n\n')
      return text ? [{ kind: 'thinking', text }] : []
    }
    case 'commandExecution':
      return [tool('Command', commandText(item), str(item.aggregatedOutput))]
    case 'fileChange':
      return list(item.changes).map(change => {
        const kind = str(readPath(change, 'kind', 'type')) || str(readPath(change, 'kind'))
        const verb = kind === 'add' ? 'Create' : kind === 'delete' ? 'Delete' : 'Edit'
        return tool(`${verb} ${str(readPath(change, 'path'))}`, str(readPath(change, 'diff')))
      })
    case 'webSearch':
      return [searchStep(item)]
    case 'mcpToolCall':
    case 'dynamicToolCall':
      return [
        tool(
          [str(item.server) || str(item.namespace), str(item.tool)]
            .filter(Boolean)
            .join(': ')
            .replace(/_/g, ' ')
        )
      ]
    case 'imageView':
      return [tool(`View image ${baseName(str(item.path))}`)]
    case 'collabAgentToolCall':
      return [tool('Agent')]
  }
  return []
}

function userInput(content: unknown): { text: string; attachments: Attachment[] } {
  const texts: string[] = []
  const attachments: Attachment[] = []
  for (const part of list(content)) {
    if (!isJsonRecord(part)) continue
    if (part.type === 'text') texts.push(str(part.text))
    else if (part.type === 'image' || part.type === 'localImage') {
      const url = str(part.url)
      attachments.push({
        type: 'image',
        url: /^(?:https:|data:image\/)/.test(url) ? url : '',
        name: baseName(str(part.path)) || str(part.name) || 'Image',
        uploaded: true,
        ...(url.startsWith('data:image/') ? { assetStatus: 'embedded' as const } : {})
      })
    } else if (str(part.name))
      attachments.push({ type: 'file', url: '', name: str(part.name), uploaded: true })
  }
  return { text: texts.join('\n\n'), attachments }
}

export interface CodexThreadData {
  thread: unknown
  /** `thread/items/list` entries, oldest first. */
  entries: unknown[]
  /** The server returned the last page (no further cursor). */
  finished: boolean
}

export function parseCodexThread(
  id: string,
  { thread, entries, finished }: CodexThreadData
): Conversation | null {
  const transcript = new AgentTranscript()
  const model = str(readPath(thread, 'model')) || undefined
  const seen = new Set<string>()
  for (const entry of entries) {
    const item = readPath(entry, 'item') ?? entry
    if (!isJsonRecord(item)) continue
    const itemId = str(item.id) || `item-${seen.size}`
    if (seen.has(itemId)) continue
    seen.add(itemId)
    const time = Number(item.completedAtMs ?? item.startedAtMs)
    const timestamp = time > 0 ? time : undefined
    if (item.type === 'userMessage') {
      transcript.user({ id: itemId, timestamp, ...userInput(item.content) })
    } else if (item.type === 'agentMessage' || item.type === 'plan') {
      transcript.text({ id: itemId, text: str(item.text), timestamp, modelName: model })
    } else if (item.type === 'imageGeneration') {
      const data = str(item.result)
      transcript.file({
        type: 'image',
        name: 'Generated image',
        ...(/^iVBORw0KGgo[A-Za-z0-9+/=]+$/.test(data)
          ? { url: `data:image/png;base64,${data}`, assetStatus: 'embedded' as const }
          : { url: '' })
      })
    } else for (const step of itemSteps(item)) transcript.step(step)
  }
  const messages = transcript.finish()
  if (!messages.length) return null
  const created = Number(readPath(thread, 'createdAt'))
  const raw = rawSessionJson({ thread, items: entries })
  return syncSourceCompleteness({
    id,
    title:
      str(readPath(thread, 'name')).trim() ||
      messages[0].content.split('\n')[0].slice(0, 80) ||
      'Codex session',
    url: `https://chatgpt.com/local/${id}`,
    messages,
    createdAt: created > 0 ? created * 1000 : messages[0].timestamp,
    modelName: model,
    platform: 'chatgpt',
    source: 'api',
    verification: createVerificationEvidence({
      provider: 'chatgpt',
      source: 'api',
      transcript: {
        verified: finished,
        method: finished ? 'provider-api-complete' : 'provider-api-incomplete',
        reasons: [finished ? 'terminal_cursor_observed' : 'item_pages_unfinished']
      }
    }),
    ...(raw.length <= MAX_RAW_CHARS ? { rawProviderPayload: raw } : {})
  })
}

interface RpcSocket {
  call(method: string, params: JsonRecord): Promise<unknown>
  notify(method: string): void
  close(): void
}

/** Codex answered with an error; only its numeric code is kept. */
export class CodexRpcError extends Error {
  constructor(readonly code: number | undefined) {
    super('Codex request failed')
    this.name = 'CodexRpcError'
  }
}

function openRpc(token: string, timeoutMs: number): Promise<RpcSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(ENDPOINT, [
      'codex-app-server',
      'codex-client.browser',
      'openai-product-sku.codex',
      `openai-bearer.${token}`
    ])
    const pending = new Map<string, { ok(value: unknown): void; fail(error: Error): void }>()
    let next = 0
    const failAll = () => {
      const error = new CodexRpcError(undefined)
      reject(error)
      for (const { fail } of pending.values()) fail(error)
      pending.clear()
    }
    const opening = setTimeout(() => {
      failAll()
      socket.close()
    }, timeoutMs)
    socket.addEventListener('error', failAll)
    socket.addEventListener('close', failAll)
    socket.addEventListener('message', event => {
      let message: unknown
      try {
        message = JSON.parse(String(event.data))
      } catch {
        return
      }
      const waiting = pending.get(str(readPath(message, 'id')))
      if (!waiting) return
      pending.delete(str(readPath(message, 'id')))
      const error = readPath(message, 'error')
      if (error) waiting.fail(new CodexRpcError(Number(readPath(error, 'code')) || undefined))
      else waiting.ok(readPath(message, 'result'))
    })
    socket.addEventListener('open', () => {
      clearTimeout(opening)
      resolve({
        call: (method, params) =>
          new Promise((ok, fail) => {
            const id = `export-${next++}`
            const timer = setTimeout(() => {
              pending.delete(id)
              fail(new CodexRpcError(undefined))
            }, timeoutMs)
            pending.set(id, {
              ok: value => (clearTimeout(timer), ok(value)),
              fail: error => (clearTimeout(timer), fail(error))
            })
            socket.send(JSON.stringify({ id, method, params }))
          }),
        notify: method => socket.send(JSON.stringify({ method })),
        close: () => socket.close()
      })
    })
  })
}

/** Read one thread from the first item to the last. Throws when it cannot. */
export async function fetchCodexThread(
  id: string,
  token: string,
  timeoutMs = 20_000
): Promise<Conversation | null> {
  const rpc = await openRpc(token, timeoutMs)
  try {
    await rpc.call('initialize', {
      clientInfo: { name: 'ai-chat-exporter', title: 'AI Chat Exporter', version: '1' },
      capabilities: { experimentalApi: true }
    })
    rpc.notify('initialized')
    const detail = await rpc.call('thread/read', { threadId: id, includeTurns: false })
    const entries: unknown[] = []
    const cursors = new Set<string>()
    let cursor: string | null = null
    let finished = false
    for (let page = 0; page < MAX_PAGES; page++) {
      const result = await rpc.call('thread/items/list', {
        threadId: id,
        cursor,
        limit: PAGE_SIZE,
        sortDirection: 'asc'
      })
      const data = readPath(result, 'data')
      if (!Array.isArray(data)) break
      entries.push(...data)
      const next = str(readPath(result, 'nextCursor'))
      if (!next) {
        finished = true
        break
      }
      if (cursors.has(next)) break
      cursors.add(next)
      cursor = next
    }
    return parseCodexThread(id, { thread: readPath(detail, 'thread'), entries, finished })
  } finally {
    rpc.close()
  }
}
