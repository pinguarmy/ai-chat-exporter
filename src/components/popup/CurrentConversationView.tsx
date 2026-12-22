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
  currentError,
  quickExportFilename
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
            {isTranscriptVerified(conversation) === true && (
              <>
                {' · '}
                <span
                  title={T(
                    'Source structure is verified, not authenticity or all external resources.'
                  )}
                >
                  {T('Verified source')}
                </span>
              </>
            )}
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
          >
            {T('Preview & select messages')}
          </button>
        </div>
      </div>

      <div className="flex-col gap-2">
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
        {loading
          ? (format !== 'markdown' || settings?.askForSaveLocation) && (
              <p className="text-xs text-muted mt-1">
                {T('Keep this popup open until the export finishes.')}
              </p>
            )
          : !(exportResult || success) && (
              <p className="text-xs text-muted mt-1 export-filename">
                {t('Saves as {0}', locale, quickExportFilename)}
              </p>
            )}
        {settings?.safeShare && (
          <p className="text-xs text-muted mt-1">
            {T(
              'Share copy is on. Common credentials are hidden, but review private content before sharing.'
            )}
          </p>
        )}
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
      >
        <ExportDiagnostics conversation={conversation} T={T} />
        <ExportCoverage
          conversation={conversation}
          options={buildExportOptions(format, settings ?? undefined)}
          locale={locale}
        />
      </ExportOptionsPanel>
    </>
  )
}
