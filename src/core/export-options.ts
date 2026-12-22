import {
  mergeExtensionSettings,
  type ExportFormat,
  type ExportOptions,
  type ExtensionSettings
} from './types'

/** One settings-to-renderer mapping for interactive exports and preview. */
export function buildExportOptions(
  format: ExportFormat,
  settings?: Partial<ExtensionSettings>
): ExportOptions {
  const resolved = mergeExtensionSettings(settings)
  return {
    format,
    // An HTML file is its own bundle; the archive switch belongs to Markdown.
    archiveBundle: format !== 'html' && resolved.archiveBundle,
    includeToolTrace: resolved.includeToolTrace,
    includeRawPayload: format !== 'html' && resolved.includeRawPayload,
    safeShare: resolved.safeShare,
    includeThinking: resolved.includeThinking,
    includeSearchDetails: resolved.includeSearchDetails,
    includeMetadata: resolved.includeMetadata,
    includeMessageCount: resolved.includeMessageCount,
    includeTechnicalDetails: resolved.includeTechnicalDetails,
    includeCodeBlocks: resolved.includeCodeBlocks,
    includeImages: resolved.includeImages,
    exportArtifacts: resolved.exportArtifacts,
    includeUploadedFiles: resolved.includeUploadedFiles,
    referenceExportMode: resolved.referenceExportMode,
    filenamePattern: resolved.filenamePattern,
    pdfStyle: resolved.pdfStyle,
    pdfTextLayer: resolved.pdfTextLayer,
    assistantDisplayName: resolved.assistantDisplayName,
    showMessageTimestamps: resolved.showMessageTimestamps,
    locale: resolved.locale
  }
}
