/**
 * Popup footers: the always-visible support link and the Bulk
 * Export action bar (format, scope summary and export button).
 */

import { ExportButton } from '../ExportButton'
import { FormatSelector } from '../FormatSelector'
import { SUPPORT_URL, supportLabel } from '../../platform/support'
import type { Locale } from '../../core/i18n'
import type { ExportFormat, ExtensionSettings, OptionChangeHandler } from '../../core/types'
import type { Translate } from './popup-utils'

export function SupportFooter({ locale }: { locale: Locale }) {
  return (
    <div className="popup-footer support-footer">
      <a className="link-btn" href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">
        {supportLabel(locale)}
      </a>
    </div>
  )
}

interface BulkFooterProps {
  locale: Locale
  T: Translate
  format: ExportFormat
  setFormat: (format: ExportFormat) => void
  settings: ExtensionSettings | null
  loading: boolean
  bulkEligibleCount: number
  handleOptionChange: OptionChangeHandler
  handleBulkExport: () => void
}

export function BulkFooter({
  locale,
  T,
  format,
  setFormat,
  settings,
  loading,
  bulkEligibleCount,
  handleOptionChange,
  handleBulkExport
}: BulkFooterProps) {
  return (
    <div className="popup-footer">
      <FormatSelector
        value={format}
        onChange={setFormat}
        disabled={loading}
        archiveBundle={settings?.archiveBundle}
        onArchiveChange={value => handleOptionChange('archiveBundle', value)}
        locale={locale}
      />
      <ExportButton
        onClick={() => handleBulkExport()}
        disabled={bulkEligibleCount === 0}
        loading={loading}
        format={format}
        text={`${T('Export')} ${bulkEligibleCount} ${T('Selected')}`}
      />
    </div>
  )
}
