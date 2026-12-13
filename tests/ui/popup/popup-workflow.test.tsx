// @vitest-environment jsdom
/**
 * Popup workflow regression tests (jsdom, real Popup mount, mocked browser APIs).
 *
 * Covers the 1.5.0 popup UX fixes:
 * - A cancelled current export is a neutral notice (not success), survives
 *   time passing, and the button stays immediately retryable.
 * - A successful export reports the real completed download filename and can
 *   reveal the browser download folder via chrome.downloads.showDefaultFolder.
 * - A background manual job lists its failed items (title + category) and
 *   "Retry failed" starts a job with only those ids, while "Resume remaining"
 *   keeps its resume semantics; a cancelled job is labelled as cancelled.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { EXPORT_CANCELLED_MESSAGE } from '../../../src/core/export-cancel'
import { MANUAL_JOB_KEY, type ManualExportJob } from '../../../src/platform/manual-export-job'
import {
  mergeExtensionSettings,
  type Conversation,
  type ConversationListItem
} from '../../../src/core/types'

vi.mock('../../../src/components/ExportOptionsPanel', () => ({ ExportOptionsPanel: () => null }))
vi.mock('../../../src/components/ExportDiagnostics', () => ({ ExportDiagnostics: () => null }))
vi.mock('../../../src/components/ExportCoverage', () => ({ ExportCoverage: () => null }))
vi.mock('../../../src/hooks/use-theme-sync', () => ({ useThemeSync: () => undefined }))
vi.mock('../../../src/hooks/use-locale-sync', () => ({ useLocaleSync: () => undefined }))
vi.mock('../../../src/platform/preview-handoff', () => ({
  storePreviewConversation: vi.fn(async () => undefined)
}))
vi.mock('../../../src/platform/export-download', () => ({ exportConversationFile: vi.fn() }))
vi.mock('../../../src/core/export-markdown', () => ({
  conversationToMarkdown: () => 'Synthetic test content'
}))
vi.mock('../../../src/core/conversation-integrity', () => ({
  analyzeConversationIntegrity: vi.fn(() => ({})),
  conversationIntegrityError: vi.fn(() => 'Integrity error'),
  isConversationExportable: vi.fn(() => true),
  isTranscriptVerified: vi.fn(() => true)
}))

import Popup from '../../../src/popup'
import { exportConversationFile } from '../../../src/platform/export-download'
import { must, storageGetMock } from '../../helpers/chrome-mock'

const exportMock = vi.mocked(exportConversationFile)

const TAB_ID = 7
const TAB_URL = 'https://chatgpt.com/c/synthetic-chat'
const conversation = {
  id: 'c1',
  title: 'Synthetic chat',
  platform: 'chatgpt',
  url: TAB_URL,
  messages: [
    { id: 'u', role: 'user', content: 'Synthetic question' },
    { id: 'a', role: 'assistant', content: 'Synthetic answer' }
  ]
} as unknown as Conversation

function makeJob(overrides: Partial<ManualExportJob> = {}): ManualExportJob {
  return {
    id: 'job-1',
    status: 'done',
    items: [
      { id: 'a', title: 'Archived chat', platform: 'chatgpt' } as ConversationListItem,
      { id: 'b', title: 'Broken chat', platform: 'chatgpt' } as ConversationListItem,
      { id: 'c', title: 'Pending chat', platform: 'chatgpt' } as ConversationListItem
    ],
    settings: mergeExtensionSettings({}),
    completedIds: ['a'],
    failed: [{ id: 'b', category: 'network_error' }],
    updatedAt: 1_700_000_000_000,
    ...overrides
  }
}

type Listener = (...args: unknown[]) => void

type SessionArea = {
  get: ReturnType<typeof vi.fn>
  set: ReturnType<typeof vi.fn>
  remove: ReturnType<typeof vi.fn>
  map: Map<string, unknown>
}

function makeSessionArea(): SessionArea {
  const map = new Map<string, unknown>()
  return {
    map,
    get: vi.fn(async (keys?: string | string[] | null) => {
      if (keys == null) return Object.fromEntries(map)
      const list = Array.isArray(keys) ? keys : [keys]
      return Object.fromEntries(list.filter(key => map.has(key)).map(key => [key, map.get(key)]))
    }),
    set: vi.fn(async (items: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(items)) map.set(key, value)
    }),
    remove: vi.fn(async (keys: string | string[]) => {
      for (const key of Array.isArray(keys) ? keys : [keys]) map.delete(key)
    })
  }
}

const historyItems = [
  { id: 'a', title: 'Archived chat', platform: 'chatgpt' },
  { id: 'b', title: 'Broken chat', platform: 'chatgpt' }
] as unknown as ConversationListItem[]

let currentJob: ManualExportJob | null
let sessionArea: SessionArea
let updatedListeners: Listener[]
let removedListeners: Listener[]
let tabsGet: ReturnType<typeof vi.fn>
let tabsQuery: ReturnType<typeof vi.fn>
type TabMessage = { type?: string; data?: { requestId: string } }
let tabSendMessage: Mock<(id: number, message: TabMessage) => Promise<unknown>>
let tabsCreate: ReturnType<typeof vi.fn>
let runtimeSendMessage: Mock<(message: { type: string }) => Promise<unknown>>
let showDefaultFolder: ReturnType<typeof vi.fn>

function emitUpdated(tabId: number, changeInfo: Record<string, unknown>) {
  for (const listener of [...updatedListeners]) listener(tabId, changeInfo, { id: tabId })
}

beforeEach(() => {
  vi.resetAllMocks()
  currentJob = null
  sessionArea = makeSessionArea()
  updatedListeners = []
  removedListeners = []
  tabsGet = vi.fn(async () => ({ id: TAB_ID, url: TAB_URL }))
  tabsQuery = vi.fn(async () => [{ id: TAB_ID, url: TAB_URL }])
  tabsCreate = vi.fn(async () => ({}))
  showDefaultFolder = vi.fn()
  tabSendMessage = vi.fn(async (_id: number, message: TabMessage) => {
    if (message.type === 'PARSE_CONVERSATION') return { data: conversation }
    if (message.type === 'FETCH_ALL_CONVERSATIONS')
      return { data: historyItems, meta: { source: 'api', complete: true } }
    throw new Error(`Unexpected tab message: ${message.type}`)
  })
  runtimeSendMessage = vi.fn(async (message: { type: string }) => {
    if (message.type === 'START_MANUAL_EXPORT') return { data: currentJob ?? makeJob() }
    if (message.type === 'GET_EXPORTED_CONVERSATION_IDS') return { data: ['a'] }
    return { data: true }
  })
  const makeEvent = (list: Listener[]) => ({
    addListener: (fn: Listener) => {
      list.push(fn)
    },
    removeListener: (fn: Listener) => {
      const index = list.indexOf(fn)
      if (index >= 0) list.splice(index, 1)
    }
  })
  vi.stubGlobal('chrome', {
    tabs: {
      query: tabsQuery,
      get: tabsGet,
      sendMessage: tabSendMessage,
      create: tabsCreate,
      onUpdated: makeEvent(updatedListeners),
      onRemoved: makeEvent(removedListeners)
    },
    runtime: {
      sendMessage: runtimeSendMessage,
      getURL: (path: string) => `chrome-extension://test/${path}`
    },
    downloads: { showDefaultFolder },
    storage: {
      local: {
        get: vi.fn(async () => ({
          settings: { locale: 'en', defaultFormat: 'markdown', archiveBundle: false },
          [MANUAL_JOB_KEY]: currentJob ?? undefined
        }))
      },
      session: sessionArea,
      onChanged: { addListener: vi.fn(), removeListener: vi.fn() }
    }
  })
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.useRealTimers()
  window.history.pushState({}, '', '/')
})

async function openPopup() {
  render(<Popup />)
  await screen.findByText('Synthetic chat')
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Export as Markdown' })).toBeTruthy()
  )
}
function exportButton() {
  // ExportButton's accessible name follows the visible state: after a success
  // it reads "Export Successful"; both names identify the same button.
  return screen.getByRole('button', { name: /Export as Markdown|Export Successful/ })
}

describe('popup current export outcome states', () => {
  it('treats a cancelled export as a neutral, immediately retryable state', async () => {
    exportMock.mockRejectedValueOnce(new Error(EXPORT_CANCELLED_MESSAGE))
    await openPopup()
    fireEvent.click(exportButton())
    await screen.findByText('Export stopped. Completed files were kept.')
    // Cancellation is not a success and must not lock the button.
    expect(screen.queryByText('Export Successful')).toBeNull()
    expect(exportButton()).toHaveProperty('disabled', false)

    // Time passing does not flip the neutral notice or lock the button.
    vi.useFakeTimers()
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    vi.useRealTimers()
    expect(screen.getByText('Export stopped. Completed files were kept.')).toBeTruthy()
    expect(screen.queryByText('Export Successful')).toBeNull()
    expect(exportButton()).toHaveProperty('disabled', false)

    // The user can retry right away; success then reports the real filename.
    exportMock.mockResolvedValueOnce('AI Chat Exports/synthetic-chat.md')
    fireEvent.click(exportButton())
    await screen.findByText('Exported: AI Chat Exports/synthetic-chat.md')
    expect(screen.queryByText('Export stopped. Completed files were kept.')).toBeNull()
  })

  it('keeps the cancel notice when an unrelated tab update re-runs detection, but clears it for a different chat', async () => {
    exportMock.mockRejectedValueOnce(new Error(EXPORT_CANCELLED_MESSAGE))
    await openPopup()
    fireEvent.click(exportButton())
    await screen.findByText('Export stopped. Completed files were kept.')

    // Any tab update (here: another tab) schedules a debounced re-detection of
    // the same chat. It must not wipe the outcome that was just reported.
    const parsesBefore = tabSendMessage.mock.calls.filter(
      ([, m]) => m.type === 'PARSE_CONVERSATION'
    ).length
    act(() => {
      emitUpdated(99, { title: 'Unrelated tab' })
    })
    await waitFor(
      () =>
        expect(
          tabSendMessage.mock.calls.filter(([, m]) => m.type === 'PARSE_CONVERSATION').length
        ).toBe(parsesBefore + 1),
      { timeout: 2000 }
    )
    await act(async () => {
      await Promise.resolve()
    })
    expect(screen.getByText('Export stopped. Completed files were kept.')).toBeTruthy()
    expect(exportButton()).toHaveProperty('disabled', false)

    // Navigating the bound tab to a different chat does reset the outcome.
    const nextUrl = 'https://chatgpt.com/c/another-chat'
    tabsQuery.mockImplementation(async () => [{ id: TAB_ID, url: nextUrl }])
    act(() => {
      emitUpdated(TAB_ID, { url: nextUrl })
    })
    await waitFor(
      () => expect(screen.queryByText('Export stopped. Completed files were kept.')).toBeNull(),
      { timeout: 2000 }
    )
  })

  it('shows the completed download filename and opens the browser download folder on demand', async () => {
    exportMock.mockResolvedValueOnce('AI Chat Exports/synthetic-chat.md')
    await openPopup()
    fireEvent.click(exportButton())
    await screen.findByText('Exported: AI Chat Exports/synthetic-chat.md')

    fireEvent.click(screen.getByRole('button', { name: 'Open download folder' }))
    expect(showDefaultFolder).toHaveBeenCalledTimes(1)

    // Success is a confirmation, not a lockout: the button stays usable.
    expect(exportButton()).toHaveProperty('disabled', false)
  })
})

describe('popup background manual job failures', () => {
  it('lists failed items with titles and retries only those, keeping Resume remaining semantics', async () => {
    currentJob = makeJob()
    await openPopup()

    await screen.findByText('Failed items:')
    expect(screen.getByText('Broken chat')).toBeTruthy()
    expect(screen.getByText('Network error')).toBeTruthy()
    // Completed and pending items are not part of the failure list.
    expect(screen.queryByText('Pending chat')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Retry failed (1)' }))
    await waitFor(() =>
      expect(runtimeSendMessage).toHaveBeenCalledWith({
        type: 'START_MANUAL_EXPORT',
        data: { items: [currentJob!.items[1]], settings: currentJob!.settings }
      })
    )

    fireEvent.click(screen.getByRole('button', { name: 'Resume remaining' }))
    await waitFor(() =>
      expect(runtimeSendMessage).toHaveBeenCalledWith({
        type: 'START_MANUAL_EXPORT',
        data: { resume: true }
      })
    )
  })

  it('labels a cancelled background job as cancelled, not interrupted', async () => {
    currentJob = makeJob({ status: 'cancelled', failed: [] })
    await openPopup()
    await screen.findByText(/Background export/)
    expect(screen.getByText(/Background export/).textContent).toContain('Cancelled')
    expect(screen.getByText(/Background export/).textContent).not.toContain('Interrupted')
  })
})

describe('current-chat orientation and receipt', () => {
  it('uses the same current-chat index token as the download contract', async () => {
    storageGetMock().mockResolvedValue({
      settings: { locale: 'en', filenamePattern: '{index}-{title}' }
    })
    await openPopup()
    expect(screen.getByText(/Will download:/).textContent).toContain('000-Synthetic-chat.md')
  })
  it('makes message selection discoverable and reports preview failures without losing the source', async () => {
    const { storePreviewConversation } = await import('../../../src/platform/preview-handoff')
    await openPopup()
    vi.mocked(storePreviewConversation).mockRejectedValueOnce(new Error('storage full'))
    fireEvent.click(screen.getByRole('button', { name: 'Preview & select messages' }))
    await screen.findByText('Preview is unavailable right now.')
    expect(screen.getByText('Synthetic chat')).toBeTruthy()
    expect(tabsCreate).not.toHaveBeenCalled()
  })
  it('shows a redacted filename receipt and destination before exporting a share copy', async () => {
    const secret = 'sk-SYNTHETICONBOARDINGCREDENTIAL123456'
    tabSendMessage.mockResolvedValue({ data: { ...conversation, title: `Title ${secret}` } })
    storageGetMock().mockResolvedValue({
      settings: { locale: 'en', safeShare: true, filenamePattern: '{title}-{id}' }
    })
    render(<Popup />)
    await screen.findByText(`Title ${secret}`)
    expect(screen.getByText(/Will download:/).textContent).not.toContain(secret)
    expect(screen.getByText(/Destination: Browser default download folder/)).toBeTruthy()
    expect(screen.getByText(/Share copy is on/)).toBeTruthy()
    expect(exportMock).not.toHaveBeenCalled()
  })
})

describe('popup conversation title resolution', () => {
  it('resolves a placeholder title at detection so heading, preflight and download share it, with no extra tab request at click time', async () => {
    const uuidTitle = '3f2a1b9c-6d4e-4f0a-9b8c-7d6e5f4a3b2c'
    tabsQuery.mockResolvedValue([{ id: TAB_ID, url: TAB_URL, title: 'My Lisbon trip - ChatGPT' }])
    const baseTabSend = tabSendMessage.getMockImplementation()!
    tabSendMessage.mockImplementation(async (id: number, message: TabMessage) => {
      if (message.type === 'PARSE_CONVERSATION')
        return { data: { ...conversation, title: uuidTitle } }
      return baseTabSend(id, message)
    })

    render(<Popup />)
    // Detection already resolved the title: the heading and the filename
    // preflight show it before any export click.
    await screen.findByRole('heading', { level: 2, name: 'My Lisbon trip' })
    expect(screen.getByText(/Will download:/).textContent).toContain('My-Lisbon-trip')

    // The download uses the same resolved conversation and does not re-query
    // the tab for a title at click time.
    const tabQueriesBeforeClick = tabsQuery.mock.calls.length
    exportMock.mockResolvedValueOnce('AI Chat Exports/My-Lisbon-trip.md')
    fireEvent.click(exportButton())
    await screen.findByText('Exported: AI Chat Exports/My-Lisbon-trip.md')
    expect(exportMock.mock.calls[0][0]).toEqual(
      expect.objectContaining({ title: 'My Lisbon trip' })
    )
    expect(tabsQuery.mock.calls.length).toBe(tabQueriesBeforeClick)
  })

  it('keeps a real provider title untouched at detection', async () => {
    tabsQuery.mockResolvedValue([{ id: TAB_ID, url: TAB_URL, title: 'Something else - ChatGPT' }])
    await openPopup()
    expect(screen.getByRole('heading', { level: 2, name: 'Synthetic chat' })).toBeTruthy()
    expect(screen.getByText(/Will download:/).textContent).toContain('Synthetic-chat')
  })
})

describe('bulk background export outcome reset', () => {
  it('clears the previous run failure when a new background job starts', async () => {
    await openPopup()
    fireEvent.click(screen.getByRole('button', { name: 'Bulk Export' }))
    fireEvent.click(await screen.findByRole('checkbox', { name: 'Broken chat' }))
    await screen.findByText('Selected 1 · Will export 1 · Skip 0')

    const baseRuntimeSend = runtimeSendMessage.getMockImplementation()!
    let failNextStart = true
    runtimeSendMessage.mockImplementation(async (request: { type: string }) => {
      if (request.type === 'START_MANUAL_EXPORT' && failNextStart)
        return { error: 'Synthetic provider outage' }
      return baseRuntimeSend(request)
    })

    fireEvent.click(screen.getByRole('button', { name: 'Export 1 Selected' }))
    await screen.findByText('Synthetic provider outage')

    failNextStart = false
    fireEvent.click(screen.getByRole('button', { name: 'Export 1 Selected' }))
    // The new background job supersedes the previous run: its failure message
    // must not stay visible next to the new job's status.
    await screen.findByText(/Background export/)
    await waitFor(() => expect(screen.queryByText('Synthetic provider outage')).toBeNull())
  })
})

describe('unverified copy', () => {
  it('saves an unverified chat as a labelled copy, never as a ZIP archive', async () => {
    const integrity = await import('../../../src/core/conversation-integrity')
    vi.mocked(integrity.isConversationExportable).mockReturnValue(false)
    storageGetMock().mockResolvedValue({
      settings: { locale: 'en', defaultFormat: 'markdown', archiveBundle: true }
    })
    exportMock.mockResolvedValueOnce('synthetic-chat-unverified.md')
    render(<Popup />)
    await screen.findByText('Synthetic chat')
    expect(screen.getByText(/This chat could not be verified as complete\./)).toBeTruthy()

    fireEvent.click(await screen.findByRole('button', { name: /Save unverified copy/ }))
    await screen.findByText('Exported: synthetic-chat-unverified.md')
    const [saved, options] = must(exportMock.mock.calls[0])
    expect(saved.sourceCompleteness).toBe('unverified')
    expect(options.archiveBundle).toBe(false)
  })

  it('saves what the page shows when the provider read failed', async () => {
    tabSendMessage.mockImplementation(async (_id: number, message: TabMessage) => {
      if (message.type === 'PARSE_CONVERSATION') return { error: 'Provider API unavailable' }
      if (message.type === 'PARSE_PAGE') return { data: conversation }
      throw new Error(`Unexpected tab message: ${message.type}`)
    })
    exportMock.mockResolvedValueOnce('synthetic-chat-unverified.md')
    render(<Popup />)

    fireEvent.click(await screen.findByRole('button', { name: 'Save what this page shows' }))
    await screen.findByText('Exported: synthetic-chat-unverified.md')
    expect(must(exportMock.mock.calls[0])[0].sourceCompleteness).toBe('unverified')
  })
})
