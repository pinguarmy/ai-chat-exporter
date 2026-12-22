import type { ExportFormat } from '../core/types'
import { t, type Locale, type MessageKey } from '../core/i18n'

interface FormatSelectorProps {
  value: ExportFormat
  onChange: (format: ExportFormat) => void
  archiveBundle?: boolean
  onArchiveChange?: (enabled: boolean) => void
  locale?: Locale
  disabled?: boolean
}

/** User jobs map directly to the existing format and archive settings. */
export function FormatSelector({
  value,
  onChange,
  archiveBundle = false,
  onArchiveChange,
  locale = 'en',
  disabled = false
}: FormatSelectorProps) {
  const selected = value !== 'markdown' ? value : archiveBundle ? 'zip' : 'markdown'
  const choices: Array<{ id: string; label: MessageKey }> = [
    { id: 'markdown', label: 'Editable Markdown' },
    { id: 'html', label: 'Interactive HTML' },
    { id: 'pdf', label: 'Reading PDF' },
    ...(onArchiveChange ? [{ id: 'zip', label: 'Archive ZIP' as const }] : [])
  ]
  return (
    <div className="format-selector" role="group" aria-label={t('Format:', locale)}>
      {choices.map(choice => (
        <button
          key={choice.id}
          type="button"
          className={`format-btn ${selected === choice.id ? 'active' : ''}`}
          onClick={() => {
            onArchiveChange?.(choice.id === 'zip')
            onChange(choice.id === 'zip' ? 'markdown' : (choice.id as ExportFormat))
          }}
          disabled={disabled}
          aria-pressed={selected === choice.id}
        >
          {t(choice.label, locale)}
        </button>
      ))}
    </div>
  )
}
