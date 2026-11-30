import { it, expect, vi } from 'vitest'
import { getDefaultScheduledExportSettings } from '../../src/core/scheduled-export'
import { persistSettingsPatch, settingsDifference } from '../../src/platform/settings-store'
import { createStorageArea } from '../helpers/chrome-mock'
interface StoredSettings {
  includeImages: boolean
  includeCodeBlocks: boolean
  scheduledExport: {
    enabled: boolean
    platforms: { chatgpt: { enabled: boolean; maxPerRun: number } }
  }
}

it('merges concurrent contexts and nested schedule fields without losing unrelated updates', async () => {
  let settings: StoredSettings = {
    includeImages: true,
    includeCodeBlocks: true,
    scheduledExport: { enabled: true, platforms: { chatgpt: { enabled: true, maxPerRun: 20 } } }
  }
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async () => ({ settings }),
        set: async (value: { settings: StoredSettings }) => {
          await Promise.resolve()
          settings = value.settings
        }
      }
    }
  })
  await Promise.all([
    persistSettingsPatch({ includeImages: false }),
    persistSettingsPatch({ includeCodeBlocks: false }),
    persistSettingsPatch({ scheduledExport: { platforms: { chatgpt: { maxPerRun: 10 } } } })
  ])
  expect(settings.includeImages).toBe(false)
  expect(settings.includeCodeBlocks).toBe(false)
  expect(settings.scheduledExport.platforms.chatgpt).toEqual({ enabled: true, maxPerRun: 10 })
  expect(settingsDifference({ a: 1, b: { c: 2, d: 3 } }, { a: 1, b: { c: 4, d: 3 } })).toEqual({
    b: { c: 4 }
  })
  await expect(persistSettingsPatch({ badField: 'x' })).rejects.toThrow('Unknown settings field')
  vi.unstubAllGlobals()
})

it('resolves a patch only after its write is durable, and a failed write does not block later patches', async () => {
  let settings: Record<string, unknown> = { includeImages: true }
  let failNext = true
  const order: string[] = []
  vi.stubGlobal('chrome', {
    storage: {
      local: {
        get: async () => ({ settings }),
        set: async (value: { settings: Record<string, unknown> }) => {
          if (failNext) {
            failNext = false
            throw new Error('quota')
          }
          await new Promise(resolve => setTimeout(resolve, 5))
          settings = value.settings
          order.push('written')
        }
      }
    }
  })
  await expect(persistSettingsPatch({ includeImages: false })).rejects.toThrow('quota')
  expect(settings.includeImages).toBe(true)
  const first = persistSettingsPatch({ includeCodeBlocks: false }).then(() => order.push('first'))
  const second = persistSettingsPatch({ theme: 'dark' }).then(() => order.push('second'))
  await Promise.all([first, second])
  expect(order).toEqual(['written', 'first', 'written', 'second'])
  expect(settings).toMatchObject({ includeCodeBlocks: false, theme: 'dark' })
  vi.unstubAllGlobals()
})

it('pauses an explicit recent opt-out against current storage even when a stale tab omitted enabled', async () => {
  const schedule = getDefaultScheduledExportSettings()
  schedule.enabled = true
  Object.assign(schedule.platforms.chatgpt, { recentChangedOnly: true, enabled: false })
  const staleTab = structuredClone(schedule)
  const stored = { settings: { scheduledExport: schedule } }
  const local = createStorageArea(stored, { clone: true })
  vi.stubGlobal('chrome', { storage: { local } })
  try {
    await persistSettingsPatch({
      scheduledExport: { platforms: { chatgpt: { enabled: true }, claude: { enabled: true } } }
    })
    expect(stored.settings.scheduledExport.platforms.chatgpt.enabled).toBe(true)

    const optOut = structuredClone(staleTab)
    optOut.platforms.chatgpt.recentChangedOnly = false
    const patch = { scheduledExport: settingsDifference(staleTab, optOut) }
    expect(patch).toEqual({
      scheduledExport: { platforms: { chatgpt: { recentChangedOnly: false } } }
    })
    await persistSettingsPatch(patch)
    expect(stored.settings.scheduledExport).toMatchObject({
      enabled: true,
      platforms: {
        chatgpt: { recentChangedOnly: false, enabled: false },
        claude: { enabled: true }
      }
    })

    await persistSettingsPatch({
      scheduledExport: { platforms: { chatgpt: { enabled: true, recentChangedOnly: false } } }
    })
    expect(stored.settings.scheduledExport.platforms.chatgpt).toMatchObject({
      enabled: true,
      recentChangedOnly: false
    })
  } finally {
    vi.unstubAllGlobals()
  }
})

it.each([
  { previousRecent: true, formerLimit: 2, expectedRecentLimit: 2 },
  { previousRecent: false, formerLimit: 1, expectedRecentLimit: 3 }
])(
  'persists the effective recent cap independently of legacy edits',
  async ({ previousRecent, formerLimit, expectedRecentLimit }) => {
    const schedule = getDefaultScheduledExportSettings()
    const chatgpt = schedule.platforms.chatgpt
    chatgpt.recentChangedOnly = previousRecent
    chatgpt.maxPerRun = formerLimit
    delete chatgpt.recentMaxPerRun
    const stored = { settings: { scheduledExport: schedule } }
    const local = createStorageArea(stored, { clone: true })
    vi.stubGlobal('chrome', { storage: { local } })
    try {
      await persistSettingsPatch({
        scheduledExport: { platforms: { chatgpt: { recentChangedOnly: !previousRecent } } }
      })
      expect(stored.settings.scheduledExport.platforms.chatgpt).toMatchObject({
        recentMaxPerRun: expectedRecentLimit,
        maxPerRun: formerLimit
      })

      await persistSettingsPatch({
        scheduledExport: { platforms: { chatgpt: { maxPerRun: 20, recentChangedOnly: true } } }
      })
      expect(stored.settings.scheduledExport.platforms.chatgpt).toMatchObject({
        recentMaxPerRun: expectedRecentLimit,
        maxPerRun: 20
      })
    } finally {
      vi.unstubAllGlobals()
    }
  }
)
