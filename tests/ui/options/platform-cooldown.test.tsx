// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { getDefaultScheduledExportSettings } from '../../../src/core/scheduled-export'
import { t, type MessageKey } from '../../../src/core/i18n'
import type { ExportablePlatform } from '../../../src/core/types'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function renderLedger(rateLimitedUntil: Partial<Record<ExportablePlatform, number>>) {
  vi.stubGlobal('chrome', { runtime: { getManifest: () => ({ version: '0.0.0' }) } })
  const { PlatformScheduleLedger } =
    await import('../../../src/components/options/PlatformScheduleLedger')
  const settings = getDefaultScheduledExportSettings()
  settings.enabled = true
  for (const platform of Object.keys(settings.platforms) as ExportablePlatform[]) {
    settings.platforms[platform].enabled = platform === 'claude'
  }
  render(
    <PlatformScheduleLedger
      scheduleSettings={settings}
      scheduleStatus={null}
      nextRunAt={{ claude: Date.now() + 3_600_000 }}
      rateLimitedUntil={rateLimitedUntil}
      locale="en"
      T={(key: MessageKey) => t(key, 'en')}
      saveScheduleSettings={async () => undefined}
    />
  )
}

describe('provider cooldown in the platform ledger', () => {
  it('says the provider is rate limited and resumes automatically', async () => {
    await renderLedger({ claude: Date.now() + 20 * 60_000 })
    expect(screen.getByText(/Rate limited\. Resumes automatically after/)).toBeTruthy()
  })

  it('shows nothing without an active cooldown', async () => {
    await renderLedger({ claude: Date.now() - 1000 })
    expect(screen.queryByText(/Rate limited\. Resumes automatically/)).toBeNull()
  })
})
