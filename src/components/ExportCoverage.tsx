import type { Conversation, ExportOptions } from '../core/types'
import { exportCoverage } from '../core/export-coverage'
import { t, type Locale } from '../core/i18n'

/** Export coverage is separate from provider transcript-structure verification. */
export function ExportCoverage({
  conversation,
  options,
  locale
}: {
  conversation: Conversation
  options: ExportOptions
  locale: Locale
}) {
  const coverage = exportCoverage(conversation, options)
  return (
    <details className="export-diagnostics export-coverage">
      <summary>{t('What this export includes', locale)}</summary>
      <p className="text-xs">
        {t(
          '{0} messages · {1} source references · {2} attachment labels · {3} artifact bodies',
          locale,
          coverage.messages,
          coverage.references,
          coverage.attachmentLabels,
          coverage.artifactBodies
        )}
      </p>
      {coverage.artifactLinks > 0 && (
        <p className="text-xs">
          {t(
            '{0} artifacts have no captured body. Only their available labels or links are included.',
            locale,
            coverage.artifactLinks
          )}
        </p>
      )}
      {coverage.unavailableImages > 0 && (
        <p className="text-xs">
          {t(
            '{0} images have no available URL. Their labels remain in the export.',
            locale,
            coverage.unavailableImages
          )}
        </p>
      )}
      <p className="text-xs text-muted">
        {t('Some external files are only linked, and links can expire.', locale)}
      </p>
    </details>
  )
}
