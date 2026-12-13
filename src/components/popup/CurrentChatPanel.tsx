/** Current Chat tab: picks the empty/pending/loaded view for the active tab. */

import type { Locale } from '../../core/i18n'
import type {
  Conversation,
  ExportFormat,
  ExtensionSettings,
  OptionChangeHandler
} from '../../core/types'
import { ConversationPendingState, NoChatDetectedState } from './CurrentChatEmptyStates'
import { CurrentConversationView } from './CurrentConversationView'
import {
  getBulkFolderLabel,
  getQuickExportFilename,
  getQuickExportFormatDesc
} from './popup-derived'
import { getPlatformLabel, type Translate } from './popup-utils'

interface CurrentChatPanelProps {
  platform: string | null
  conversation: Conversation | null
  currentReadError: string | null
  error: string | null
  noCurrentConversation: boolean
  locale: Locale
  T: Translate
  settings: ExtensionSettings | null
  format: ExportFormat
  setFormat: (format: ExportFormat) => void
  loading: boolean
  stoppingExport: boolean
  exportNotice: string | null
  exportResult: string | null
  success: string | null
  optionsOpen: boolean
  setOptionsOpen: (open: boolean) => void
  settingsDirty: boolean
  setError: (error: string | null) => void
  handleOptionChange: OptionChangeHandler
  saveExportDefaults: () => void
  resetExportDefaults: () => void
  handleExport: () => void
  savePageCopy: () => void
  stopActiveExport: () => void
  openDownloadFolder: () => void
  openOptions: () => void
  detectPlatformAndConversation: () => void
  switchToBulk: () => void
}

export function CurrentChatPanel({
  platform,
  conversation,
  currentReadError,
  error,
  noCurrentConversation,
  locale,
  T,
  settings,
  format,
  detectPlatformAndConversation,
  switchToBulk,
  savePageCopy,
  ...view
}: CurrentChatPanelProps) {
  const platformLabel = getPlatformLabel(platform)
  const currentError = currentReadError || error
  const quickExportFilename = getQuickExportFilename(conversation, format, settings)
  const quickExportFormatDesc = getQuickExportFormatDesc(format, settings, T)
  const bulkFolderLabel = getBulkFolderLabel(settings, T)

  return (
    <div className="tab-content">
      {!platform ? (
        <NoChatDetectedState locale={locale} T={T} />
      ) : !conversation ? (
        <ConversationPendingState
          currentError={currentError}
          noCurrentConversation={noCurrentConversation}
          locale={locale}
          T={T}
          loading={view.loading}
          exportResult={view.exportResult}
          onRefresh={detectPlatformAndConversation}
          onOpenBulk={switchToBulk}
          onSavePageCopy={savePageCopy}
        />
      ) : (
        <CurrentConversationView
          {...view}
          conversation={conversation}
          platform={platform}
          platformLabel={platformLabel}
          locale={locale}
          T={T}
          settings={settings}
          format={format}
          currentError={currentError}
          quickExportFilename={quickExportFilename}
          quickExportFormatDesc={quickExportFormatDesc}
          bulkFolderLabel={bulkFolderLabel}
        />
      )}
    </div>
  )
}
