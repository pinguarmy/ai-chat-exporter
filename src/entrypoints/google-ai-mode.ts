import { defineUnlistedScript } from 'wxt/utils/define-unlisted-script'

// Injected on demand by platform/on-demand-parser.ts, never declared in the manifest.
export default defineUnlistedScript(async () => {
  await import('../contents/google-ai-mode-parser')
})
