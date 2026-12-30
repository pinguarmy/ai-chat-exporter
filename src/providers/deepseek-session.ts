/**
 * How DeepSeek's own page talks to its API: the sign-in token it sends, the
 * failures it reports with HTTP 200, and the cursor it pages the history with.
 * Read from the web client served in December 2026.
 */
import { isJsonRecord, type JsonRecord } from '../core/provider-payload'

const TOKEN_KEY = 'userToken'

/** Envelope codes MISSING_TOKEN and INVALID_TOKEN. */
const SIGNED_OUT_CODES = new Set([40002, 40003])

/**
 * The page keeps its token as `{ value, __version }`; older builds stored the
 * bare value. It is read for each request and never kept, exported or logged.
 */
function pageToken(): string | null {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null')
    const token = isJsonRecord(stored) ? stored.value : stored
    return typeof token === 'string' && token ? token : null
  } catch {
    return null
  }
}

/** Without the token DeepSeek answers as if the user had signed out. */
export function deepSeekRequest(): RequestInit {
  const token = pageToken()
  return {
    method: 'GET',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    }
  }
}

/** A refusal inside an HTTP 200 answer. Carries the code only, never the text. */
export class DeepSeekApiError extends Error {
  override readonly name = 'DeepSeekApiError'
  readonly signedOut: boolean

  constructor(code: number) {
    super(`DeepSeek API refused the request: ${code}`)
    this.signedOut = SIGNED_OUT_CODES.has(code)
  }
}

/** An envelope with an error code has no data; it must not read as "nothing there". */
export function assertDeepSeekAnswer(data: unknown): void {
  if (!isJsonRecord(data)) return
  const inner = isJsonRecord(data.data) ? data.data.biz_code : undefined
  for (const code of [data.code, inner])
    if (typeof code === 'number' && code !== 0) throw new DeepSeekApiError(code)
}

/** Position in the history: pinned chats come first, each part newest first. */
export interface DeepSeekCursor {
  pinned: boolean
  /** Unix seconds, as the rows carry them. */
  updatedAt: number
}

/** The last position among `rows` and `cursor`, by the rule of DeepSeek's page. */
export function advanceDeepSeekCursor(
  cursor: DeepSeekCursor | null,
  rows: readonly unknown[]
): DeepSeekCursor | null {
  let last = cursor
  for (const row of rows) {
    const record: JsonRecord = isJsonRecord(row) ? row : {}
    const updatedAt = record.updated_at
    if (typeof updatedAt !== 'number' || !Number.isFinite(updatedAt)) continue
    const pinned = record.pinned === true
    if (!last || (last.pinned === pinned ? updatedAt < last.updatedAt : last.pinned))
      last = { pinned, updatedAt }
  }
  return last
}
