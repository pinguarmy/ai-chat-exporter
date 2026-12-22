import path from 'node:path'
import { build } from 'esbuild'
import type { Plugin } from 'vite'

/**
 * Turns the scripts of `src/html-runtime/` into text modules.
 *
 * Exported HTML files are self-contained, so the extension carries these scripts
 * as strings: `import code from 'virtual:html-runtime/page'` is the bundled and
 * minified `src/html-runtime/page.ts`. They never run inside the extension.
 */
const PREFIX = 'virtual:html-runtime/'
const DIR = path.resolve(import.meta.dirname, '../src/html-runtime')

export function htmlRuntime(): Plugin {
  return {
    name: 'html-runtime',
    resolveId: source => (source.startsWith(PREFIX) ? `\0${source}` : null),
    async load(id) {
      if (!id.startsWith(`\0${PREFIX}`)) return null
      const result = await build({
        entryPoints: [path.join(DIR, `${id.slice(PREFIX.length + 1)}.ts`)],
        bundle: true,
        write: false,
        metafile: true,
        minify: true,
        format: 'iife',
        target: ['chrome109', 'firefox115', 'safari16'],
        // Non-ASCII text would depend on how the file is decoded.
        charset: 'ascii',
        legalComments: 'none',
        logLevel: 'silent'
      })
      for (const file of Object.keys(result.metafile.inputs)) this.addWatchFile(path.resolve(file))
      return `export default ${JSON.stringify(result.outputFiles[0].text)}`
    }
  }
}
