#!/usr/bin/env node
// Sanity checks for a WXT build: node scripts/verify-build.js <chrome|firefox>

const fs = require('fs')
const path = require('path')

const target = process.argv[2]
if (!['chrome', 'firefox'].includes(target)) {
  throw new Error('Usage: node scripts/verify-build.js <chrome|firefox>')
}

const root = path.join(__dirname, '..')
const buildDir = path.join(root, 'build', `${target}-mv3`)

// U+FDD0..U+FDEF and the last two code points of every plane. Returns the first
// one found in the text, or null.
function firstNoncharacter(text) {
  for (const char of text) {
    const codePoint = char.codePointAt(0)
    if ((codePoint >= 0xfdd0 && codePoint <= 0xfdef) || (codePoint & 0xfffe) === 0xfffe)
      return codePoint
  }
  return null
}

const manifest = JSON.parse(fs.readFileSync(path.join(buildDir, 'manifest.json'), 'utf8'))
const pkg = require('../package.json')

function assert(condition, message) {
  if (!condition) throw new Error(`${target} build: ${message}`)
}

assert(manifest.version === pkg.version, 'manifest version does not match package.json')
assert(!manifest.permissions?.includes('tabs'), 'the broad tabs permission must not return')

// Gemini's image hosts are optional (requested at export time). Adding a
// required host would disable the extension for existing users until they
// approve it, so required hosts must stay exactly the package.json list.
assert(
  JSON.stringify(manifest.host_permissions) === JSON.stringify(pkg.manifest.host_permissions),
  'required host_permissions differ from package.json'
)
for (const origin of ['https://lh3.googleusercontent.com/*', 'https://lh3.google.com/*']) {
  assert(manifest.optional_host_permissions?.includes(origin), `missing optional host ${origin}`)
}

for (const size of [16, 32, 48, 64, 128]) {
  const icon = manifest.icons?.[String(size)]
  assert(icon && fs.existsSync(path.join(buildDir, icon)), `missing ${size}px icon`)
}

for (const page of ['popup.html', 'options.html', 'tabs/preview.html']) {
  assert(fs.existsSync(path.join(buildDir, page)), `missing page ${page}`)
}

// Content scripts run on every provider page and render no UI, so they must
// not bundle the UI message catalogue (src/core/i18n).
const contentScripts = (manifest.content_scripts || []).flatMap(script => script.js || [])
assert(contentScripts.length > 0, 'no content scripts')

// Google AI Mode is injected with activeTab + scripting when the popup opens. A
// declared script would run on every Google search and need a new required host.
const onDemandScript = 'google-ai-mode.js'
assert(fs.existsSync(path.join(buildDir, onDemandScript)), `missing ${onDemandScript}`)
assert(manifest.permissions?.includes('scripting'), 'missing the scripting permission')
assert(
  !(manifest.content_scripts || []).some(script =>
    script.matches?.some(match => /\/\/(?:\*\.|www\.)?google\./.test(match))
  ),
  'no content script may run on Google Search'
)
contentScripts.push(onDemandScript)
for (const file of contentScripts) {
  const source = fs.readFileSync(path.join(buildDir, file), 'utf8')
  assert(!source.includes('Export diagnostics'), `${file} bundles the UI message catalogue`)
  // Chrome refuses to load the whole extension when a content script holds a
  // Unicode noncharacter or a lone surrogate ("It isn't UTF-8 encoded"). The
  // minifier turns '\uffff'-style escapes into the literal character.
  const invalid = firstNoncharacter(source)
  assert(
    invalid === null,
    `${file} contains U+${invalid?.toString(16).toUpperCase()}, which Chrome rejects in content scripts`
  )
}

// Mermaid is large and only needed to render diagrams in extension pages. It
// must be a lazily loaded chunk: never in content scripts or the background
// worker, and never in the statically imported code of any page.
const MERMAID_MARKERS = ['flowchart-elk', 'suppressErrorRendering']
const backgroundFiles = [
  manifest.background?.service_worker,
  ...(manifest.background?.scripts || [])
].filter(Boolean)
for (const file of [...contentScripts, ...backgroundFiles]) {
  const source = fs.readFileSync(path.join(buildDir, file), 'utf8')
  for (const marker of MERMAID_MARKERS)
    assert(!source.includes(marker), `${file} bundles the Mermaid renderer`)
  assert(!/mermaid-render|mermaid\.core/.test(source), `${file} references the Mermaid chunks`)
  // The SVG sanitizer (src/core/svg-sanitize.ts) is for extension pages only.
  assert(!/dompurify/i.test(source), `${file} bundles DOMPurify`)
}

/** Files reached from `file` through static `import`/`export … from` only. */
function staticImportClosure(entry) {
  const seen = new Set()
  const pending = [entry]
  while (pending.length) {
    const file = pending.pop()
    if (seen.has(file)) continue
    seen.add(file)
    const source = fs.readFileSync(path.join(buildDir, file), 'utf8')
    const pattern =
      /(?:^|[;}\s])(?:import|export)\s*(?:[\w$*{}\s,]+?\s*from\s*)?["']([^"']+\.js)["']/g
    for (const match of source.matchAll(pattern)) {
      pending.push(
        path.relative(buildDir, path.resolve(path.dirname(path.join(buildDir, file)), match[1]))
      )
    }
  }
  return seen
}

for (const page of ['popup.html', 'options.html', 'tabs/preview.html']) {
  const html = fs.readFileSync(path.join(buildDir, page), 'utf8')
  const entries = Array.from(html.matchAll(/<script[^>]+src="\/([^"]+\.js)"/g), match => match[1])
  assert(entries.length > 0, `${page} has no module script`)
  for (const entry of entries) {
    for (const file of staticImportClosure(entry)) {
      const source = fs.readFileSync(path.join(buildDir, file), 'utf8')
      for (const marker of MERMAID_MARKERS)
        assert(!source.includes(marker), `${page} loads the Mermaid renderer eagerly via ${file}`)
    }
  }
}

const mermaidChunks = fs
  .readdirSync(path.join(buildDir, 'chunks'))
  .filter(file => /^mermaid\.core-[\w-]+\.js$/.test(file))
assert(mermaidChunks.length === 1, 'expected one lazily loaded mermaid.core chunk')
assert(
  !fs.readdirSync(path.join(buildDir, 'chunks')).some(file => /^elk-/.test(file)),
  'the ELK layout engine must not be bundled (see mermaidWithoutElk in wxt.config.ts)'
)

// Firefox AMO flags very large single files; keep every script below 4 MB.
function listFiles(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? listFiles(full) : [full]
  })
}
for (const file of listFiles(buildDir).filter(file => file.endsWith('.js'))) {
  const size = fs.statSync(file).size
  assert(size < 4 * 1024 * 1024, `${path.relative(buildDir, file)} is ${size} bytes (limit 4 MB)`)
}

if (target === 'firefox') {
  assert(manifest.browser_specific_settings?.gecko?.id, 'missing Firefox add-on id')
  assert(Array.isArray(manifest.background?.scripts), 'missing Firefox background.scripts')
}

console.log(`${target} build verification passed`)
