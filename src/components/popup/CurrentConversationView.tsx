/**
 * Current Chat tab body once a conversation is loaded: summary, quick export
 * controls, status messages, export button and per-export options.
 */

import { Pill } from '../Pill'
import { ExportButton } from '../ExportButton'
import { FormatSelector } from '../FormatSelector'
import { ExportDiagnostics } from '../ExportDiagnostics'
import { ExportCoverage } from '../ExportCoverage'
import { ExportOptionsPanel } from '../ExportOptionsPanel'
import { localizeProviderError } from '../../providers/provider-errors'
import { buildExportOptions } from '../../core/export-options'
import { isConversationExportable, isTranscriptVerified } from '../../core/conversation-integrity'
import { storePreviewConversation } from '../../platform/preview-handoff'
import { t } from '../../core/i18n'
import type { Conversation } from '../../core/types'
import { AiIcon } from './popup-icons'
import { estimateSize } from './popup-utils'
import { UNVERIFIED_COPY_HINT } from './CurrentChatEmptyStates'
import type { CurrentChatProps } from './CurrentChatPanel'

interface CurrentConversationViewProps extends CurrentChatProps {
  conversation: Conversation
  platform: string
  platformLabel: string | null
  currentError: string | null
  quickExportFilename: string
  quickExportFormatDesc: string
  bulkFolderLabel: string
}

export function CurrentConversationView({
  conversation,
  platform,
  platformLabel,
  locale,
  T,
  format,
  setFormat,
  prefs,
  run,
  status,
  actions,
  optionsOpen,
  setOptionsOpen,
  openOptions,
  currentError,
  quickExportFilename,
  quickExportFormatDesc,
  bulkFolderLabel
}: CurrentConversationViewProps) {
  const { settings, settingsDirty, handleOptionChange, saveExportDefaults, resetExportDefaults } =
    prefs
  const { loading, stoppingExport, stopActiveExport } = run
  const { exportNotice, exportResult, success, setError } = status
  const { handleExport, openDownloadFolder } = actions
  const verified = isConversationExportable(conversation)
  return (
    <>
      <div className="conversation-info">
        <div className="conversation-info-header">
          <Pill label={platformLabel || ''} platform={platform} icon={<AiIcon />} />
        </div>
        <h2>{conversation.title || T('Untitled Conversation')}</h2>
        <div className="preview-summary">
          <span>
            {t('{0} messages', locale, conversation.messages.length)} ·{' '}
            {estimateSize(conversation, settings)}
            {isTranscriptVerified(conversation) === true ? ` · ${T('Verified source')}` : ''}
          </span>
          <button
            type="button"
            className="link-btn"
            onClick={async () => {
              try {
                await storePreviewConversation({
                  ...conversation,
                  previewSettings: settings || undefined
                })
                await chrome.tabs.create({
                  url:
                    chrome.runtime.getURL('tabs/preview.html') +
                    `?id=${encodeURIComponent(conversation.id)}`
                })
              } catch {
                setError(T('Preview is unavailable right now.'))
              }
            }}
            title={T('Preview lets you select messages or save only the last answer.')}
          >
            {T('Preview & select messages')}
          </button>
        </div>
      </div>

      <div className="flex-col gap-2">
        <span className="section-label">{T('Quick Export')}</span>
        <ExportDiagnostics conversation={conversation} T={T} />
        <FormatSelector
          value={format}
          onChange={setFormat}
          disabled={loading}
          archiveBundle={verified && settings?.archiveBundle}
          onArchiveChange={
            verified ? value => handleOptionChange('archiveBundle', value) : undefined
          }
          locale={locale}
        />
        <p className="text-xs text-muted format-purpose">
          {T(
            format === 'pdf'
              ? 'PDF for reading or printing.'
              : format === 'html'
                ? 'HTML for reading in a browser, with working charts, buttons and canvases.'
                : verified && settings?.archiveBundle
                  ? 'ZIP contains Markdown, a manifest and captured inline files. External files are not downloaded.'
                  : 'Markdown for editing in a notes app.'
          )}
        </p>
      </div>

      {!verified && (
        <p className="message notice" role="note">
          {T('This chat could not be verified as complete.')} {T(UNVERIFIED_COPY_HINT)}
        </p>
      )}
      {currentError && (
        <div className="message error" role="alert">
          {localizeProviderError(currentError, locale)}
        </div>
      )}
      {exportNotice && (
        <div className="message notice" role="status">
          {exportNotice}
        </div>
      )}
      {(exportResult || success) && (
        <div className="message success" role="status">
          <span style={{ overflowWrap: 'anywhere' }}>
            {exportResult ? T('Exported: {0}', exportResult) : success}
          </span>
          <button
            type="button"
            className="link-btn open-downloads-link"
            onClick={openDownloadFolder}
          >
            {T('Open download folder')}
          </button>
        </div>
      )}

      <div className="mt-1">
        <ExportButton
          onClick={handleExport}
          disabled={!conversation}
          loading={loading}
          format={format}
          text={verified ? undefined : T('Save unverified copy')}
          isSuccess={!!(exportResult || success)}
          locale={locale}
          archiveBundle={verified && settings?.archiveBundle}
        />
        {loading && (
          <button
            type="button"
            className="btn btn-outline export-stop-btn"
            onClick={stopActiveExport}
            disabled={stoppingExport}
          >
            {stoppingExport ? T('Stopping…') : T('Stop Export')}
          </button>
        )}
        <p className="text-xs text-muted mt-1" style={{ overflowWrap: 'anywhere' }}>
          {T('Will download: {0} ({1})', quickExportFilename, quickExportFormatDesc)}
        </p>
        <p className="text-xs text-muted mt-1 export-destination">
          {t(
            'Saved to: {0}',
            locale,
            settings?.askForSaveLocation ? T('Choose a location when saving') : bulkFolderLabel
          )}{' '}
          <button type="button" className="link-btn" onClick={openOptions}>
            {T('Change in Settings')}
          </button>
        </p>
        {(format !== 'markdown' || settings?.askForSaveLocation) && (
          <p className="text-xs text-muted mt-1">
            {T('Keep this popup open until the export finishes.')}
          </p>
        )}
        {settings?.safeShare && (
          <p className="text-xs text-muted mt-1">
            {T(
              'Share copy is on. Common credentials are hidden, but review private content before sharing.'
            )}
          </p>
        )}
        {verified && (
          <p className="text-xs text-muted mt-1">
            {T('Source structure is verified, not authenticity or all external resources.')}
          </p>
        )}
        {/* Real coverage of what this export includes (messages,
            citations, attachments, artifacts) — distinct from source
            structure verification. Provided by the shared component. */}
        <ExportCoverage
          conversation={conversation}
          options={buildExportOptions(format, settings ?? undefined)}
          locale={locale}
        />
      </div>

      <ExportOptionsPanel
        open={optionsOpen}
        onToggle={() => setOptionsOpen(!optionsOpen)}
        settings={settings}
        conversation={conversation}
        format={format}
        loading={loading}
        onOptionChange={handleOptionChange}
        settingsDirty={settingsDirty}
        onSaveDefaults={saveExportDefaults}
        onResetDefaults={resetExportDefaults}
        T={T}
      />
    </>
  )
}
