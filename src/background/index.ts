/**
 * Importable background module: runs the worker wiring (see ./start) as an
 * import side effect and re-exports the public surface that tests and other
 * modules use. The extension itself starts the worker from
 * src/entrypoints/background.ts, which calls `startBackground()` directly.
 */
import { startBackground } from './start'

startBackground()

// Public surface kept for tests and other modules.
export { isProviderConversationUrl } from './background-fetch'
export { clearExportedHistory } from './export-history'
export { allowContentScriptSessionStorage } from './lifecycle'
export { handleScheduledExportStop } from './scheduled-export'
