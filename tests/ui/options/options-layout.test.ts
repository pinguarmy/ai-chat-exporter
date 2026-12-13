// @vitest-environment jsdom
/**
 * Options page layout and scheduling-control contracts.
 *
 * Behavior is asserted by rendering the real Options page (and the Preview page
 * for the shared scroll guard) with mocked `chrome.*` APIs. Stylesheet text is
 * still asserted for CSS contracts (selectors and properties), which is the
 * one place where the CSS file itself is the unit under test.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { createElement } from 'react'
import { getDefaultScheduledExportSettings } from '../../../src/core/scheduled-export'
import { sanitizeFilename } from '../../../src/core/filename'
import { sanitizeDownloadFolderName } from '../../../src/core/download-path'
import type { ExtensionSettings, ScheduledExportSettings } from '../../../src/core/types'
import { readCss } from '../../helpers/read-css'

// Records the order in which the page's stylesheets are evaluated. The bundler injects
// CSS in import order, so evaluation order is the cascade order.
const stylesheetOrder = vi.hoisted(() => [] as string[])
vi.mock('../../../src/styles/popup.css', () => {
  stylesheetOrder.push('popup.css')
  return {}
})
vi.mock('../../../src/styles/options.css', () => {
  stylesheetOrder.push('options.css')
  return {}
})

type StoredSettings = Partial<ExtensionSettings> & { scheduledExport?: ScheduledExportSettings }

let stored: Record<string, unknown>
interface SettingsPatch {
  scheduledExport?: { platforms?: Record<string, unknown>; intervalMinutes?: number }
}
let patches: SettingsPatch[]

function scheduleWith(
  overrides: Partial<ScheduledExportSettings> = {},
  chatgpt: Record<string, unknown> = {}
): ScheduledExportSettings {
  const base = getDefaultScheduledExportSettings()
  return {
    ...base,
    enabled: true,
    ...overrides,
    platforms: { ...base.platforms, chatgpt: { ...base.platforms.chatgpt, ...chatgpt } }
  } as ScheduledExportSettings
}

function installChrome(settings: StoredSettings = {}, extra: Record<string, unknown> = {}) {
  stored = { settings, ...extra }
  patches = []
  vi.stubGlobal('chrome', {
    runtime: {
      getManifest: () => ({ version: '9.9.9' }),
      sendMessage: vi.fn(async (message: { type: string; data?: SettingsPatch }) => {
        if (message.type === 'PATCH_SETTINGS') {
          patches.push(message.data!)
          return { data: { ...(stored.settings as object), ...message.data } }
        }
        return { data: true }
      }),
      getURL: (path: string) => path
    },
    downloads: { showDefaultFolder: vi.fn() },
    storage: {
      local: {
        get: vi.fn(async (keys: string | string[]) => {
          const list = Array.isArray(keys) ? keys : [keys]
          return Object.fromEntries(
            list.filter(key => key in stored).map(key => [key, stored[key]])
          )
        })
      },
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() }
    }
  })
}

async function renderOptions(settings: StoredSettings = {}, extra: Record<string, unknown> = {}) {
  installChrome(settings, extra)
  const { default: Options } = await import('../../../src/options')
  render(createElement(Options))
  await screen.findByRole('heading', { level: 2, name: 'General & Appearance' })
  // Settings load asynchronously from storage; let that settle before asserting.
  await act(async () => {
    await new Promise(resolve => setTimeout(resolve, 0))
  })
}

beforeEach(() => {
  document.documentElement.removeAttribute('style')
  document.body.removeAttribute('style')
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('Options page layout isolation', () => {
  it('loads options CSS after popup CSS so full-page body rules win', async () => {
    installChrome()
    await import('../../../src/options')
    expect(stylesheetOrder).toContain('popup.css')
    expect(stylesheetOrder).toContain('options.css')
    expect(stylesheetOrder.indexOf('popup.css')).toBeLessThan(
      stylesheetOrder.indexOf('options.css')
    )
  })

  it('does not import popup CSS from options CSS', () => {
    const source = readCss('options.css')

    expect(source).not.toMatch(/@import\s+['"]\.\/popup\.css['"]/)
    expect(source).toContain('width: auto !important')
    expect(source).toContain('grid-template-columns: repeat(12, minmax(0, 1fr))')
  })

  it('overrides popup html overflow rules so settings pages can scroll', () => {
    const source = readCss('options.css')

    expect(source).toMatch(/html\s*\{[\s\S]*overflow-y:\s*auto[\s\S]*\}/)
    expect(source).toMatch(/html\s*\{[\s\S]*overflow-x:\s*hidden[\s\S]*\}/)
    expect(source).toMatch(/#root\s*\{[\s\S]*overflow:\s*visible[\s\S]*\}/)
    expect(source).toMatch(/\.popup-container\s*\{[\s\S]*max-height:\s*none[\s\S]*\}/)
  })

  it('overrides popup html overflow rules so preview pages can scroll', () => {
    const source = readCss('print.css')

    expect(source).toMatch(/html\s*\{[\s\S]*overflow-y:\s*auto[\s\S]*\}/)
    expect(source).toMatch(/html\s*\{[\s\S]*overflow-x:\s*hidden[\s\S]*\}/)
    expect(source).toMatch(/#root\s*\{[\s\S]*overflow:\s*visible[\s\S]*\}/)
    expect(source).toMatch(/\.popup-container\s*\{[\s\S]*max-height:\s*none[\s\S]*\}/)
  })

  describe('runtime scroll guard on full-page extension surfaces', () => {
    function expectScrollGuardApplied(root: HTMLElement) {
      const html = document.documentElement
      expect(html.style.getPropertyValue('overflow-y')).toBe('auto')
      expect(html.style.getPropertyPriority('overflow-y')).toBe('important')
      expect(html.style.getPropertyValue('overflow-x')).toBe('hidden')
      expect(document.body.style.getPropertyValue('overflow-y')).toBe('auto')
      expect(document.body.style.getPropertyValue('width')).toBe('auto')
      expect(document.body.style.getPropertyPriority('width')).toBe('important')
      expect(root.style.getPropertyValue('overflow')).toBe('visible')
      expect(root.style.getPropertyPriority('overflow')).toBe('important')
    }

    it('applies and releases the guard on the options page', async () => {
      const pageRoot = document.createElement('div')
      pageRoot.id = 'root'
      document.body.appendChild(pageRoot)
      await renderOptions()
      expectScrollGuardApplied(pageRoot)
      cleanup()
      expect(document.documentElement.style.getPropertyValue('overflow-y')).toBe('')
      expect(pageRoot.style.getPropertyValue('overflow')).toBe('')
      pageRoot.remove()
    })

    it('applies the guard on the preview page', async () => {
      const pageRoot = document.createElement('div')
      pageRoot.id = 'root'
      document.body.appendChild(pageRoot)
      installChrome()
      const { default: Preview } = await import('../../../src/tabs/preview')
      history.replaceState(null, '', '?id=missing')
      render(createElement(Preview))
      await waitFor(() => expectScrollGuardApplied(pageRoot))
      history.replaceState(null, '', '/')
      pageRoot.remove()
    })
  })

  it('keeps appearance, storage, and the DIY filename control in the first settings card', async () => {
    await renderOptions()

    const card = (title: string) =>
      screen.getByRole('heading', { level: 2, name: title }).closest('.options-card') as HTMLElement
    const generalCard = card('General & Appearance')
    const contentCard = card('Export Content Configuration')
    expect(generalCard).toBeTruthy()
    expect(contentCard).toBeTruthy()
    expect(
      generalCard.compareDocumentPosition(contentCard) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy()

    expect(within(generalCard).getByLabelText('UI Theme')).toBeTruthy()
    expect(within(generalCard).getByLabelText('Download Folder Strategy')).toBeTruthy()
    const filenamePanel = within(generalCard)
      .getByText('Filename Pattern')
      .closest('.filename-settings-panel') as HTMLElement
    expect(filenamePanel).toBeTruthy()
    expect(generalCard.contains(filenamePanel)).toBe(true)
    expect(within(contentCard).queryByLabelText('UI Theme')).toBeNull()
    expect(within(contentCard).queryByLabelText('Download Folder Strategy')).toBeNull()
    expect(within(contentCard).queryByText('Filename Pattern')).toBeNull()
  })

  it('sanitizes live filename and custom-folder previews before display', async () => {
    const hostilePattern = 'a<b>:c|d?e*{title}/..\\x'
    const hostileFolder = '../bad:name/..'
    await renderOptions({
      filenamePattern: hostilePattern,
      downloadFolder: 'custom',
      customFolderName: hostileFolder
    })

    const preview = document.querySelector('.filename-preview code')!.textContent!
    const expectedFolder = sanitizeDownloadFolderName(hostileFolder)
    const expectedFile = sanitizeFilename(hostilePattern.replace(/\{title\}/g, 'my-chat'))
    expect(preview).toBe(`Downloads/${expectedFolder}/${expectedFile}.md`)
    // Only the two structural separators remain; no traversal or reserved characters.
    const [downloads, folder, file] = preview.split('/')
    expect(preview.split('/')).toHaveLength(3)
    expect(downloads).toBe('Downloads')
    for (const segment of [folder, file]) expect(segment).not.toMatch(/[<>:"|?*\\]/)
    expect(folder).not.toMatch(/\.\./)
    // The custom-folder input itself is untouched; only the preview is sanitized.
    expect((screen.getByLabelText('Custom Subfolder Name') as HTMLInputElement).value).toBe(
      hostileFolder
    )
  })

  describe('scheduled export controls', () => {
    async function renderSchedule(extra: Record<string, unknown> = {}) {
      const scheduledExport = scheduleWith({ intervalMinutes: 60 })
      scheduledExport.platforms.claude = { ...scheduledExport.platforms.claude, enabled: true }
      await renderOptions({ scheduledExport }, extra)
      // An enabled saved schedule re-opens automatically.
      await screen.findByLabelText('Frequency')
    }

    it('keeps scheduled export collapsed by default and exposes an accessible toggle', async () => {
      await renderOptions()
      const toggle = document.querySelector<HTMLButtonElement>('.schedule-collapse-button')!
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      const detailsId = toggle.getAttribute('aria-controls')!
      expect(document.getElementById(detailsId)).toBeNull()

      fireEvent.click(toggle)
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(document.getElementById(detailsId)!.contains(screen.getByLabelText('Frequency'))).toBe(
        true
      )

      fireEvent.click(toggle)
      expect(document.getElementById(detailsId)).toBeNull()
    })

    it('saves one interval for every platform', async () => {
      await renderSchedule()
      const frequency = screen.getByLabelText('Frequency') as HTMLSelectElement
      expect(frequency.value).toBe('60')
      expect([...frequency.options].map(option => option.textContent)).toEqual([
        'Hourly',
        'Every 6 Hours',
        'Daily',
        'Weekly'
      ])
      fireEvent.change(frequency, { target: { value: '1440' } })
      await waitFor(() => expect(patches.at(-1)?.scheduledExport?.intervalMinutes).toBe(1440))
    })

    it('shows per-platform status, next run and rate-limit pause', async () => {
      const now = Date.now()
      await renderSchedule({
        'scheduledExport-lastRun-chatgpt': now - 60_000,
        scheduledExportStatus: {
          isRunning: false,
          lastRunExported: 0,
          lastRunFailed: 0,
          platformStatuses: {
            chatgpt: { state: 'auth_required', checkedAt: now },
            claude: { state: 'rate_limited', checkedAt: now, retryAt: now + 30 * 60_000 }
          }
        }
      })
      await waitFor(() => expect(screen.getByText(/Next run: /)).toBeTruthy())
      expect(screen.getByText(/Sign-in required/)).toBeTruthy()
      expect(screen.getByText(/Rate limited\. Resumes automatically after/)).toBeTruthy()
    })

    it('saves the per-platform skip-archived and overwrite switches separately', async () => {
      await renderSchedule()
      const skip = screen.getByLabelText('ChatGPT: Skip Already Archived') as HTMLInputElement
      const overwrite = screen.getByLabelText(
        'ChatGPT: Overwrite same-name scheduled files'
      ) as HTMLInputElement
      expect(skip.id).toBe('scheduled-skip-archived-chatgpt')
      expect(overwrite.id).toBe('scheduled-overwrite-existing-chatgpt')
      expect(skip.checked).toBe(true)
      expect(overwrite.checked).toBe(false)

      fireEvent.click(skip)
      await waitFor(() =>
        expect(patches.at(-1)?.scheduledExport?.platforms?.chatgpt).toEqual({
          skipAlreadyExported: false
        })
      )
      fireEvent.click(overwrite)
      await waitFor(() =>
        expect(patches.at(-1)?.scheduledExport?.platforms?.chatgpt).toEqual({
          overwriteExistingFiles: true
        })
      )
      expect(
        (screen.getByLabelText('Claude: Skip Already Archived') as HTMLInputElement).checked
      ).toBe(true)
    })
  })
})
