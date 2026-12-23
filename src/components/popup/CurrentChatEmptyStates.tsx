/**
 * Empty/pending states of the Current Chat tab: no supported page detected,
 * or a provider page whose conversation is still loading, empty or failed.
 */

import { localizeProviderError } from '../../providers/provider-errors'
import type { Locale } from '../../core/i18n'
import type { Translate } from './popup-utils'

export const UNVERIFIED_COPY_HINT =
  'Saved as an unverified copy: only what the page has loaded, possibly incomplete, and not added to export history.'

const PROVIDER_LINKS = [
  ['ChatGPT', 'https://chatgpt.com/'],
  ['Gemini', 'https://gemini.google.com/app'],
  ['Claude', 'https://claude.ai/'],
  ['DeepSeek', 'https://chat.deepseek.com/'],
  ['Grok', 'https://grok.com/'],
  ['Google AI Mode', 'https://www.google.com/search?udm=50']
]

export function NoChatDetectedState({ T }: { T: Translate }) {
  return (
    <div className="empty-state">
      <div style={{ background: 'var(--bg-tertiary)', padding: '12px', borderRadius: '50%' }}>
        <svg
          width="24"
          height="24"
          viewBox="0 0 24 24"
          fill="none"
          stroke="var(--text-secondary)"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
        </svg>
      </div>
      <div className="flex-col gap-1 items-center">
        <p style={{ fontWeight: 600, fontSize: '14px', color: 'var(--text-primary)' }}>
          {T('No Chat Detected')}
        </p>
      </div>
      <p className="text-xs text-muted" style={{ textAlign: 'center', maxWidth: '280px' }}>
        {T('Open a conversation on a supported site, then click the extension icon again.')}
      </p>
      <p className="provider-links">
        {PROVIDER_LINKS.map(([name, href]) => (
          <a key={name} href={href} target="_blank" rel="noopener noreferrer">
            {name}
          </a>
        ))}
      </p>
    </div>
  )
}

interface ConversationPendingStateProps {
  currentError: string | null
  noCurrentConversation: boolean
  locale: Locale
  T: Translate
  loading: boolean
  exportResult: string | null
  onRefresh: () => void
  onOpenBulk: () => void
  onSavePageCopy: () => void
}

export function ConversationPendingState({
  currentError,
  noCurrentConversation,
  locale,
  T,
  loading,
  exportResult,
  onRefresh,
  onOpenBulk,
  onSavePageCopy
}: ConversationPendingStateProps) {
  return (
    <div className="empty-state">
      {!currentError && !noCurrentConversation && (
        <div style={{ background: 'var(--primary-light)', padding: '12px', borderRadius: '50%' }}>
          <span
            className="spinner"
            style={{ borderTopColor: 'var(--primary)', width: '22px', height: '22px' }}
          ></span>
        </div>
      )}
      <div className="flex-col gap-1 items-center">
        <p
          style={{
            fontWeight: 600,
            fontSize: '14px',
            color: currentError ? 'var(--error)' : 'var(--text-primary)'
          }}
        >
          {noCurrentConversation
            ? T('No conversation open')
            : currentError
              ? T('Export verification failed')
              : T('Detecting...')}
        </p>
        <p className="text-xs text-muted" style={{ textAlign: 'center', maxWidth: '280px' }}>
          {noCurrentConversation
            ? T(
                'Open a conversation for current-chat export, or use Bulk Export to load account history.'
              )
            : currentError
              ? localizeProviderError(currentError, locale)
              : T('Extracting conversation content')}
        </p>
        {currentError && (
          <button type="button" className="btn btn-outline btn-compact mt-1" onClick={onRefresh}>
            {T('Refresh')}
          </button>
        )}
        {currentError && (
          <>
            <button
              type="button"
              className="btn btn-outline btn-compact mt-1"
              onClick={onSavePageCopy}
              disabled={loading}
            >
              {T('Save what this page shows')}
            </button>
            <p className="text-xs text-muted" style={{ textAlign: 'center', maxWidth: '280px' }}>
              {T(UNVERIFIED_COPY_HINT)}
            </p>
          </>
        )}
        {exportResult && (
          <p className="message success" role="status">
            {T('Exported: {0}', exportResult)}
          </p>
        )}
        {noCurrentConversation && (
          <button type="button" className="btn btn-outline btn-compact mt-1" onClick={onOpenBulk}>
            {T('Bulk Export')}
          </button>
        )}
      </div>
    </div>
  )
}
