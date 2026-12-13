/** Current Chat tab: picks the empty/pending/loaded view for the active tab. */

import type { Locale } from '../../core/i18n'
import type { ExportFormat } from '../../core/types'
import type { CurrentConversationState } from './hooks/useCurrentConversation'
import type { CurrentExportActions } from './hooks/useCurrentExport'
import type { ExportRun } from './hooks/useExportRun'
import type { PopupSettings } from './hooks/usePopupSettings'
import type { PopupStatus } from './hooks/usePopupStatus'
import { ConversationPendingState, NoChatDetectedState } from './CurrentChatEmptyStates'
import { CurrentConversationView } from './CurrentConversationView'
import {
  getBulkFolderLabel,
  getQuickExportFilename,
  getQuickExportFormatDesc
} from './popup-derived'
import { getPlatformLabel, type Translate } from './popup-utils'

export interface CurrentChatProps {
  locale: Locale
  T: Translate
  format: ExportFormat
  setFormat: (format: ExportFormat) => void
  prefs: PopupSettings
  run: ExportRun
  status: PopupStatus
  actions: CurrentExportActions
  optionsOpen: boolean
  setOptionsOpen: (open: boolean) => void
  openOptions: () => void
}

export function CurrentChatPanel({
  current,
  switchToBulk,
  ...props
}: CurrentChatProps & { current: CurrentConversationState; switchToBulk: () => void }) {
  const { locale, T, format, prefs, run, status, actions } = props
  const { platform, conversation, currentReadError, noCurrentConversation } = current
  const currentError = currentReadError || status.error
  const quickExportFilename = getQuickExportFilename(conversation, format, prefs.settings)
  const quickExportFormatDesc = getQuickExportFormatDesc(format, prefs.settings, T)
  const bulkFolderLabel = getBulkFolderLabel(prefs.settings, T)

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
          loading={run.loading}
          exportResult={status.exportResult}
          onRefresh={current.detectPlatformAndConversation}
          onOpenBulk={switchToBulk}
          onSavePageCopy={actions.savePageCopy}
        />
      ) : (
        <CurrentConversationView
          {...props}
          conversation={conversation}
          platform={platform}
          platformLabel={getPlatformLabel(platform)}
          currentError={currentError}
          quickExportFilename={quickExportFilename}
          quickExportFormatDesc={quickExportFormatDesc}
          bulkFolderLabel={bulkFolderLabel}
        />
      )}
    </div>
  )
}
