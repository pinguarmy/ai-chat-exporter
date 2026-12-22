/**
 * Claude Code sessions opened on the web (`claude.ai/code/session_…`).
 *
 * The page reads `/v1/code/sessions/{id}` and pages through its `/events`.
 * Every stored event carries a `sequence_num`; numbers that start at 1 and have
 * no gap up to the last page prove that nothing is missing. Shapes follow a real
 * session read in December 2026 (only field names were kept).
 *
 * Left out of the transcript: messages the runtime wrote for the model
 * (`isSynthetic`, summaries after compaction, task notifications) and the inner
 * messages of subagents. Connector (MCP) tools contribute only their name, as
 * their arguments and results may hold private data.
 */
import type { ActivityStep, Attachment, Conversation, MessageReference } from '../core/types'
import { isJsonRecord, readPath, type JsonRecord } from '../core/provider-payload'
import { createVerificationEvidence, syncSourceCompleteness } from '../core/verification'
import {
  dedupeMessageReferences,
  isPrivateReferenceUrl,
  normalizeReferenceTitle,
  sanitizeReferenceUrl
} from '../core/message-references'
import {
  isProviderThrottleResponse,
  rateLimitErrorFromResponse,
  readJsonOrThrottle
} from '../core/provider-rate-limit'
import { normalizeApiTimestamp } from './api-message-normalizer'
import { AgentTranscript, clipStepText, rawSessionJson } from './agent-session'

const PAGE_SIZE = 500
const MAX_PAGES = 400
/** Raw payloads travel through one extension message, which Chrome limits. */
const MAX_RAW_CHARS = 24_000_000
/** Housekeeping of the agent itself; the page hides these calls too. */
const HIDDEN_TOOLS = new Set(['ToolSearch', 'WrapUp', 'SubagentHandback', 'StructuredOutput'])

const SESSION_PATH = /\/code\/((?:session|cse)_[A-Za-z0-9]+)(?=[/?#]|$)/

export function claudeCodeSessionId(url: string): string | null {
  return SESSION_PATH.exec(url)?.[1] ?? null
}

export const isClaudeCodeSessionId = (id: string): boolean =>
  /^(?:session|cse)_[A-Za-z0-9]+$/.test(id)

const str = (value: unknown): string => (typeof value === 'string' ? value : '')
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])
const baseName = (path: string): string => path.split(/[\\/]/).pop() || path

function webPage(value: unknown): MessageReference | null {
  if (!isJsonRecord(value)) return null
  const url = sanitizeReferenceUrl(value.url)
  if (!url) return null
  return {
    type: 'web',
    title: normalizeReferenceTitle(value.title, '') || new URL(url).hostname,
    url,
    private: isPrivateReferenceUrl(url)
  }
}

function changedLines(before: string, after: string): string {
  const mark = (text: string, sign: string) =>
    text ? text.split('\n').map(line => `${sign}${line}`) : []
  return [...mark(before, '- '), ...mark(after, '+ ')].join('\n')
}

/** The step for one tool call, or null when the page would not show one. */
function toolStep(
  name: string,
  input: JsonRecord,
  meta: JsonRecord | undefined
): ActivityStep | null {
  if (!name || HIDDEN_TOOLS.has(name)) return null
  const tool = (title: string, text = ''): ActivityStep => ({
    kind: 'tool',
    title,
    ...(text.trim() ? { text: clipStepText(text) } : {})
  })
  const path = str(input.file_path) || str(input.notebook_path) || str(input.path)
  switch (name) {
    case 'Bash':
    case 'PowerShell':
      return tool(str(input.description) || name, str(input.command))
    case 'Read':
    case 'LS':
      return tool(path ? `Read ${path}` : name)
    case 'Write':
      return tool(`Write ${path}`, str(input.content))
    case 'Edit':
      return tool(`Edit ${path}`, changedLines(str(input.old_string), str(input.new_string)))
    case 'MultiEdit':
      return tool(
        `Edit ${path}`,
        list(input.edits)
          .map(edit =>
            changedLines(str(readPath(edit, 'old_string')), str(readPath(edit, 'new_string')))
          )
          .join('\n\n')
      )
    case 'NotebookEdit':
      return tool(`Edit ${path}`, str(input.new_source))
    case 'Grep':
    case 'Glob':
      return tool(`${name} ${str(input.pattern)}${path ? ` in ${path}` : ''}`.trim())
    case 'WebSearch': {
      const query = str(input.query)
      return { kind: 'search', ...(query ? { queries: [query] } : {}) }
    }
    case 'WebFetch': {
      const page = webPage({ url: input.url })
      return page ? { kind: 'open', results: [page] } : null
    }
    case 'Agent':
    case 'Task':
      return tool(['Agent', str(input.description)].filter(Boolean).join(': '))
  }
  if (name.startsWith('mcp__')) {
    const [, server = '', action = ''] = name.split('__')
    const label = (value: unknown, fallback: string) => str(value) || fallback.replace(/_/g, ' ')
    return tool(
      [label(meta?.server_display_name, server), label(meta?.display_name, action)]
        .filter(Boolean)
        .join(': ')
    )
  }
  return tool(name)
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content.trim()
  return list(content)
    .map(block => (readPath(block, 'type') === 'text' ? str(readPath(block, 'text')) : ''))
    .filter(Boolean)
    .join('\n')
    .trim()
}

/** Text a person typed, without the wrappers Claude Code adds around it. */
function typedText(text: string): string {
  const command = /^\s*<command-name>\s*([^<]*)<\/command-name>/.exec(
    text.replace(/<command-message>[\s\S]*?<\/command-message>\s*/, '')
  )
  if (command) {
    const args = /<command-args>([\s\S]*?)<\/command-args>/.exec(text)?.[1] ?? ''
    return `${command[1].trim()} ${args.trim()}`.trim()
  }
  return (
    text
      .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, '')
      // Uploads are listed as attachments; these mentions only name their copies.
      .replace(/@"[^"\n]*\/\.claude\/uploads\/[^"\n]*"\s*/g, '')
      .replace(/^\s*<local-command-[a-z]+>[\s\S]*<\/local-command-[a-z]+>\s*$/, '')
      .trim()
  )
}

function userAttachments(payload: JsonRecord, blocks: unknown[]): Attachment[] {
  const images = blocks.flatMap((block): Attachment[] => {
    if (readPath(block, 'type') !== 'image') return []
    const source = readPath(block, 'source')
    const data = str(readPath(source, 'data'))
    const media = str(readPath(source, 'media_type'))
    const url =
      data && /^image\/(?:png|jpe?g|gif|webp)$/.test(media) ? `data:${media};base64,${data}` : ''
    return [
      {
        type: 'image',
        url,
        name: 'Image',
        uploaded: true,
        ...(url ? { assetStatus: 'embedded' as const } : {})
      }
    ]
  })
  const files = list(payload.file_attachments).filter(isJsonRecord)
  const named = files.filter(file => file.is_image === true)
  images.forEach((image, index) => {
    const name = str(named[index]?.file_name)
    if (name) image.name = name
  })
  return [
    ...images,
    ...files
      .filter(file => !(file.is_image === true && named.indexOf(file) < images.length))
      .map((file): Attachment => ({
        type: file.is_image === true ? 'image' : 'file',
        url: '',
        name: str(file.file_name) || 'File',
        uploaded: true
      }))
  ]
}

/** A question Claude asked with buttons, as the page shows it. */
function questionText(input: JsonRecord): string {
  return list(input.questions)
    .map(question => {
      const options = list(readPath(question, 'options'))
        .map(option => {
          const detail = str(readPath(option, 'description'))
          return `- ${str(readPath(option, 'label'))}${detail ? ` — ${detail}` : ''}`
        })
        .join('\n')
      return [`**${str(readPath(question, 'question')).trim()}**`, options]
        .filter(Boolean)
        .join('\n\n')
    })
    .join('\n\n')
}

function answerText(result: unknown): string {
  const answers = readPath(result, 'answers')
  if (!isJsonRecord(answers)) return ''
  return Object.values(answers).map(str).filter(Boolean).join('\n\n')
}

export interface ClaudeCodeEvents {
  events: unknown[]
  /** The last page said that no further page exists. */
  finished: boolean
}

/** Build the transcript from a session record and its events, oldest first. */
export function parseClaudeCodeSession(
  id: string,
  session: unknown,
  { events, finished }: ClaudeCodeEvents
): Conversation | null {
  const transcript = new AgentTranscript()
  const calls = new Map<string, { name: string; step: ActivityStep | null }>()
  const seen = new Set<string>()
  const kept: unknown[] = []
  let last = 0
  let contiguous = true

  for (const event of events) {
    if (!isJsonRecord(event)) continue
    const sequence = Number(event.sequence_num)
    if (sequence !== last + 1) contiguous = false
    last = sequence
    const payload = event.payload
    if (!isJsonRecord(payload)) continue
    const role = event.event_type
    if (role !== 'user' && role !== 'assistant') continue
    kept.push(event)
    const uuid = str(payload.uuid) || str(event.event_id)
    if (uuid && seen.has(uuid)) continue
    seen.add(uuid)
    // What a subagent said to itself is summed up by its own step.
    if (payload.parent_tool_use_id) continue

    const content = readPath(payload, 'message', 'content')
    const blocks = typeof content === 'string' ? [{ type: 'text', text: content }] : list(content)
    const timestamp = normalizeApiTimestamp(payload.timestamp ?? event.created_at)

    if (role === 'assistant') {
      const model = str(readPath(payload, 'message', 'model'))
      const modelName = /^claude-/.test(model) ? model : undefined
      const metas = list(payload.tool_use_meta).filter(isJsonRecord)
      blocks.forEach((block, index) => {
        if (!isJsonRecord(block)) return
        if (block.type === 'thinking') {
          const text = str(block.thinking).trim()
          const durationMs = Number(payload.thinking_duration_ms)
          if (text)
            transcript.step({
              kind: 'thinking',
              text,
              ...(durationMs > 0 ? { durationMs } : {})
            })
        } else if (block.type === 'text') {
          transcript.text({ id: `${uuid}-${index}`, text: str(block.text), timestamp, modelName })
        } else if (block.type === 'tool_use') {
          const name = str(block.name)
          const input = isJsonRecord(block.input) ? block.input : {}
          const shown =
            name === 'AskUserQuestion'
              ? questionText(input)
              : name === 'ExitPlanMode'
                ? str(input.plan)
                : ''
          if (name === 'SendUserFile')
            for (const file of list(input.files))
              transcript.file({ type: 'file', url: '', name: baseName(str(file)) })
          if (shown) transcript.text({ id: `${uuid}-${index}`, text: shown, timestamp, modelName })
          const step =
            shown || name === 'SendUserFile'
              ? null
              : toolStep(
                  name,
                  input,
                  metas.find(meta => meta.id === block.id)
                )
          if (step) transcript.step(step)
          if (typeof block.id === 'string') calls.set(block.id, { name, step })
        }
      })
      continue
    }

    const typed: string[] = []
    for (const block of blocks) {
      if (!isJsonRecord(block)) continue
      if (block.type === 'text') typed.push(str(block.text))
      if (block.type !== 'tool_result') continue
      const call = calls.get(str(block.tool_use_id))
      if (!call) continue
      if (call.name === 'AskUserQuestion') {
        const text = answerText(payload.tool_use_result)
        if (text) transcript.user({ id: uuid, text, timestamp })
      } else if (call.name === 'WebSearch' && call.step) {
        const pages = list(readPath(payload, 'tool_use_result', 'results')).flatMap(result =>
          list(readPath(result, 'content'))
        )
        const results = dedupeMessageReferences(
          pages.map(webPage).filter((page): page is MessageReference => page !== null)
        )
        if (results.length) call.step.results = results
      } else if (call.step && (call.name === 'Bash' || call.name === 'PowerShell')) {
        const output = resultText(block.content)
        if (output) call.step.output = output
      }
    }
    const origin = str(readPath(payload, 'origin', 'kind'))
    const automatic =
      payload.isSynthetic === true ||
      payload.isMeta === true ||
      payload.isCompactSummary === true ||
      (origin !== '' && origin !== 'human')
    if (automatic) continue
    const attachments = userAttachments(payload, blocks)
    const text = typedText(typed.join('\n\n'))
    if (text || attachments.length) transcript.user({ id: uuid, text, timestamp, attachments })
  }

  const messages = transcript.finish()
  if (!messages.length) return null
  const complete = finished && contiguous
  const model = str(readPath(session, 'config', 'model')) || undefined
  const rawProviderPayload = rawSessionJson({
    session: {
      id,
      title: readPath(session, 'title'),
      created_at: readPath(session, 'created_at'),
      model
    },
    events: kept
  })
  return syncSourceCompleteness({
    id,
    title: str(readPath(session, 'title')).trim() || 'Claude Code session',
    url: `https://claude.ai/code/${id}`,
    messages,
    createdAt: normalizeApiTimestamp(readPath(session, 'created_at')),
    modelName: model,
    platform: 'claude',
    source: 'api',
    verification: createVerificationEvidence({
      provider: 'claude',
      source: 'api',
      transcript: {
        verified: complete,
        method: complete ? 'provider-api-complete' : 'provider-api-incomplete',
        reasons: complete
          ? ['event_sequence_contiguous']
          : [
              ...(finished ? [] : ['event_pages_unfinished']),
              ...(contiguous ? [] : ['event_sequence_gap'])
            ]
      }
    }),
    ...(rawProviderPayload.length <= MAX_RAW_CHARS ? { rawProviderPayload } : {})
  })
}

export type ClaudeCodeFetchResult =
  { status: 'ok'; conversation: Conversation | null } | { status: 'http'; code: number }

/** Read one session. `orgId` is only needed when it is not the active organization's. */
export async function fetchClaudeCodeSession(
  id: string,
  orgId?: string
): Promise<ClaudeCodeFetchResult> {
  const read = async (path: string) => {
    const response = await fetch(
      `https://claude.ai/v1/code/sessions/${encodeURIComponent(id)}${path}`,
      {
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          'anthropic-version': '2023-06-01',
          ...(orgId ? { 'x-organization-uuid': orgId } : {})
        }
      }
    )
    if (isProviderThrottleResponse(response)) throw rateLimitErrorFromResponse(response)
    return response
  }

  const detail = await read('')
  if (!detail.ok) return { status: 'http', code: detail.status }
  const body = await readJsonOrThrottle(detail)
  const session = body.response_shape ?? body.session ?? body

  const events: unknown[] = []
  const cursors = new Set<string>()
  let cursor = ''
  let finished = false
  for (let page = 0; page < MAX_PAGES; page++) {
    const response = await read(
      `/events?limit=${PAGE_SIZE}&sort_order=asc${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
    )
    if (!response.ok) return { status: 'http', code: response.status }
    const data = await readJsonOrThrottle(response)
    if (!Array.isArray(data.data)) break
    events.push(...data.data)
    const next = str(data.next_cursor)
    if (!next) {
      finished = true
      break
    }
    if (cursors.has(next)) break
    cursors.add(next)
    cursor = next
  }
  return { status: 'ok', conversation: parseClaudeCodeSession(id, session, { events, finished }) }
}
