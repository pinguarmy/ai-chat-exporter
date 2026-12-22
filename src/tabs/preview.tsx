/**
 * Preview page: rendered chat bubbles or raw Markdown, with message selection.
 */
import { useState, useEffect, useMemo, useRef } from 'react'
import '../styles/popup.css'
import '../styles/print.css'
import type {
  Conversation,
  ChatMessage,
  ExportFormat,
  ExtensionSettings,
  SettingsStorage
} from '../core/types'
import { DEFAULT_SETTINGS, mergeExtensionSettings } from '../core/types'
import { conversationToMarkdown } from '../core/export-markdown'
import {
  formatMessageTimestamp,
  generateArtifactsHtml,
  getAssistantDisplayName,
  platformDisplayName
} from '../core/export-html'
import { conversationDetails, formatModelDisplayName } from '../core/export-header'
import { preparePreviewMessage, shouldShowHeaderMetadata } from '../core/preview-message'
import { exportConversationFile } from '../platform/export-download'
import { requestExportImageHostAccess } from '../platform/image-host-access'
import { buildExportOptions } from '../core/export-options'
import {
  analyzeConversationIntegrity,
  conversationIntegrityError,
  isConversationExportable,
  isTranscriptVerified
} from '../core/conversation-integrity'
import { loadLocale, t, tDynamic, type Locale, type MessageKey } from '../core/i18n'
import { useFullPageScroll } from '../hooks/use-full-page-scroll'
import { useThemeSync } from '../hooks/use-theme-sync'
import { useLocaleSync } from '../hooks/use-locale-sync'
import { DownloadIcon, SunIcon, MoonIcon } from '../components/icons'
import { ExportDiagnostics } from '../components/ExportDiagnostics'
import { ExportCoverage } from '../components/ExportCoverage'
import { requestSettingsPatch } from '../platform/settings-store'
import { loadPreviewConversation } from '../platform/preview-handoff'
import { prepareShareCopy } from '../core/share-copy'
import { redactShareText } from '../core/share-redaction'
import { selectConversationMessages, type MessageSelectionMode } from '../core/message-selection'
import { asUnverifiedCopy, isPartialExport } from '../core/export-scope'
import { prerenderMermaidDiagrams } from '../core/mermaid-diagram'
import type { RenderedDiagrams } from '../core/svg-diagram'

type PreviewMode = 'rendered' | 'markdown'

/**
 * Render a single message as a chat bubble
 */
function MessageBubble({
  msg,
  platform,
  assistantLabel,
  includeMetadata,
  includeCodeBlocks,
  includeImages,
  includeUploadedFiles,
  showMessageTimestamps,
  referenceExportMode,
  includeThinking,
  includeSearchDetails,
  renderedDiagrams,
  locale
}: {
  msg: ChatMessage
  platform: Conversation['platform']
  assistantLabel: string
  includeMetadata: boolean
  includeCodeBlocks: boolean
  includeImages: boolean
  includeUploadedFiles?: boolean
  showMessageTimestamps: boolean
  referenceExportMode: ExtensionSettings['referenceExportMode']
  includeThinking?: boolean
  includeSearchDetails?: boolean
  renderedDiagrams?: RenderedDiagrams
  locale: Locale
}) {
  const isUser = msg.role === 'user'
  const isSystem = msg.role === 'system'
  const prepared = preparePreviewMessage(msg, {
    platform,
    includeMetadata,
    includeCodeBlocks,
    includeImages,
    includeUploadedFiles,
    showMessageTimestamps,
    referenceExportMode,
    includeThinking,
    includeSearchDetails,
    renderedDiagrams,
    locale
  })
  const renderedContent = prepared.contentHtml
  const references = prepared.references
  const timestamp = prepared.timestamp
  const hasTimestamp = prepared.hasTimestamp
  const otherAttachments = prepared.otherAttachments
  const SourceList = prepared.numberedReferences ? 'ol' : 'ul'

  return (
    <div className={`chat-bubble ${isUser ? 'user' : isSystem ? 'system' : 'ai'}`}>
      <div className="message-meta">
        <span className="role-label">
          {msg.authorName ||
            (isUser
              ? t('User', locale)
              : isSystem
                ? t('System', locale)
                : msg.modelName
                  ? formatModelDisplayName(msg.modelName)
                  : assistantLabel)}
        </span>
        {hasTimestamp && timestamp && (
          <>
            <span className="meta-separator" aria-hidden="true">
              ·
            </span>
            <time className="timestamp" dateTime={timestamp.toISOString()}>
              {formatMessageTimestamp(timestamp, locale)}
            </time>
          </>
        )}
      </div>

      {prepared.activityHtml && <div dangerouslySetInnerHTML={{ __html: prepared.activityHtml }} />}

      {/* Render the same safe Markdown structure used by PDF export. */}
      {renderedContent && (
        <div className="message-content" dangerouslySetInnerHTML={{ __html: renderedContent }} />
      )}

      {references.length > 0 && (
        <div className="attachments references">
          <strong>{t('Sources', locale)}:</strong>
          <SourceList>
            {references.map((reference, index) => (
              <li key={`${reference.title}-${index}`}>
                {reference.url ? (
                  <a href={reference.url} target="_blank" rel="noreferrer">
                    {reference.title}
                  </a>
                ) : (
                  reference.title
                )}
              </li>
            ))}
          </SourceList>
        </div>
      )}

      {/* Code blocks */}
      {prepared.shouldRenderStandaloneCodeBlocks &&
        prepared.codeBlocks.map((block, i) => (
          <pre key={`code-${i}`} {...(block.language ? { 'data-language': block.language } : {})}>
            <code>{block.code}</code>
          </pre>
        ))}

      {prepared.imageAttachments
        .filter(att => !!att.url)
        .map((att, i) => (
          <figure className="image" key={`img-${i}`}>
            <img src={att.url} alt={att.name || 'Image'} />
          </figure>
        ))}

      {/* Other (non-image) attachments */}
      {otherAttachments.length > 0 && (
        <div className="attachments">
          <strong>{t('Attachments', locale)}:</strong>
          <ul>
            {otherAttachments.map((att, i) => (
              <li key={`att-${i}`}>
                {att.safeUrl ? (
                  <a href={att.safeUrl} target="_blank" rel="noreferrer">
                    {att.name}
                  </a>
                ) : (
                  att.name
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/**
 * Preview page for exported conversations with polished document layout
 */
export default function Preview() {
  useFullPageScroll()

  const [conversation, setConversation] = useState<Conversation | null>(null)
  const [downloading, setDownloading] = useState(false)
  const downloadController = useRef<AbortController | null>(null)
  const [mode, setMode] = useState<PreviewMode>('rendered')
  const [scope, setScope] = useState<MessageSelectionMode>('all')
  const [selectedIndexes, setSelectedIndexes] = useState<number[]>([])
  const [markdownContent, setMarkdownContent] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [theme, setTheme] = useState<'light' | 'dark'>('light')
  const [locale, setLocale] = useState<Locale>('en')
  const [feedback, setFeedback] = useState<string | null>(null)
  const [savedFilename, setSavedFilename] = useState<string | null>(null)
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS)
  const [integrityWarning, setIntegrityWarning] = useState<string | null>(null)
  const [renderedDiagrams, setRenderedDiagrams] = useState<RenderedDiagrams | undefined>()

  useThemeSync(theme)
  useLocaleSync(locale)

  const T = (key: MessageKey) => t(key, locale)

  const sharePrepared = useMemo(
    () =>
      conversation && settings.safeShare
        ? prepareShareCopy(conversation, settings.referenceExportMode)
        : conversation,
    [conversation, settings.safeShare, settings.referenceExportMode]
  )
  const source = sharePrepared
  const displayed = useMemo(
    () => (source ? selectConversationMessages(source, scope, selectedIndexes) : null),
    [source, scope, selectedIndexes]
  )
  const partial = !!displayed && isPartialExport(displayed)
  const coverageOptions = buildExportOptions('markdown', settings)
  if (partial) {
    coverageOptions.archiveBundle = false
    coverageOptions.includeRawPayload = false
  }
  const noSelection = !!source && !displayed
  const toggleMessage = (index: number) =>
    setSelectedIndexes(indexes =>
      indexes.includes(index) ? indexes.filter(item => item !== index) : [...indexes, index]
    )
  const artifactHtml =
    displayed && settings.exportArtifacts
      ? generateArtifactsHtml(displayed, buildExportOptions('markdown', settings), {
          renderedDiagrams
        })
      : ''

  // Mermaid diagrams render in the background; until then (or if they fail)
  // their fences show as code. `source` is already share-redacted.
  const { includeImages, includeCodeBlocks, includeUploadedFiles, exportArtifacts } = settings
  const referenceMode = settings.referenceExportMode
  useEffect(() => {
    setRenderedDiagrams(undefined)
    if (!source) return
    const controller = new AbortController()
    const options = {
      ...buildExportOptions('markdown', {
        ...DEFAULT_SETTINGS,
        includeImages,
        includeCodeBlocks,
        includeUploadedFiles,
        exportArtifacts,
        referenceExportMode: referenceMode
      }),
      safeShare: false
    }
    void prerenderMermaidDiagrams(
      source,
      options,
      () => import('../core/mermaid-render').then(module => module.loadMermaidRenderer()),
      controller.signal
    ).then(rendered => {
      if (!controller.signal.aborted) setRenderedDiagrams(rendered)
    })
    return () => controller.abort()
  }, [
    source,
    includeImages,
    includeCodeBlocks,
    includeUploadedFiles,
    exportArtifacts,
    referenceMode
  ])

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const params = new URLSearchParams(window.location.search)
        const id = params.get('id')
        if (!id) throw new Error('No conversation to preview')
        const [stored, conv] = await Promise.all([
          chrome.storage.local.get<SettingsStorage>('settings'),
          loadPreviewConversation(id)
        ])
        if (!active) return
        if (!conv) throw new Error('Conversation is unavailable')
        const next = mergeExtensionSettings({ ...stored.settings, ...conv.previewSettings })
        await loadLocale(next.locale)
        if (!active) return
        setSettings(next)
        setTheme(next.theme)
        setLocale(next.locale)
        // An unverified source can still be read and saved, as a labelled copy.
        const verified = isConversationExportable(conv)
        setConversation(verified ? conv : asUnverifiedCopy(conv))
        setIntegrityWarning(
          verified ? null : conversationIntegrityError(analyzeConversationIntegrity(conv))
        )
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load conversation')
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => {
      active = false
      downloadController.current?.abort()
    }
  }, [])

  useEffect(() => {
    if (displayed)
      setMarkdownContent(
        conversationToMarkdown(displayed, buildExportOptions('markdown', settings))
      )
    else setMarkdownContent('')
  }, [displayed, settings])

  /**
   * Toggle theme and persist it like popup/options do
   */
  const toggleTheme = async () => {
    const next: ExtensionSettings['theme'] = theme === 'dark' ? 'light' : 'dark'
    setTheme(next)
    const updated = { ...settings, theme: next }
    setSettings(updated)
    try {
      await requestSettingsPatch({ theme: next })
    } catch {
      /* the theme is already applied locally; failing to persist only means it is not remembered next time */
    }
  }

  /**
   * Copy markdown content to clipboard
   */
  const copyToClipboard = async () => {
    setSavedFilename(null)
    if (!displayed) {
      setFeedback(T('Conversation is unavailable'))
      return
    }
    // Always build the copy from the current prepared conversation; the cached
    // markdown panel content can lag behind a settings change.
    const freshMarkdown = conversationToMarkdown(
      displayed,
      buildExportOptions('markdown', settings)
    )
    try {
      await navigator.clipboard.writeText(freshMarkdown)
      setFeedback('Copied!')
      setTimeout(() => setFeedback(null), 2000)
    } catch {
      const textarea = document.createElement('textarea')
      textarea.value = freshMarkdown
      document.body.appendChild(textarea)
      textarea.select()
      // execCommand is deprecated and may be absent entirely; treat a missing
      // or throwing implementation as a plain copy failure.
      let copied = false
      if (typeof document.execCommand === 'function') {
        try {
          copied = document.execCommand('copy')
        } catch {
          copied = false
        }
      }
      document.body.removeChild(textarea)
      if (!copied) {
        setFeedback('Copy failed')
        return
      }
      setFeedback('Copied!')
      setTimeout(() => setFeedback(null), 2000)
    }
  }

  /**
   * Download markdown content as file
   */
  const downloadContent = async (format: ExportFormat = 'markdown') => {
    if (downloading) return
    if (!displayed) {
      setFeedback(T('Conversation is unavailable'))
      return
    }
    const options = buildExportOptions(format, settings)
    if (partial) {
      options.archiveBundle = false
      options.includeRawPayload = false
    }
    // Asked before any await: optional host access needs the click's gesture.
    const target = partial ? displayed : conversation!
    const imageAccess = requestExportImageHostAccess(target, options)
    const controller = new AbortController()
    downloadController.current = controller
    setDownloading(true)
    setFeedback(null)
    setSavedFilename(null)
    try {
      await imageAccess
      const markdown = conversationToMarkdown(displayed, options)
      // A share preview has redacted identities. Full downloads still use
      // the authoritative source so successful archive history keeps its ID.
      const filename = await exportConversationFile(target, options, settings, {
        markdown,
        signal: controller.signal
      })
      setSavedFilename(filename)
      setFeedback(null)
    } catch (err) {
      setFeedback(
        controller.signal.aborted
          ? 'Download cancelled'
          : err instanceof Error
            ? err.message
            : T('Download failed')
      )
    } finally {
      downloadController.current = null
      setDownloading(false)
    }
  }

  if (loading) {
    return (
      <div className="preview-container preview-status">
        <div className="empty-state">
          <span className="spinner"></span>
          <p className="preview-status-text">{T('Loading preview...')}</p>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="preview-container preview-status">
        <div className="empty-state">
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke="var(--error)"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="12" cy="12" r="10"></circle>
            <line x1="12" y1="8" x2="12" y2="12"></line>
            <line x1="12" y1="16" x2="12.01" y2="16"></line>
          </svg>
          <p className="preview-status-text error">{error}</p>
        </div>
      </div>
    )
  }

  const platformName = source ? platformDisplayName(source.platform) : T('Unknown')
  // Apply the share redaction to custom labels in preview as in exports.
  const assistantLabelRaw = source
    ? getAssistantDisplayName(source, buildExportOptions('markdown', settings))
    : platformName
  const assistantLabel = settings.safeShare
    ? redactShareText(assistantLabelRaw).text
    : assistantLabelRaw

  // Same parts as the exported details line; unknown parts are left out.
  const details =
    (displayed ?? source) &&
    conversationDetails((displayed ?? source)!, {
      locale,
      includeMessageCount: settings.includeMessageCount
    })
  const detailParts = details
    ? [
        details.platform,
        details.model,
        details.date,
        details.messageCount,
        settings.includeTechnicalDetails && isTranscriptVerified(conversation) === true
          ? T('Verified source')
          : undefined
      ].filter((part): part is string => Boolean(part))
    : []

  return (
    <div className={`preview-container pdf-style-${settings.pdfStyle || 'minimal'}`}>
      {/* Header with title, metadata, and action buttons */}
      <div className="preview-header">
        <div className="preview-header-title">
          <h1>{source?.title || T('Preview')}</h1>
          {shouldShowHeaderMetadata({ includeMetadata: settings.includeMetadata }) && details && (
            <div className="preview-header-meta">
              {[
                ...detailParts.map((part, index) => (
                  <span
                    key={`part-${index}`}
                    className={index === 0 ? 'preview-header-platform' : undefined}
                  >
                    {part}
                  </span>
                )),
                ...(details.url
                  ? [
                      <a key="url" href={details.url} target="_blank" rel="noreferrer">
                        {T('Open original chat')}
                      </a>
                    ]
                  : [])
              ].flatMap((node, index) =>
                index === 0
                  ? [node]
                  : [
                      <span key={`separator-${index}`} aria-hidden="true">
                        &bull;
                      </span>,
                      node
                    ]
              )}
            </div>
          )}
        </div>
        <div className="preview-actions">
          <button
            className="btn btn-icon"
            onClick={toggleTheme}
            title={T('Toggle Theme')}
            aria-label={T('Toggle Theme')}
          >
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
          </button>
          <button
            className="btn btn-outline btn-header"
            onClick={copyToClipboard}
            disabled={downloading || noSelection}
          >
            {T('Copy Markdown')}
          </button>
          <button
            className="btn btn-primary btn-header"
            onClick={() => void downloadContent('markdown')}
            disabled={downloading || noSelection}
          >
            <DownloadIcon />{' '}
            {T(!partial && settings.archiveBundle ? 'Download ZIP' : 'Download Markdown')}
          </button>
          <button
            className="btn btn-outline btn-header"
            disabled={downloading || noSelection}
            title={T('Web page with working charts and buttons')}
            onClick={() => void downloadContent('html')}
          >
            {T('Download HTML')}
          </button>
          <button
            className="btn btn-outline btn-header"
            disabled={downloading || noSelection}
            onClick={() => void downloadContent('pdf')}
          >
            {T('Download PDF')}
          </button>
          {downloading && (
            <button
              className="btn btn-outline btn-header"
              onClick={() => downloadController.current?.abort()}
            >
              {T('Cancel download')}
            </button>
          )}
        </div>
      </div>

      {/* Mode tab bar */}
      <div className="preview-tab-bar">
        <div className="tabs">
          <button
            className={`tab ${mode === 'rendered' ? 'active' : ''}`}
            onClick={() => setMode('rendered')}
            aria-pressed={mode === 'rendered'}
          >
            {T('Rendered')}
          </button>
          <button
            className={`tab ${mode === 'markdown' ? 'active' : ''}`}
            onClick={() => setMode('markdown')}
            aria-pressed={mode === 'markdown'}
          >
            {T('Markdown')}
          </button>
        </div>
        <div className="preview-scope" role="group" aria-label={T('Export scope')}>
          {(['all', 'selected', 'last-answer'] as const).map(value => (
            <button
              key={value}
              type="button"
              className={`preview-scope-option ${scope === value ? 'active' : ''}`}
              aria-pressed={scope === value}
              onClick={() => {
                setScope(value)
                if (value === 'selected') setMode('rendered')
              }}
            >
              {T(
                value === 'all'
                  ? 'All messages'
                  : value === 'selected'
                    ? 'Select messages'
                    : 'Last answer'
              )}
            </button>
          ))}
          {scope === 'selected' && source && (
            <span className="preview-selection-count">
              {t('{0} of {1} selected', locale, selectedIndexes.length, source.messages.length)}
            </span>
          )}
        </div>
      </div>

      {/* Content area */}
      <div className="preview-body">
        {integrityWarning && (
          <div className="message error preview-integrity-warning" role="alert">
            {integrityWarning}
          </div>
        )}
        {!!displayed?.selection && (
          <div className="message preview-partial-notice" role="note">
            {T(
              'Partial export: only the selected messages are included. This is not a complete archive.'
            )}
            {settings.archiveBundle &&
              ` ${T('Archive bundles are unavailable for partial exports; download uses Markdown.')}`}
          </div>
        )}
        {noSelection && (
          <div className="message preview-selection-empty" role="status">
            {T(
              scope === 'last-answer'
                ? 'No assistant answer is available to export.'
                : 'Select at least one message to copy or download.'
            )}
          </div>
        )}
        {mode === 'rendered' && source && (
          <div className="preview-message-list">
            {(scope === 'selected' ? source.messages : displayed?.messages || []).map(
              (msg, index) => (
                <div className="preview-message-row" key={`${index}-${msg.id}`}>
                  {scope === 'selected' && (
                    <label className="preview-message-select">
                      <input
                        type="checkbox"
                        checked={selectedIndexes.includes(index)}
                        onChange={() => toggleMessage(index)}
                      />
                      <span>{t('Select message {0}', locale, index + 1)}</span>
                    </label>
                  )}
                  <MessageBubble
                    msg={msg}
                    platform={source.platform}
                    assistantLabel={assistantLabel}
                    includeMetadata={settings.includeMetadata}
                    includeCodeBlocks={settings.includeCodeBlocks}
                    includeImages={settings.includeImages}
                    includeUploadedFiles={settings.includeUploadedFiles}
                    showMessageTimestamps={settings.showMessageTimestamps}
                    referenceExportMode={settings.referenceExportMode}
                    includeThinking={settings.includeThinking}
                    includeSearchDetails={settings.includeSearchDetails}
                    renderedDiagrams={renderedDiagrams}
                    locale={locale}
                  />
                </div>
              )
            )}
            {artifactHtml && (
              <div
                className="preview-artifacts"
                dangerouslySetInnerHTML={{ __html: artifactHtml }}
              />
            )}
          </div>
        )}

        {mode === 'markdown' && <div className="markdown-panel">{markdownContent}</div>}
        <div>
          {displayed && (
            <ExportCoverage conversation={displayed} options={coverageOptions} locale={locale} />
          )}
          {conversation && (
            <ExportDiagnostics conversation={conversation} T={key => tDynamic(key, locale)} />
          )}
        </div>
      </div>

      {(feedback || savedFilename) && (
        <div className="save-notification" role="status" aria-live="polite">
          {savedFilename ? (
            <>
              {t('Exported: {0}', locale, savedFilename)}{' '}
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  try {
                    chrome.downloads?.showDefaultFolder?.()
                  } catch {
                    setFeedback(T('Could not open the download folder.'))
                    setSavedFilename(null)
                  }
                }}
              >
                {T('Open download folder')}
              </button>
            </>
          ) : (
            tDynamic(feedback!, locale)
          )}
        </div>
      )}
    </div>
  )
}
