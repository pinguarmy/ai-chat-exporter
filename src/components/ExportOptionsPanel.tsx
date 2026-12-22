/**
 * ExportOptionsPanel Component
 * Collapsible advanced export options shared by the popup's Current Chat and
 * Bulk Export tabs.
 */

import type { MessageKey } from '../core/i18n'
import { useId, type ReactNode } from 'react'
import { FilenameEditor } from './FilenameEditor'
import { InfoTooltip } from './InfoTooltip'
import { Toggle } from './Toggle'
import { Section } from './Section'
import type {
  Conversation,
  ExportFormat,
  ExtensionSettings,
  OptionChangeHandler
} from '../core/types'

const ChevronIcon = ({ direction }: { direction: 'up' | 'down' }) => (
  <svg
    width="12"
    height="12"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{
      transform: direction === 'up' ? 'rotate(180deg)' : 'none',
      transition: 'transform 200ms cubic-bezier(0.4, 0, 0.2, 1)'
    }}
  >
    <polyline points="6 9 12 15 18 9"></polyline>
  </svg>
)

interface ExportOptionsPanelProps {
  settingsDirty?: boolean
  onSaveDefaults?: () => void
  onResetDefaults?: () => void
  open: boolean
  onToggle: () => void
  settings: ExtensionSettings | null
  conversation: Conversation | null
  format: ExportFormat
  loading: boolean
  onOptionChange: OptionChangeHandler
  T: (key: MessageKey) => string
  /** Shown below the options, e.g. what the current export covers. */
  children?: ReactNode
}

/**
 * Collapsible "Advanced Export Options" panel: filename pattern, content
 * toggles, PDF-only settings, and structure options.
 */
export function ExportOptionsPanel({
  open,
  settingsDirty,
  onSaveDefaults,
  onResetDefaults,
  onToggle,
  settings,
  conversation,
  format,
  loading,
  onOptionChange,
  T,
  children
}: ExportOptionsPanelProps) {
  const panelId = useId()
  return (
    <div className="flex-col">
      <button
        type="button"
        className="options-toggle-btn"
        onClick={onToggle}
        aria-expanded={open}
        aria-controls={panelId}
      >
        <span>{T('Advanced Export Options')}</span>
        <ChevronIcon direction={open ? 'up' : 'down'} />
      </button>

      <div id={panelId} hidden={!open} className={`options-panel-container ${open ? 'open' : ''}`}>
        <div className="flex-col gap-3 mt-2 pb-2">
          {settingsDirty && (
            <div className="flex gap-2">
              <button
                type="button"
                className="btn btn-outline btn-compact"
                disabled={loading}
                onClick={onSaveDefaults}
              >
                {T('Save as defaults')}
              </button>
              <button
                type="button"
                className="btn btn-outline btn-compact"
                disabled={loading}
                onClick={onResetDefaults}
              >
                {T('Reset to defaults')}
              </button>
            </div>
          )}
          <FilenameEditor
            value={settings?.filenamePattern || '{date}-{title}'}
            onChange={pattern => {
              if (settings) {
                onOptionChange('filenamePattern', pattern)
              }
            }}
            conversation={conversation}
            disabled={loading}
            locale={settings?.locale ?? 'en'}
          />

          <Section title={T('Export Content')}>
            <Toggle
              label={T('Message Timestamps')}
              checked={settings?.showMessageTimestamps ?? true}
              onChange={val => onOptionChange('showMessageTimestamps', val)}
              disabled={loading}
            />
            <Toggle
              label={T('Conversation Details')}
              description={T(
                'Show platform, model, date, and a link to the original chat under the title'
              )}
              checked={settings?.includeMetadata ?? true}
              onChange={val => onOptionChange('includeMetadata', val)}
              disabled={loading}
            />
            <Toggle
              label={T('Message Count')}
              checked={
                (settings?.includeMetadata ?? true) && (settings?.includeMessageCount ?? false)
              }
              onChange={val => onOptionChange('includeMessageCount', val)}
              disabled={loading || !(settings?.includeMetadata ?? true)}
              className="toggle-nested"
            />
            <Toggle
              label={T('Technical Details')}
              description={T(
                'Add transcript source, verification, and timestamp coverage for archiving'
              )}
              checked={
                (settings?.includeMetadata ?? true) && (settings?.includeTechnicalDetails ?? false)
              }
              onChange={val => onOptionChange('includeTechnicalDetails', val)}
              disabled={loading || !(settings?.includeMetadata ?? true)}
              className="toggle-nested"
            />
            <Toggle
              label={T('Include Code Blocks')}
              checked={settings?.includeCodeBlocks ?? true}
              onChange={val => onOptionChange('includeCodeBlocks', val)}
              disabled={loading}
            />
            <Toggle
              label={T('Include Images')}
              checked={settings?.includeImages ?? true}
              onChange={val => onOptionChange('includeImages', val)}
              disabled={loading}
            />
            <Toggle
              label={T('Include Uploaded Files')}
              description={T('Preserve references to files you uploaded to chat')}
              checked={settings?.includeUploadedFiles ?? true}
              onChange={val => onOptionChange('includeUploadedFiles', val)}
              disabled={loading}
            />
            <Toggle
              label={T('Export Artifacts')}
              description={T('Isolate code artifacts and documents')}
              checked={settings?.exportArtifacts ?? true}
              onChange={val => onOptionChange('exportArtifacts', val)}
              disabled={loading}
            />
            <div className="options-row">
              <div className="option-label">
                {T('Source References')}
                <InfoTooltip text={T('Control citation titles and private connector links')} />
              </div>
              <select
                className="select"
                value={settings?.referenceExportMode ?? 'safe-links'}
                onChange={e =>
                  onOptionChange(
                    'referenceExportMode',
                    e.target.value as ExtensionSettings['referenceExportMode']
                  )
                }
                disabled={loading}
                aria-label={T('Source References')}
              >
                <option value="off">{T('Do not export references')}</option>
                <option value="titles">{T('Titles only')}</option>
                <option value="safe-links">{T('Public links (recommended)')}</option>
                <option value="all-links">{T('All sanitized links')}</option>
              </select>
            </div>
            <Toggle
              label={T('Include thinking process')}
              description={T(
                'Adds the thinking the provider shows for each answer. HTML files keep it folded.'
              )}
              checked={settings?.includeThinking ?? false}
              onChange={val => onOptionChange('includeThinking', val)}
              disabled={loading}
            />
            <Toggle
              label={T('Include search details')}
              description={T(
                'Adds what the assistant searched for, the pages it found or opened, and the code it ran.'
              )}
              checked={settings?.includeSearchDetails ?? false}
              onChange={val => onOptionChange('includeSearchDetails', val)}
              disabled={loading}
            />
            {/* Share redaction applies to every format (Markdown body, PDF/HTML
                output, and download filenames), so the switch must stay
                reachable no matter which format or bundle mode is selected. */}
            <Toggle
              label={T('Create share copy')}
              description={T('Redacts common credentials. Review private content before sharing.')}
              checked={settings?.safeShare ?? false}
              onChange={val => onOptionChange('safeShare', val)}
              disabled={loading}
            />
          </Section>

          {format === 'pdf' && (
            <Section title={T('PDF')}>
              <div className="options-row">
                <div className="option-label">{T('PDF Appearance')}</div>
                <select
                  className="select"
                  value={settings?.pdfStyle ?? 'minimal'}
                  onChange={e =>
                    onOptionChange('pdfStyle', e.target.value as ExtensionSettings['pdfStyle'])
                  }
                  disabled={loading}
                  aria-label={T('PDF Appearance')}
                >
                  <option value="minimal">{T('Minimal centered (recommended)')}</option>
                  <option value="classic">{T('Classic conversation cards')}</option>
                </select>
              </div>
              <div className="options-row">
                <div className="option-label">{T('Assistant Label')}</div>
                <input
                  className="input"
                  value={settings?.assistantDisplayName ?? ''}
                  onChange={e => onOptionChange('assistantDisplayName', e.target.value)}
                  placeholder={T('Auto (provider/model)')}
                  aria-label={T('Assistant Label')}
                  disabled={loading}
                />
              </div>
              <Toggle
                label={T('Searchable Text')}
                checked={settings?.pdfTextLayer ?? true}
                onChange={val => onOptionChange('pdfTextLayer', val)}
                disabled={loading}
              />
            </Section>
          )}

          {format === 'markdown' && settings?.archiveBundle && (
            <Section title={T('Archive bundle')}>
              <Toggle
                label={T('Include tool trace')}
                description={T(
                  'Tool arguments and results may contain private data. Only provider-exposed events are available.'
                )}
                checked={settings?.includeToolTrace ?? false}
                onChange={val => onOptionChange('includeToolTrace', val)}
                disabled={loading}
              />
              <Toggle
                label={T('Include raw provider data')}
                description={T(
                  'Packs the original platform response (gzip) into the archive for long-term preservation or re-parsing. Larger file; stays only in your download.'
                )}
                checked={settings?.includeRawPayload ?? false}
                onChange={val => onOptionChange('includeRawPayload', val)}
                disabled={loading}
              />
            </Section>
          )}
          {children}
        </div>
      </div>
    </div>
  )
}
