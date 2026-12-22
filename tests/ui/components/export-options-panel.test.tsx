// @vitest-environment jsdom
/**
 * ExportOptionsPanel share-copy reachability regression.
 *
 * safeShare redacts Markdown bodies and every download filename regardless of
 * the selected format, so the "Create share copy" switch must stay visible and
 * controllable outside the ZIP-only archive section. A user who enabled it in
 * ZIP mode and switched to PDF or plain Markdown previously lost the only UI
 * that could turn it off while the redaction kept applying.
 */
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { ExportOptionsPanel } from '../../../src/components/ExportOptionsPanel'
import type { ExtensionSettings } from '../../../src/core/types'

const T = (key: string) => key

function renderPanel(format: 'pdf' | 'markdown', settings: Partial<ExtensionSettings>) {
  const onOptionChange = vi.fn()
  render(
    <ExportOptionsPanel
      open
      onToggle={vi.fn()}
      settings={settings as ExtensionSettings}
      conversation={null}
      format={format}
      loading={false}
      onOptionChange={onOptionChange}
      T={T}
    />
  )
  return onOptionChange
}

describe('ExportOptionsPanel share copy switch', () => {
  it('keeps the share copy switch reachable and controllable in PDF mode', () => {
    const onOptionChange = renderPanel('pdf', { safeShare: true })
    const toggle = screen.getByRole('switch', { name: 'Create share copy' })
    expect(toggle).toHaveProperty('checked', true)
    fireEvent.click(toggle)
    expect(onOptionChange).toHaveBeenCalledWith('safeShare', false)
  })

  it('keeps the share copy switch reachable in plain Markdown mode (archive bundle off)', () => {
    const onOptionChange = renderPanel('markdown', { safeShare: true, archiveBundle: false })
    const toggle = screen.getByRole('switch', { name: 'Create share copy' })
    expect(toggle).toHaveProperty('checked', true)
    fireEvent.click(toggle)
    expect(onOptionChange).toHaveBeenCalledWith('safeShare', false)
  })

  it('renders the share copy switch exactly once in ZIP mode', () => {
    renderPanel('markdown', { safeShare: false, archiveBundle: true })
    expect(screen.getAllByRole('switch', { name: 'Create share copy' })).toHaveLength(1)
  })
})

describe('ExportOptionsPanel details-line extras', () => {
  it('nests the message count and technical details under the details toggle', () => {
    const onOptionChange = renderPanel('markdown', {
      includeMetadata: true,
      includeMessageCount: false,
      includeTechnicalDetails: false
    })
    const count = screen.getByRole('switch', { name: 'Message Count' })
    const technical = screen.getByRole('switch', { name: 'Technical Details' })
    expect(count).toHaveProperty('disabled', false)
    expect(technical).toHaveProperty('checked', false)
    fireEvent.click(technical)
    expect(onOptionChange).toHaveBeenCalledWith('includeTechnicalDetails', true)
    fireEvent.click(screen.getByRole('switch', { name: 'Conversation Details' }))
    expect(onOptionChange).toHaveBeenCalledWith('includeMetadata', false)
  })

  it('disables the extras while the details line is off', () => {
    renderPanel('pdf', { includeMetadata: false, includeTechnicalDetails: true })
    const technical = screen.getByRole('switch', { name: 'Technical Details' })
    expect(technical).toHaveProperty('disabled', true)
    expect(technical).toHaveProperty('checked', false)
    expect(screen.getByRole('switch', { name: 'Message Count' })).toHaveProperty('disabled', true)
  })
})

describe('ExportOptionsPanel defaults buttons', () => {
  const panel = (settingsDirty: boolean) => (
    <ExportOptionsPanel
      open
      onToggle={vi.fn()}
      settings={{} as ExtensionSettings}
      settingsDirty={settingsDirty}
      conversation={null}
      format="pdf"
      loading={false}
      onOptionChange={vi.fn()}
      T={T}
    />
  )

  it('offers to save defaults only after a change', () => {
    const { rerender } = render(panel(false))
    expect(screen.queryByRole('button', { name: 'Save as defaults' })).toBeNull()
    rerender(panel(true))
    expect(screen.getByRole('button', { name: 'Save as defaults' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Reset to defaults' })).toBeTruthy()
  })
})
