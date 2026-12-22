import { readdirSync } from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'
import { defineConfig } from 'wxt'
import pkg from './package.json'
import { htmlRuntime } from './scripts/html-runtime-plugin.mts'

/**
 * WXT build configuration.
 *
 * The manifest identity (permissions, host permissions, Firefox gecko id and
 * minimum version, locale, homepage) lives in the `manifest` field of
 * package.json so that `scripts/verify-build.js` and the manifest contract
 * tests check the exact same source this file builds from.
 *
 * Output layout (build/<browser>-mv3/) is consumed by scripts/build-all.sh,
 * scripts/verify-build.js, scripts/lint-firefox.mjs and the browser smoke tests.
 */

const CATALOG_DIR = path.resolve(__dirname, 'src/core/i18n/generated')

/**
 * Mermaid (loaded lazily by src/core/mermaid-render.ts) bundles the ELK layout
 * engine, about 1.5 MB of JavaScript that only diagrams explicitly asking for
 * `layout: elk` / `flowchart-elk` use. Resolve that lazy chunk to Mermaid's
 * default dagre layout instead, as Mermaid's own tiny build does, so the
 * package stays small; such diagrams still render, with dagre's layout.
 */
function mermaidWithoutElk(): Plugin {
  const chunkPattern = /^\.\/elk-[\w-]+\.mjs$/
  return {
    name: 'mermaid-without-elk',
    enforce: 'pre',
    resolveId(source, importer) {
      if (!importer || !chunkPattern.test(source)) return null
      const dir = path.dirname(importer)
      if (!dir.replaceAll('\\', '/').includes('/node_modules/mermaid/dist/')) return null
      const dagre = readdirSync(dir).find(file => /^dagre-[\w-]+\.mjs$/.test(file))
      if (!dagre) throw new Error('mermaid-without-elk: dagre layout chunk not found')
      return path.join(dir, dagre)
    }
  }
}

const { browser_specific_settings: browserSpecificSettings, ...shared } = pkg.manifest

export default defineConfig({
  srcDir: 'src',
  outDir: 'build',
  modules: ['@wxt-dev/module-react'],
  vite: () => ({ plugins: [mermaidWithoutElk(), htmlRuntime()] }),
  // Imports stay explicit (see src/README.md); no auto-import globals.
  imports: false,
  // WXT defaults Firefox to MV2; this extension ships MV3 everywhere.
  manifestVersion: 3,
  manifest: ({ browser }) => {
    const firefox = browser === 'firefox'
    return {
      name: pkg.displayName,
      description: pkg.description,
      author: pkg.author,
      ...shared,
      // Chrome/Edge store manifests have never carried Gecko settings.
      ...(firefox && {
        browser_specific_settings: {
          gecko: {
            ...browserSpecificSettings.gecko,
            data_collection_permissions: { required: ['none'] }
          }
        }
      })
    }
  },
  hooks: {
    // UI locale catalogues are plain assets fetched on demand by core/i18n from
    // /catalogs/<locale>.catalog (see the note in src/core/i18n/index.ts).
    'build:publicAssets': (_wxt, files) => {
      for (const name of readdirSync(CATALOG_DIR).filter(file => file.endsWith('.catalog'))) {
        files.push({ absoluteSrc: path.join(CATALOG_DIR, name), relativeDest: `catalogs/${name}` })
      }
    },
    // The popup <title> stays (it is the page title); the manifest keeps the
    // browser's own default action tooltip, which is the localized extension name.
    'build:manifestGenerated': (_wxt, manifest) => {
      if (manifest.action) delete manifest.action.default_title
    },
    // The preview page keeps its historical tabs/preview.html URL.
    'entrypoints:found': (_wxt, infos) => {
      for (const info of infos) {
        if (info.type === 'unlisted-page' && info.name === 'preview') info.name = 'tabs/preview'
      }
    }
  }
})
