import type { Conversation } from './types'
import { isTranscriptVerified } from './conversation-integrity'
import { t, type Locale } from './i18n'

/**
 * An unverified copy or a message selection is never a complete archive: it
 * carries a notice, a filename suffix, and stays out of export history.
 */
export function isPartialExport(conversation: Conversation): boolean {
  return Boolean(conversation.selection) || isTranscriptVerified(conversation) === false
}

export function partialExportNotice(
  conversation: Conversation,
  locale: Locale = 'en'
): string | null {
  if (conversation.selection)
    return t(
      'Partial export: {0} of {1} messages. This is not a complete conversation archive.',
      locale,
      conversation.messages.length,
      conversation.selection.originalMessageCount
    )
  if (isTranscriptVerified(conversation) === false)
    return t(
      'Unverified copy: contains only what the page had loaded. The provider could not confirm that this conversation is complete.',
      locale
    )
  return null
}

export function partialFilenameSuffix(conversation: Conversation): string {
  if (conversation.selection)
    return conversation.selection.mode === 'last-answer' ? '-last-answer' : '-selected'
  return isTranscriptVerified(conversation) === false ? '-unverified' : ''
}

/** Mark a conversation as an unverified page copy, whatever its parser claimed. */
export function asUnverifiedCopy(conversation: Conversation): Conversation {
  return {
    ...conversation,
    sourceCompleteness: 'unverified',
    verification: conversation.verification && {
      ...conversation.verification,
      transcript: { ...conversation.verification.transcript, verified: false }
    }
  }
}
