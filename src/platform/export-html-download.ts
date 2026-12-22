/** Builds the HTML download; page and message rendering live in core/export-html-file. */
import { throwIfExportCancelled } from '../core/export-cancel'
import { conversationToHtmlFile } from '../core/export-html-file'
import { prerenderMermaidDiagrams } from '../core/mermaid-diagram'
import type { Conversation, ExportOptions } from '../core/types'

export async function buildHtmlFile(
  conversation: Conversation,
  options: ExportOptions,
  signal?: AbortSignal
): Promise<string> {
  throwIfExportCancelled(signal)
  // Mermaid sources become SVG first; the library loads only when one exists.
  const renderedDiagrams = await prerenderMermaidDiagrams(
    conversation,
    options,
    () => import('../core/mermaid-render').then(module => module.loadMermaidRenderer()),
    signal
  )
  throwIfExportCancelled(signal)
  return conversationToHtmlFile(conversation, options, { renderedDiagrams })
}
