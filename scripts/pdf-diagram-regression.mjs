#!/usr/bin/env node

/**
 * SVG diagrams in PDF export, through the production exporter in headless
 * Chromium. Each case exports a synthetic conversation whose assistant answer
 * holds SVG text (bare markup, a ```svg fence, a Claude SVG artifact) and checks:
 *
 *   - the export finishes (a tainted canvas would throw on toDataURL/getImageData);
 *   - a Poppler render of page 1 contains the diagram's two marker colours
 *     (pure red and pure blue, which nothing else in the page style uses), so
 *     html2canvas really painted the data:image/svg+xml <img>;
 *   - the hidden text layer does not contain escaped `<svg` markup;
 *   - with images off, no diagram is painted.
 *
 * Synthetic data only; it never opens a provider session or reads credentials.
 *
 * Usage: node scripts/pdf-diagram-regression.mjs [--out DIR]
 */

import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { extractPdfTextObjects } from './lib/pdf-text-layer.mjs'

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const outIndex = args.indexOf('--out')
const outDir = outIndex >= 0 ? args[outIndex + 1] : undefined
const pdftoppm = process.env.PDFTOPPM_BIN || 'pdftoppm'
if (spawnSync(pdftoppm, ['-v']).error) {
  console.error(`${pdftoppm} (Poppler) is required for the PDF diagram regression.`)
  process.exit(2)
}

const DIAGRAM = [
  '<svg viewBox="0 0 320 120" font-family="sans-serif">',
  '  <rect x="10" y="20" width="120" height="80" rx="8" fill="#ff0000"/>',
  '',
  '  <circle cx="240" cy="60" r="45" fill="#0000ff"/>',
  '  <path d="M130 60 L195 60" stroke="#111" stroke-width="3"/>',
  '  <text x="70" y="65" text-anchor="middle" fill="#fff">Start</text>',
  '</svg>'
].join('\n')

const CASES = [
  { id: 'bare', content: `Here is the flow:\n${DIAGRAM}\nThat is all.`, painted: true },
  { id: 'fenced', content: `Diagram:\n\n\`\`\`svg\n${DIAGRAM}\n\`\`\`\n`, painted: true },
  {
    id: 'no-code-blocks',
    content: `Diagram:\n\n\`\`\`svg\n${DIAGRAM}\n\`\`\`\n`,
    options: { includeCodeBlocks: false },
    painted: true
  },
  {
    id: 'artifact',
    content: 'See the artifact.',
    artifacts: [{ type: 'image', title: 'Flow', content: DIAGRAM, mimeType: 'image/svg+xml' }],
    painted: true
  },
  {
    id: 'images-off',
    content: `Here is the flow:\n${DIAGRAM}\nThat is all.`,
    options: { includeImages: false },
    painted: false
  }
]

function run(command, commandArgs) {
  return execFileSync(command, commandArgs, {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    maxBuffer: 128 * 1024 * 1024
  })
}

/** Count strongly red and strongly blue pixels in a binary P6 render. */
function markerPixels(buffer) {
  const header = buffer
    .subarray(0, 64)
    .toString('latin1')
    .match(/^P6\s+(\d+)\s+(\d+)\s+255\s/)
  if (!header) throw new Error('Unexpected pdftoppm colour output')
  const data = buffer.subarray(header[0].length)
  let red = 0
  let blue = 0
  for (let i = 0; i + 2 < data.length; i += 3) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    if (r > 200 && g < 60 && b < 60) red++
    if (b > 200 && r < 60 && g < 60) blue++
  }
  return { red, blue }
}

const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ai-chat-exporter-pdf-diagram-'))
const bundlePath = path.join(workDir, 'export-pdf.bundle.js')
run(path.join(repoRoot, 'node_modules/.bin/esbuild'), [
  path.join(repoRoot, 'src/core/export-pdf.ts'),
  '--bundle',
  '--format=iife',
  '--global-name=PdfExport',
  '--platform=browser',
  '--target=es2020',
  '--define:import.meta.url=location.href',
  `--outfile=${bundlePath}`,
  '--log-level=error'
])

const browser = await chromium.launch({
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
})
const results = []
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 900 } })
  const pageErrors = []
  page.on('pageerror', error => pageErrors.push(error.message))
  const pagePath = path.join(workDir, 'render.html')
  await fsp.writeFile(
    pagePath,
    '<!doctype html><meta charset="utf-8"><body><script src="export-pdf.bundle.js"></script></body>'
  )
  await page.goto(pathToFileURL(pagePath).href)
  if (outDir) await fsp.mkdir(outDir, { recursive: true })

  for (const testCase of CASES) {
    const at = Date.UTC(2026, 0, 2, 3, 4, 5)
    const conversation = {
      id: `diagram-${testCase.id}`,
      title: `Diagram ${testCase.id}`,
      url: 'https://example.invalid/c/diagram',
      platform: testCase.artifacts ? 'claude' : 'chatgpt',
      createdAt: at,
      messages: [
        { id: 'u', role: 'user', content: 'Draw the flow', timestamp: at },
        { id: 'a', role: 'assistant', content: testCase.content, timestamp: at + 4000 }
      ],
      artifacts: testCase.artifacts
    }
    const options = {
      format: 'pdf',
      includeMetadata: true,
      includeCodeBlocks: true,
      includeImages: true,
      exportArtifacts: true,
      pdfStyle: 'minimal',
      pdfTextLayer: true,
      showMessageTimestamps: true,
      ...testCase.options
    }
    const failures = []
    let base64 = ''
    try {
      base64 = await page.evaluate(
        async ([conv, opts]) => {
          const blob = await window.PdfExport.exportToPdfBlob(conv, opts)
          const bytes = new Uint8Array(await blob.arrayBuffer())
          let binary = ''
          for (let i = 0; i < bytes.length; i += 0x8000) {
            binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
          }
          return btoa(binary)
        },
        [conversation, options]
      )
    } catch (error) {
      failures.push(`export failed: ${error.message.split('\n')[0]}`)
    }
    let pixels = { red: 0, blue: 0 }
    if (base64) {
      const pdfBytes = Buffer.from(base64, 'base64')
      const pdfPath = path.join(outDir || workDir, `${testCase.id}.pdf`)
      await fsp.writeFile(pdfPath, pdfBytes)
      const base = path.join(workDir, testCase.id)
      run(pdftoppm, ['-r', '72', '-f', '1', '-l', '1', '-singlefile', pdfPath, base])
      pixels = markerPixels(await fsp.readFile(`${base}.ppm`))
      if (outDir) {
        run(pdftoppm, [
          '-png',
          '-r',
          '72',
          '-f',
          '1',
          '-l',
          '1',
          pdfPath,
          path.join(outDir, testCase.id)
        ])
      }
      const layer = extractPdfTextObjects(pdfBytes)
        .map(item => item.text)
        .join('\n')
      // The diagram rect is 120x80 user units; even scaled down it covers far
      // more than 500 pixels at 72 dpi.
      const painted = pixels.red > 500 && pixels.blue > 500
      if (testCase.painted && !painted)
        failures.push(`diagram not painted (red ${pixels.red}, blue ${pixels.blue} px)`)
      if (!testCase.painted && (pixels.red > 0 || pixels.blue > 0))
        failures.push(`diagram painted with images off (red ${pixels.red}, blue ${pixels.blue})`)
      if (testCase.painted && !testCase.artifacts && /<svg/.test(layer))
        failures.push('SVG markup leaked into the text layer')
      if (!testCase.painted && !/<svg viewBox/.test(layer))
        failures.push('with images off the SVG source should stay readable as code')
    }
    results.push({ id: testCase.id, pixels, failures })
  }
  if (pageErrors.length) results.push({ id: 'page', pixels: {}, failures: pageErrors })
} finally {
  await browser.close()
  await fsp.rm(workDir, { recursive: true, force: true })
}

for (const result of results) {
  console.log(
    `${result.failures.length ? 'FAIL' : 'ok  '} ${result.id.padEnd(16)} red ${result.pixels.red ?? '-'} blue ${result.pixels.blue ?? '-'}`
  )
  for (const failure of result.failures) console.log(`       ${failure}`)
}
if (results.some(result => result.failures.length)) {
  console.error('PDF diagram regression failed')
  process.exitCode = 1
}
