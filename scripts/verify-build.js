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
const manifest = JSON.parse(fs.readFileSync(path.join(buildDir, 'manifest.json'), 'utf8'))
const pkg = require('../package.json')

function assert(condition, message) {
  if (!condition) throw new Error(`${target} build: ${message}`)
}

assert(manifest.version === pkg.version, 'manifest version does not match package.json')
assert(!manifest.permissions?.includes('tabs'), 'the broad tabs permission must not return')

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
for (const file of contentScripts) {
  const source = fs.readFileSync(path.join(buildDir, file), 'utf8')
  assert(!source.includes('Export diagnostics'), `${file} bundles the UI message catalogue`)
}

if (target === 'firefox') {
  assert(manifest.browser_specific_settings?.gecko?.id, 'missing Firefox add-on id')
  assert(Array.isArray(manifest.background?.scripts), 'missing Firefox background.scripts')
}

console.log(`${target} build verification passed`)
