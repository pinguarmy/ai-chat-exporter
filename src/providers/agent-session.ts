/**
 * Shared shape of a coding-agent session (Claude Code, Codex) as a chat.
 *
 * One turn is a user message, then text the agent wrote between its steps, then
 * the final answer. Every text stays its own message in provider order; all but
 * the last carry the `commentary` channel, which renderers join into one reply.
 * The steps before a text (thinking, commands, edits, searches) become that
 * message's activity, exported only when the user asks for it.
 */
import type { ActivityStep, Attachment, ChatMessage } from '../core/types'

/** Longest source text kept for one step (a written file, a diff, a script). */
const MAX_STEP_TEXT = 8_000
/** One character over what exports print, so they still mark the cut. */
const MAX_STEP_OUTPUT = 4_001

export function clipStepText(text: string): string {
  const clean = text.trim()
  return clean.length > MAX_STEP_TEXT ? `${clean.slice(0, MAX_STEP_TEXT)}\n…` : clean
}

/**
 * The provider's data as JSON, without the bytes of pictures: agents look at many
 * screenshots, and those would make up nearly all of a long session.
 */
export function rawSessionJson(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) =>
    typeof item === 'string' && item.length > 4_000 && /^(?:data:|[A-Za-z0-9+/]{200})/.test(item)
      ? `[${item.length} characters of binary data left out]`
      : item
  )
}

/**
 * Links to files of the agent's machine lead nowhere in an export: keep the
 * name as code. Code spans and fences stay untouched.
 */
export function unlinkLocalFiles(markdown: string): string {
  return markdown
    .split(/(```[\s\S]*?(?:```|$)|`[^`\n]*`)/)
    .map((part, index) =>
      index % 2
        ? part
        : part.replace(
            /(^|[^!\\])\[([^\]\n]+)\]\((?:<(?:file:|\/|\.{1,2}\/)[^>\n]*>|(?:file:|\/|\.{1,2}\/)[^)\s]*)\)/g,
            (_match, before: string, label: string) => `${before}\`${label}\``
          )
    )
    .join('')
}

export interface AgentText {
  id: string
  text: string
  timestamp?: number
  modelName?: string
}

export class AgentTranscript {
  readonly messages: ChatMessage[] = []
  private steps: ActivityStep[] = []
  private files: Attachment[] = []
  /** Index of the turn's latest agent message. */
  private reply: ChatMessage | null = null

  user(message: AgentText & { attachments?: Attachment[] }): void {
    this.endTurn()
    if (!message.text.trim() && !message.attachments?.length) return
    this.messages.push({
      id: message.id,
      role: 'user',
      content: message.text.trim(),
      ...(message.attachments?.length ? { attachments: message.attachments } : {}),
      ...(message.timestamp ? { timestamp: message.timestamp } : {})
    })
  }

  step(step: ActivityStep): void {
    this.steps.push(step)
  }

  /** A file the agent handed to the user, listed under the text that follows. */
  file(attachment: Attachment): void {
    this.files.push(attachment)
  }

  text(message: AgentText): void {
    const content = unlinkLocalFiles(message.text.trim())
    if (!content) return
    if (this.reply) this.reply.channel = 'commentary'
    this.reply = {
      id: message.id,
      role: 'assistant',
      content,
      channel: 'final',
      ...(message.modelName ? { modelName: message.modelName } : {}),
      ...(message.timestamp ? { timestamp: message.timestamp } : {}),
      ...(this.steps.length ? { activity: this.steps } : {}),
      ...(this.files.length ? { attachments: this.files } : {})
    }
    this.steps = []
    this.files = []
    this.messages.push(this.reply)
  }

  /** Steps after the last text of a turn stay with that text. */
  private endTurn(): void {
    if (this.reply) {
      if (this.steps.length) this.reply.activity = [...(this.reply.activity ?? []), ...this.steps]
      if (this.files.length)
        this.reply.attachments = [...(this.reply.attachments ?? []), ...this.files]
    }
    this.steps = []
    this.files = []
    this.reply = null
  }

  finish(): ChatMessage[] {
    this.endTurn()
    // Results arrive after their call, so outputs are shortened at the end.
    for (const { activity } of this.messages)
      for (const step of activity ?? []) step.output &&= step.output.slice(0, MAX_STEP_OUTPUT)
    return this.messages
  }
}
