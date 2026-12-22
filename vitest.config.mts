import { defineConfig } from 'vitest/config'
import { htmlRuntime } from './scripts/html-runtime-plugin.mts'

// Core contract modules carry the export-integrity invariants and keep a
// stricter per-file gate; a lower global floor over all of src/ prevents
// broad decline.
const CORE_CONTRACT_PATTERNS = [
  'src/core/conversation-integrity.ts',
  'src/core/message-references.ts',
  'src/core/scheduled-export.ts',
  'src/platform/download-completion.ts'
]

export default defineConfig({
  plugins: [htmlRuntime()],
  oxc: { jsx: { runtime: 'automatic' } },
  test: {
    globals: true,
    environment: 'node',
    // Exported documents show local dates; pin the zone so expectations are stable.
    env: { TZ: 'UTC' },
    setupFiles: ['tests/setup/i18n-source.ts'],
    include: ['tests/**/*.test.ts', 'tests/**/*.test.tsx'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.ts', 'src/**/*.tsx'],
      exclude: ['src/**/*.d.ts'],
      thresholds: {
        statements: 77,
        branches: 70,
        functions: 79,
        lines: 80,
        ...Object.fromEntries(
          CORE_CONTRACT_PATTERNS.map(pattern => [pattern, { lines: 80, branches: 70 }])
        )
      }
    }
  }
})
