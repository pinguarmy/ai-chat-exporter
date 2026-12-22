/**
 * ExportButton Component
 * Single primary action per context, with spinner and success states
 */

import React from 'react'
import { DownloadIcon } from './icons'
import type { ExportFormat } from '../core/types'
import { t, type Locale } from '../core/i18n'

interface ExportButtonProps {
  onClick: () => void
  disabled?: boolean
  loading?: boolean
  format: ExportFormat
  className?: string
  text?: string
  isSuccess?: boolean
  locale?: Locale
  archiveBundle?: boolean
}

/** Inline SVG Icons */
const CheckIcon = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <polyline points="20 6 9 17 4 12"></polyline>
  </svg>
)

/**
 * Export button with loading state, success state, and format indicator
 */
export function ExportButton({
  onClick,
  disabled = false,
  loading = false,
  format,
  className = '',
  text,
  isSuccess = false,
  locale = 'en',
  archiveBundle = false
}: ExportButtonProps) {
  const formatLabelKey =
    format === 'pdf'
      ? 'Export as PDF'
      : format === 'html'
        ? 'Export as HTML'
        : archiveBundle
          ? 'Export as ZIP archive'
          : 'Export as Markdown'
  const defaultText = text || t(formatLabelKey, locale)

  let content: React.ReactNode
  let btnClass = `btn btn-primary ${className}`

  if (loading) {
    content = (
      <>
        <span className="spinner" />
        <span>{t('Exporting...', locale)}</span>
      </>
    )
  } else if (isSuccess) {
    content = (
      <>
        <CheckIcon />
        <span>{t('Export Successful', locale)}</span>
      </>
    )
    btnClass += ' success'
  } else {
    content = (
      <>
        <DownloadIcon />
        <span>{defaultText}</span>
      </>
    )
  }

  return (
    <button
      onClick={onClick}
      // Success is a transient confirmation, not a lockout: the button stays
      // clickable so a finished (or previously cancelled) export can be
      // retried immediately without waiting for state to reset.
      disabled={disabled || loading}
      className={btnClass}
      aria-label={
        loading
          ? t('Exporting...', locale)
          : isSuccess
            ? t('Export Successful', locale)
            : defaultText
      }
    >
      {content}
    </button>
  )
}
