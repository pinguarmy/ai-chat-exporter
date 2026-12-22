import type { Conversation, MessageReference, ReferenceExportMode } from './types'
import { redactActivity } from './activity'
import { redactShareText } from './share-redaction'
import { renderCitationContent } from './message-references'

/** Heuristic credential redaction, not anonymization of private prose. */
export function prepareShareCopy(
  conversation: Conversation,
  referenceMode: ReferenceExportMode = 'titles'
): Conversation {
  const redact = (text: string) => redactShareText(text).text
  const mode = referenceMode === 'off' ? 'off' : 'titles'
  const withoutLinks = (references: MessageReference[] | undefined) =>
    references?.map(reference => ({
      ...reference,
      title: redact(reference.title),
      url: undefined,
      source: reference.source ? redact(reference.source) : undefined
    }))
  const messages = conversation.messages.map((message, index) => ({
    ...message,
    id: `message-${index + 1}`,
    content: redact(renderCitationContent(message, mode)),
    activity: redactActivity(message.activity, redact),
    // The component source could hold anything the redaction does not parse.
    interactive: undefined,
    // The numbers are written into the text now; keep the Sources list numbered.
    citationSpans: message.citationSpans ? [] : undefined,
    authorName: message.authorName ? redact(message.authorName) : undefined,
    modelName: message.modelName ? redact(message.modelName) : undefined,
    // Share copies never carry provider asset references, position keys or
    // downloaded bytes.
    attachments: message.attachments?.map(
      ({
        assetRef: _ref,
        assetStatus: _status,
        assetFailure: _failure,
        inlineKey: _key,
        ...attachment
      }) => ({
        ...attachment,
        name: attachment.name ? redact(attachment.name) : undefined,
        url: ''
      })
    ),
    references: withoutLinks(message.references),
    codeBlocks: message.codeBlocks?.map(block => ({
      ...block,
      code: redact(block.code),
      language: block.language ? redact(block.language) : undefined
    })),
    referenceDiagnostics: message.referenceDiagnostics?.map(diagnostic => ({
      ...diagnostic,
      marker: '[omitted]'
    }))
  }))
  const messageIds = new Map(
    conversation.messages.map((message, index) => [message.id, messages[index].id])
  )
  const {
    rawProviderPayload: _raw,
    events: _events,
    activeBranchId: _branch,
    ...rest
  } = conversation
  return {
    ...rest,
    id: '[REDACTED]',
    title: redact(conversation.title),
    url: '',
    messages,
    modelName: conversation.modelName ? redact(conversation.modelName) : undefined,
    artifacts: conversation.artifacts?.map(artifact => ({
      ...artifact,
      title: artifact.title ? redact(artifact.title) : undefined,
      content: redact(renderCitationContent(artifact, mode)),
      references: withoutLinks(artifact.references),
      citationSpans: artifact.citationSpans ? [] : undefined,
      messageId: messageIds.get(artifact.messageId ?? ''),
      url: undefined,
      language: artifact.language ? redact(artifact.language) : undefined,
      mimeType: artifact.mimeType ? redact(artifact.mimeType) : undefined
    })),
    ...(conversation.selection
      ? {
          selection: {
            ...conversation.selection,
            selectedMessageIds: messages.map(message => message.id)
          }
        }
      : {})
  }
}
