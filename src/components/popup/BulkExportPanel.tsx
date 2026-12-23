/**
 * Bulk Export tab: history summary, quick-selection rules, progress, the
 * conversation list, options and run results.
 */

import { ConversationList } from '../ConversationList'
import { ExportOptionsPanel } from '../ExportOptionsPanel'
import { Pill } from '../Pill'
import { localizeProviderError } from '../../providers/provider-errors'
import { t, type Locale } from '../../core/i18n'
import type { Conversation, ExportFormat } from '../../core/types'
import type { BulkExport } from './hooks/useBulkExport'
import type { BulkSelectionRules } from './hooks/useBulkSelectionRules'
import type { ConversationListState } from './hooks/useConversationList'
import type { ExportRun } from './hooks/useExportRun'
import type { PopupSettings } from './hooks/usePopupSettings'
import type { PopupStatus } from './hooks/usePopupStatus'
import { BulkProgressBar } from './BulkProgressBar'
import { BulkResultsPanel } from './BulkResultsPanel'
import { BulkSelectionPanel } from './BulkSelectionPanel'
import { getHistoryState } from './popup-derived'
import { AiIcon, RefreshIcon } from './popup-icons'
import { getPlatformLabel, type Translate } from './popup-utils'

interface BulkExportPanelProps {
  platform: string | null
  conversation: Conversation | null
  locale: Locale
  T: Translate
  format: ExportFormat
  prefs: PopupSettings
  list: ConversationListState
  rules: BulkSelectionRules
  bulk: BulkExport
  run: ExportRun
  status: PopupStatus
  skippedCount: number
  optionsOpen: boolean
  setOptionsOpen: (open: boolean) => void
}

export function BulkExportPanel({
  platform,
  conversation,
  locale,
  T,
  format,
  prefs,
  list,
  rules,
  bulk,
  run,
  status,
  skippedCount,
  optionsOpen: bulkOptionsOpen,
  setOptionsOpen: setBulkOptionsOpen
}: BulkExportPanelProps) {
  const { settings, settingsDirty, handleOptionChange, saveExportDefaults, resetExportDefaults } =
    prefs
  const {
    conversationList,
    conversationListMeta,
    conversationListNotice,
    bulkLoading,
    selectedIds,
    fetchConversationList
  } = list
  const {
    filteredConversations,
    searchQuery,
    setSearchQuery,
    bulkFromDate,
    setBulkFromDate,
    bulkToDate,
    setBulkToDate,
    bulkSelectionLimit,
    setBulkSelectionLimit,
    bulkDateRangeInvalid,
    applyBulkSelection,
    handleSelect,
    handleToggleVisible,
    handleDeselectVisible
  } = rules
  const { bulkProgress, bulkFailedItems, handleBulkExport, handleRetryFailed } = bulk
  const { loading, stoppingExport, stopActiveExport } = run
  const { exportNotice, error, success } = status
  const platformLabel = getPlatformLabel(platform)
  const historyState = getHistoryState({
    bulkLoading,
    conversationListNotice,
    conversationListMeta,
    platform,
    platformLabel,
    locale,
    T
  })

  return (
    <div className="tab-content" style={{ gap: '10px' }}>
      <div className="flex justify-between items-center">
        <Pill
          label={platformLabel || T('Unknown')}
          platform={platform || 'unknown'}
          icon={<AiIcon />}
        />
        <button
          type="button"
          className="btn btn-outline btn-compact flex items-center gap-1"
          onClick={fetchConversationList}
          disabled={loading || bulkLoading}
          title={T('Refresh conversation list')}
          aria-label={T('Refresh conversation list')}
        >
          <RefreshIcon />
          <span className="text-xs font-bold">{T('Refresh')}</span>
        </button>
      </div>

      <div className="bulk-history-summary" aria-live="polite">
        <span className="text-xs text-muted">
          {bulkLoading
            ? platform === 'gemini'
              ? T('Loading full Gemini history…')
              : T('Loading conversations...')
            : `${conversationList.length} ${T('conversations found')}`}
        </span>
        {historyState?.warning && (
          <p className="bulk-history-state bulk-history-state-warning" role="status">
            {historyState.message}
          </p>
        )}
      </div>

      {platform === 'google-ai-mode' && (
        <p className="message notice" role="note">
          {T(
            'AI Mode chats open one after another in this tab and are saved as unverified copies. Keep this popup open and leave the tab alone until the export finishes.'
          )}
        </p>
      )}

      <BulkSelectionPanel
        locale={locale}
        T={T}
        settings={settings}
        loading={loading}
        bulkLoading={bulkLoading}
        hasVisibleConversations={filteredConversations.length > 0}
        bulkFromDate={bulkFromDate}
        setBulkFromDate={setBulkFromDate}
        bulkToDate={bulkToDate}
        setBulkToDate={setBulkToDate}
        bulkSelectionLimit={bulkSelectionLimit}
        setBulkSelectionLimit={setBulkSelectionLimit}
        bulkDateRangeInvalid={bulkDateRangeInvalid}
        applyBulkSelection={applyBulkSelection}
        handleOptionChange={handleOptionChange}
      />

      {(bulkProgress.status === 'fetching' ||
        bulkProgress.status === 'exporting' ||
        bulkProgress.status === 'waiting') && (
        <BulkProgressBar
          bulkProgress={bulkProgress}
          stoppingExport={stoppingExport}
          T={T}
          stopActiveExport={stopActiveExport}
        />
      )}

      {skippedCount > 0 && (
        <p className="text-xs text-muted" role="status">
          {t(
            'Selected {0} · Will export {1} · Skip {2}',
            locale,
            selectedIds.length,
            selectedIds.length - skippedCount,
            skippedCount
          )}
        </p>
      )}
      <ConversationList
        conversations={filteredConversations}
        totalCount={conversationList.length}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        selectedIds={selectedIds}
        onSelect={handleSelect}
        onSelectAll={handleToggleVisible}
        onDeselectAll={handleDeselectVisible}
        onExport={() => handleBulkExport()}
        loading={loading}
        bulkLoading={bulkLoading}
        T={T}
      />

      {loading && (format !== 'markdown' || settings?.askForSaveLocation) && (
        <p className="text-xs text-muted">{T('Keep this popup open until the export finishes.')}</p>
      )}
      <ExportOptionsPanel
        open={bulkOptionsOpen}
        onToggle={() => setBulkOptionsOpen(!bulkOptionsOpen)}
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

      {bulkProgress.total > 0 &&
        bulkProgress.status !== 'exporting' &&
        bulkProgress.status !== 'fetching' &&
        bulkProgress.status !== 'waiting' && (
          <BulkResultsPanel
            bulkProgress={bulkProgress}
            bulkFailedItems={bulkFailedItems}
            conversationList={conversationList}
            loading={loading}
            bulkLoading={bulkLoading}
            locale={locale}
            T={T}
            handleRetryFailed={handleRetryFailed}
          />
        )}

      {exportNotice && (
        <div className="message notice" role="status">
          {exportNotice}
        </div>
      )}
      {error && (
        <div className="message error" role="alert">
          {localizeProviderError(error, locale)}
        </div>
      )}
      {success && (
        <div className="message success" role="alert">
          {success}
        </div>
      )}
    </div>
  )
}
