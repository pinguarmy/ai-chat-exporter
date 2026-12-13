# Contributing to AI Chat Exporter

Read the [README](README.md) for what the project is, the [user guide](docs/user-guide.md) for the behavior you are changing, and [GUIDE.md](GUIDE.md) for the architecture and the provider data-integrity rules.

## Setup

Use Node 22 (`.nvmrc`); npm enforces the supported range through `devEngines`.

```bash
npm ci
npm run dev            # WXT dev mode with the extension loaded (dev:firefox for Firefox)
npm test               # Vitest (node by default; jsdom per file via `// @vitest-environment jsdom`)
npm run lint           # typecheck src and tests, ESLint, Prettier check
npm run format         # apply Prettier
npm run test:coverage  # tests with coverage floors
npm run test:services  # feedback Worker tests (Node 22.5+)
npm run build          # Chrome/Edge, Firefox and source packages
npm run lint:firefox   # web-ext lint of the Firefox package (after build)
npm run test:browser   # Chromium smoke and multilingual PDF check (after build)
```

Source code is layered; ESLint enforces the boundaries described in [src/README.md](src/README.md). Tests mirror that layout ([tests/README.md](tests/README.md)).

## Build and load

`npm run build` produces `ai-chat-exporter.zip` (Chrome Web Store and Edge Add-ons), `ai-chat-exporter-firefox.zip` and, from a clean committed tree, `ai-chat-exporter-source.zip` (Firefox AMO source review; not installable). `scripts/verify-build.js` checks each manifest. Load `build/chrome-mv3/` with **Load unpacked** on `chrome://extensions/`; Firefox uses `build/firefox-mv3/`.

`wxt.config.ts` is the single build configuration; the manifest identity (permissions, host permissions, Firefox add-on id and minimum version) lives in the `manifest` field of `package.json`. UI locale catalogs are generated from `src/core/i18n/locales/` by `npm run i18n:generate` and copied to `catalogs/`. `patches/jspdf+4.2.1.patch` is applied by patch-package on install.

`npm run test:browser` needs Playwright's Chromium (`npx playwright install chromium`, or set `CHROMIUM_PATH`) and Poppler. It never logs into a provider, so it cannot prove a provider integration still works. After changing a parser, load the build and check a real conversation, bulk export, preview, settings and scrolling, and say which providers you tested.

`npm run lint:firefox` fails on any error and on any warning not listed with a reason in `KNOWN_WARNINGS` in `scripts/lint-firefox.mjs`.

## Checks

CI runs, in one job named `Test, lint, and build` (the required check on `main`): lint, tests with coverage, the feedback service tests, `npm audit --omit=dev`, the build, the Firefox lint and the browser checks. Run the same before a release. Publishing is a maintainer task; start with [docs/release-workflow.md](docs/release-workflow.md).

## Pull requests

1. Branch from `main`.
2. Make the change with tests.
3. Run `npm test` and `npm run lint`; for UI or background changes also `npm run build` and `npm run test:browser`.
4. Open a pull request.

## Code style

- TypeScript `strict`, no `any` in source or tests; Prettier formatting.
- Functional React components with hooks; CSS custom properties (no Tailwind).
- Every UI string goes in all locale files under `src/core/i18n/locales/`.
- Provider fixtures follow [docs/provider-fixture-privacy.md](docs/provider-fixture-privacy.md); never commit private chat content.

## Questions?

Open a [Discussion](https://github.com/pinguarmy/ai-chat-exporter/discussions) or an [Issue](https://github.com/pinguarmy/ai-chat-exporter/issues).
