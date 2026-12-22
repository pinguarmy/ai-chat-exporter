import type { MessageKey } from '../../core/i18n'
/**
 * Card 2: what an export contains (content, PDF layout, structure).
 */

import { InfoTooltip } from '../InfoTooltip'
import { Toggle } from '../Toggle'
import { Section } from '../Section'
import type { ExtensionSettings } from '../../core/types'

interface ContentCardProps {
  settings: ExtensionSettings
  T: (key: MessageKey) => string
  updateSetting: <K extends keyof ExtensionSettings>(key: K, value: ExtensionSettings[K]) => void
}

export function ContentCard({ settings, T, updateSetting }: ContentCardProps) {
  return (
    <div className="options-card content-card">
      <div className="options-card-header">
        <h2>{T('Export Content Configuration')}</h2>
      </div>

      <Section title={T('Export Content')} className="mb-2">
        <Toggle
          label={T('Message Timestamps')}
          checked={settings.showMessageTimestamps ?? true}
          onChange={val => updateSetting('showMessageTimestamps', val)}
        />
        <Toggle
          label={T('Conversation Details')}
          description={T(
            'Show platform, model, date, and a link to the original chat under the title'
          )}
          checked={settings.includeMetadata}
          onChange={val => updateSetting('includeMetadata', val)}
        />
        <Toggle
          label={T('Message Count')}
          checked={settings.includeMetadata && settings.includeMessageCount}
          onChange={val => updateSetting('includeMessageCount', val)}
          disabled={!settings.includeMetadata}
          className="toggle-nested"
        />
        <Toggle
          label={T('Technical Details')}
          description={T(
            'Add transcript source, verification, and timestamp coverage for archiving'
          )}
          checked={settings.includeMetadata && settings.includeTechnicalDetails}
          onChange={val => updateSetting('includeTechnicalDetails', val)}
          disabled={!settings.includeMetadata}
          className="toggle-nested"
        />

        <Toggle
          label={T('Include Code Blocks')}
          checked={settings.includeCodeBlocks}
          onChange={val => updateSetting('includeCodeBlocks', val)}
        />

        <Toggle
          label={T('Include Images')}
          checked={settings.includeImages}
          onChange={val => updateSetting('includeImages', val)}
        />

        <Toggle
          label={T('Include Uploaded Files')}
          description={T('Preserve references to files you uploaded to chat')}
          checked={settings.includeUploadedFiles}
          onChange={val => updateSetting('includeUploadedFiles', val)}
        />
        <Toggle
          label={T('Export Artifacts')}
          description={T('Isolate code artifacts and documents')}
          checked={settings.exportArtifacts}
          onChange={val => updateSetting('exportArtifacts', val)}
        />

        <div className="options-row">
          <div className="option-label">
            {T('Source References')}
            <InfoTooltip text={T('Control citation titles and private connector links')} />
          </div>
          <select
            className="input select"
            value={settings.referenceExportMode}
            onChange={e =>
              updateSetting(
                'referenceExportMode',
                e.target.value as ExtensionSettings['referenceExportMode']
              )
            }
            aria-label={T('Source References')}
          >
            <option value="off">{T('Do not export references')}</option>
            <option value="titles">{T('Titles only (recommended)')}</option>
            <option value="safe-links">{T('Public links')}</option>
            <option value="all-links">{T('All sanitized links')}</option>
          </select>
        </div>
        <Toggle
          label={T('Include thinking process')}
          description={T(
            'Adds the thinking the provider shows for each answer. HTML files keep it folded.'
          )}
          checked={settings.includeThinking ?? false}
          onChange={val => updateSetting('includeThinking', val)}
        />
        <Toggle
          label={T('Include search details')}
          description={T(
            'Adds what the assistant searched for, the pages it found or opened, and the code it ran.'
          )}
          checked={settings.includeSearchDetails ?? false}
          onChange={val => updateSetting('includeSearchDetails', val)}
        />
      </Section>

      <Section title={T('PDF')} className="mt-2">
        <div className="options-row">
          <div className="option-label">{T('PDF Appearance')}</div>
          <select
            className="input select"
            value={settings.pdfStyle ?? 'minimal'}
            onChange={e =>
              updateSetting('pdfStyle', e.target.value as ExtensionSettings['pdfStyle'])
            }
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
            value={settings.assistantDisplayName ?? ''}
            onChange={e => updateSetting('assistantDisplayName', e.target.value)}
            placeholder={T('Auto (provider/model)')}
            aria-label={T('Assistant Label')}
          />
        </div>

        <Toggle
          label={T('Searchable Text')}
          checked={settings.pdfTextLayer ?? true}
          onChange={val => updateSetting('pdfTextLayer', val)}
        />
      </Section>
    </div>
  )
}
