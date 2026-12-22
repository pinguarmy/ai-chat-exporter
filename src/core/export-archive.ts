import { renderableMessageReferences } from './message-references'
import { zipSync, gzipSync, strToU8 } from 'fflate'
import type { Conversation, ExportOptions } from './types'
import { conversationToMarkdown } from './export-markdown'
import { transcriptMetadata } from './transcript-metadata'
import { sanitizeFilename } from './filename'
import { redactShareText } from './share-redaction'
import { artifactFileExtension } from './artifact-files'
import {
  archiveAssetCoverage,
  conversationWithoutDownloadedBytes,
  extractArchiveImageAssets
} from './export-image-assets'
export { redactShareText } from './share-redaction'

export type ExportDiagnosticCode =
  | 'unresolved_references'
  | 'missing_message_timestamps'
  | 'duplicate_message_ids'
  | 'tool_calls_without_observed_result'
  | 'external_assets_not_embedded'
  | 'images_not_embedded'

export interface ExportDiagnostic {
  code: ExportDiagnosticCode
  count: number
  /** Fixed reason codes and how often each occurred. */
  reasons?: Record<string, number>
}
export function diagnoseExport(conversation: Conversation): ExportDiagnostic[] {
  const result: ExportDiagnostic[] = []
  const add = (code: ExportDiagnosticCode, count: number) => {
    if (count) result.push({ code, count })
  }
  add(
    'unresolved_references',
    conversation.messages.reduce((n, m) => n + (m.referenceDiagnostics?.length || 0), 0)
  )
  add(
    'missing_message_timestamps',
    conversation.messages.filter(m => !Number.isFinite(m.timestamp)).length
  )
  add(
    'duplicate_message_ids',
    conversation.messages.length - new Set(conversation.messages.map(m => m.id)).size
  )
  const events = conversation.events || []
  add(
    'tool_calls_without_observed_result',
    events.filter(
      e =>
        e.kind === 'tool_call' &&
        !events.some(
          r =>
            r.kind === 'tool_result' && (r.parentId === e.id || (e.callId && r.callId === e.callId))
        )
    ).length
  )
  const attachments = conversation.messages.flatMap(m => m.attachments || [])
  // Downloaded bytes (data: or the archive's own assets/ path) are embedded.
  add(
    'external_assets_not_embedded',
    attachments.filter(a => Boolean(a.url) && !/^(?:data:|assets\/)/i.test(a.url)).length
  )
  const missing = attachments.filter(a => a.type === 'image' && !a.url)
  const reasons: Record<string, number> = {}
  for (const { assetFailure } of missing)
    if (assetFailure) reasons[assetFailure] = (reasons[assetFailure] ?? 0) + 1
  if (missing.length)
    result.push({
      code: 'images_not_embedded',
      count: missing.length,
      ...(Object.keys(reasons).length ? { reasons } : {})
    })
  return result
}

export async function sha256(bytes: Uint8Array): Promise<string> {
  const hash = await crypto.subtle.digest('SHA-256', bytes as unknown as BufferSource)
  return [...new Uint8Array(hash)].map(b => b.toString(16).padStart(2, '0')).join('')
}
export async function buildArchive(
  conversation: Conversation,
  options: ExportOptions,
  exporterVersion: string,
  exportedAt = Date.now(),
  // Extension pages pass the DOMPurify-backed sanitizer; the background worker
  // has no DOM and passes none, so its archives keep diagrams as fences only.
  deps: { sanitizeSvg?: (source: string) => string | null } = {}
) {
  const sanitizeSvg = deps.sanitizeSvg ?? (() => null)
  if (conversation.selection)
    throw new Error('Selected messages cannot be exported as complete archives')
  // Downloaded images become assets/image-N files; share copies never carry them.
  const imageAssets =
    options.safeShare || options.includeImages === false
      ? { conversation: conversationWithoutDownloadedBytes(conversation), files: {} }
      : extractArchiveImageAssets(conversation)
  conversation = imageAssets.conversation
  const files: Record<string, Uint8Array> = {}
  let redactions = 0
  const put = (name: string, text: string) => {
    const processed = options.safeShare ? redactShareText(text) : { text, replacements: 0 }
    redactions += processed.replacements
    files[name] = strToU8(processed.text)
  }
  // Diagrams are written only after sanitization. Without a sanitizer (the
  // background worker) the Markdown keeps the ```svg fences, no file or link.
  let diagramCount = 0
  const writeDiagramAsset = (source: string): string | null => {
    const svg = sanitizeSvg(source)
    if (!svg) return null
    const path = `assets/diagram-${++diagramCount}.svg`
    put(path, svg)
    return path
  }
  put(
    'conversation.md',
    conversationToMarkdown(
      conversation,
      {
        ...options,
        archiveBundle: true,
        exportedAt,
        referenceExportMode:
          options.safeShare && options.referenceExportMode !== 'off'
            ? 'titles'
            : options.referenceExportMode
      },
      writeDiagramAsset
    )
  )
  // Tool payloads can contain private arguments/results. Opt in separately from bundling.
  const events = options.includeToolTrace ? conversation.events || [] : []
  const transformJson = (value: unknown): unknown => {
    if (typeof value === 'string' && options.safeShare) {
      const r = redactShareText(value)
      redactions += r.replacements
      return r.text
    }
    if (Array.isArray(value)) return value.map(transformJson)
    if (value && typeof value === 'object')
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, transformJson(v)]))
    return value
  }
  files['references.json'] = strToU8(
    JSON.stringify(
      transformJson(
        conversation.messages.map(message => ({
          message_id: options.safeShare ? undefined : message.id,
          references: renderableMessageReferences(
            message.references,
            options.safeShare && options.referenceExportMode !== 'off'
              ? 'titles'
              : options.referenceExportMode
          ),
          diagnostics: message.referenceDiagnostics?.map(d =>
            options.safeShare ? { code: d.code } : d
          )
        }))
      ),
      null,
      2
    )
  )
  files['trace.json'] = strToU8(
    JSON.stringify(
      transformJson({
        schema_version: 2,
        coverage: conversation.traceCoverage || 'unavailable',
        included: Boolean(options.includeToolTrace),
        events
      }),
      null,
      2
    )
  )
  if (options.exportArtifacts)
    for (const [i, artifact] of (conversation.artifacts || []).entries()) {
      if (!artifact.content || (artifact.uploaded && options.includeUploadedFiles === false))
        continue
      if (artifact.type === 'code' && !options.includeCodeBlocks) continue
      const title = options.safeShare
        ? redactShareText(artifact.title || 'artifact')
        : { text: artifact.title || 'artifact', replacements: 0 }
      redactions += title.replacements
      let extension = artifactFileExtension(artifact)
      let content = artifact.content
      if (extension === 'svg') {
        // Never write unsanitized SVG as an .svg file; keep the source as text.
        const svg = sanitizeSvg(artifact.content)
        if (svg) content = svg
        else extension = 'txt'
      }
      put(`assets/${i + 1}-${sanitizeFilename(title.text) || 'artifact'}.${extension}`, content)
    }
  Object.assign(files, imageAssets.files)
  let rawProviderPayloadStatus: 'included' | 'not-collected' | 'excluded-from-share-copy' =
    'not-collected'
  if (options.includeRawPayload) {
    if (options.safeShare) {
      rawProviderPayloadStatus = 'excluded-from-share-copy'
    } else if (conversation.rawProviderPayload && conversation.rawProviderPayload.trim()) {
      rawProviderPayloadStatus = 'included'
      files['raw-provider.json.gz'] = gzipSync(strToU8(conversation.rawProviderPayload))
    }
  }
  const hashes = await Promise.all(
    Object.entries(files).map(async ([path, data]) => ({
      path,
      bytes: data.length,
      sha256: await sha256(data)
    }))
  )
  const metadata = transcriptMetadata(conversation, exportedAt)
  if (options.safeShare)
    metadata.models_observed = metadata.models_observed.map(model => transformJson(model) as string)
  const manifest = {
    schema_version: 2,
    exporter_version: exporterVersion,
    conversation_id: options.safeShare ? undefined : conversation.id,
    provider: conversation.platform,
    branch: options.safeShare ? undefined : conversation.activeBranchId,
    ...metadata,
    visible_message_count: conversation.messages.length,
    observed_tool_event_count: conversation.events?.length || 0,
    structure_validation: conversation.verification?.transcript || {
      verified: conversation.sourceCompleteness === 'verified'
    },
    authenticity_validation: 'unavailable',
    trace_coverage: conversation.traceCoverage || 'unavailable',
    assets_coverage: archiveAssetCoverage(
      conversation,
      Object.keys(imageAssets.files).length,
      options.includeImages !== false
    ),
    raw_provider_payload: rawProviderPayloadStatus,
    share_copy: Boolean(options.safeShare),
    redaction_count: redactions,
    share_limitations: options.safeShare
      ? 'Heuristic credential redaction; review names, private content and unrecognized secrets before sharing; raw provider payload is excluded from share copies.'
      : undefined,
    diagnostics: diagnoseExport(conversation),
    files: hashes
  }
  files['manifest.json'] = strToU8(JSON.stringify(manifest, null, 2))
  // `os: 3` (Unix) with ordinary file permissions: fflate defaults to MS-DOS,
  // and Info-ZIP `unzip` then re-decodes even UTF-8-flagged names (such as
  // "assets/日本語.txt") through the legacy OEM code page, producing mojibake.
  return { bytes: zipSync(files, { os: 3, attrs: (0o100644 << 16) >>> 0 }), manifest }
}
