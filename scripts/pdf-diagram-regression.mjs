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
 * Mermaid cases render ```mermaid fences and a Claude mermaid artifact with the
 * bundled library (the same lazy renderer the extension uses). Their sources
 * colour two shapes pure red and pure blue (`style`, `rect rgb(...)`), so the
 * same pixel check applies, and the labels are read back from the sanitized SVG
 * in the generated HTML: they must be SVG text that survived sanitization.
 * Invalid syntax and images-off must leave the source as a code listing.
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

const FLOWCHART = [
  'flowchart TD',
  '  A[Start here] --> B{Is it ok?}',
  '  B -->|Yes| C[Ship it]',
  '  B -->|No| D[Fix bug]',
  '  style C fill:#ff0000',
  '  style D fill:#0000ff'
].join('\n')
const SEQUENCE = [
  'sequenceDiagram',
  '  rect rgb(255, 0, 0)',
  '  Alice->>Bob: Hello Bob',
  '  end',
  '  rect rgb(0, 0, 255)',
  '  Bob-->>Alice: Hi Alice',
  '  end'
].join('\n')
const fence = code => `Here is the diagram:\n\n\`\`\`mermaid\n${code}\n\`\`\`\n\nThat is all.`
/** Diagram types whose labels must survive (no colour markers: theme colours only). */
const LABEL_ONLY = {
  class: [
    'classDiagram\n  class Animal {\n    +String name\n    +eat() void\n  }\n  Animal <|-- Duck',
    ['Animal', 'Duck', '+String name']
  ],
  state: [
    'stateDiagram-v2\n  [*] --> Idle\n  Idle --> Running : start\n  Running --> [*]',
    ['Idle', 'Running', 'start']
  ],
  er: ['erDiagram\n  CUSTOMER ||--o{ ORDER : places', ['CUSTOMER', 'ORDER', 'places']],
  gantt: [
    'gantt\n  title Release plan\n  dateFormat YYYY-MM-DD\n  section Build\n  Write code :a1, 2024-01-01, 3d',
    ['Release plan', 'Write code']
  ],
  pie: ['pie title Pets adopted\n  "Dogs" : 386\n  "Cats" : 85', ['Pets adopted', 'Dogs', 'Cats']]
}

/** A large flat-colour picture; `#ace-max-width` is the display-width hint. */
const swatch = (fill, width) =>
  `![swatch](data:image/svg+xml;base64,${Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800"><rect width="1200" height="800" fill="${fill}"/></svg>`
  ).toString('base64')}#ace-max-width=${width})`
/** Two cards side by side, as a ChatGPT Intelligent UI grid is rendered. */
const LAYOUT_GRID = [
  'Two cards:',
  '',
  '|  |  |',
  '| --- | --- |',
  `| ${swatch('#ff0000', 200)}<br>**Left card**<br>first | ${swatch('#0000ff', 200)}<br>**Right card**<br>second |`,
  '',
  'After the grid.'
].join('\n')

const CASES = [
  {
    id: 'layout-grid',
    content: LAYOUT_GRID,
    painted: true,
    // 200 CSS px wide at 3:2 is about 150 x 100 pt; unbounded it would fill a column.
    sideBySide: { minPixels: 8000, maxPixels: 22000 }
  },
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
  },
  {
    id: 'mermaid-flowchart',
    mermaid: true,
    content: fence(FLOWCHART),
    labels: ['Start here', 'Is it ok?', 'Ship it', 'Fix bug', 'Yes', 'No'],
    painted: true
  },
  {
    id: 'mermaid-sequence',
    mermaid: true,
    content: fence(SEQUENCE),
    labels: ['Alice', 'Bob', 'Hello Bob', 'Hi Alice'],
    painted: true
  },
  {
    id: 'mermaid-artifact',
    mermaid: true,
    content: 'See the artifact.',
    artifacts: [{ type: 'code', title: 'Flow', content: FLOWCHART, language: 'mermaid' }],
    labels: ['Start here', 'Ship it'],
    painted: true
  },
  {
    id: 'mermaid-invalid',
    mermaid: true,
    content: fence('flowchart TD\n  A[Start --> (((\n  style A fill:#ff0000'),
    painted: false,
    source: 'flowchart TD'
  },
  {
    id: 'mermaid-images-off',
    mermaid: true,
    content: fence(FLOWCHART),
    options: { includeImages: false },
    painted: false,
    source: 'flowchart TD'
  },
  ...Object.entries(LABEL_ONLY).map(([id, [code, labels]]) => ({
    id: `mermaid-${id}`,
    mermaid: true,
    content: fence(code),
    labels,
    painted: null
  }))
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
  const width = Number(header[1])
  let red = 0
  let blue = 0
  /** Bounding box [left, top, right, bottom] of each marker colour. */
  const boxes = { red: [Infinity, Infinity, -1, -1], blue: [Infinity, Infinity, -1, -1] }
  const grow = (box, pixel) => {
    const x = pixel % width
    const y = Math.floor(pixel / width)
    box[0] = Math.min(box[0], x)
    box[1] = Math.min(box[1], y)
    box[2] = Math.max(box[2], x)
    box[3] = Math.max(box[3], y)
  }
  for (let i = 0; i + 2 < data.length; i += 3) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]]
    if (r > 200 && g < 60 && b < 60) {
      red++
      grow(boxes.red, i / 3)
    }
    if (b > 200 && r < 60 && g < 60) {
      blue++
      grow(boxes.blue, i / 3)
    }
  }
  return { red, blue, boxes }
}

const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'ai-chat-exporter-pdf-diagram-'))
const bundlePath = path.join(workDir, 'export-pdf.bundle.js')
const entryPath = path.join(workDir, 'entry.ts')
await fsp.writeFile(
  entryPath,
  [
    `export * from ${JSON.stringify(path.join(repoRoot, 'src/core/export-pdf.ts'))}`,
    `export { prerenderMermaidDiagrams } from ${JSON.stringify(path.join(repoRoot, 'src/core/mermaid-diagram.ts'))}`,
    `export { loadMermaidRenderer } from ${JSON.stringify(path.join(repoRoot, 'src/core/mermaid-render.ts'))}`
  ].join('\n')
)
run(path.join(repoRoot, 'node_modules/.bin/esbuild'), [
  entryPath,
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
  const bodyNodesBefore = await page.evaluate(() => document.body.querySelectorAll('*').length)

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
    if (testCase.mermaid) {
      // The same pre-render + HTML path exportToPdfBlob takes; read the labels
      // back from the sanitized SVG of each diagram figure.
      const figures = await page.evaluate(
        async ([conv, opts]) => {
          const rendered = await window.PdfExport.prerenderMermaidDiagrams(conv, opts, () =>
            window.PdfExport.loadMermaidRenderer()
          )
          const html = window.PdfExport.conversationToHtml(conv, opts, {
            renderedDiagrams: rendered
          })
          const doc = new DOMParser().parseFromString(html, 'text/html')
          return Array.from(doc.querySelectorAll('figure.image.diagram img'), img => {
            const base64 = img.getAttribute('src').split(',')[1]
            const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0))
            const svg = new DOMParser().parseFromString(
              new TextDecoder().decode(bytes),
              'image/svg+xml'
            )
            return {
              texts: Array.from(svg.querySelectorAll('text'), text =>
                text.textContent.replace(/\s+/g, ' ').trim()
              ),
              foreignObjects: svg.getElementsByTagName('foreignObject').length
            }
          })
        },
        [conversation, options]
      )
      const expectFigure = testCase.painted !== false
      if (expectFigure && figures.length !== 1)
        failures.push(`expected one diagram figure, found ${figures.length}`)
      if (!expectFigure && figures.length) failures.push('a diagram figure was rendered')
      const texts = figures.flatMap(figure => figure.texts)
      for (const label of testCase.labels || [])
        if (!texts.includes(label)) failures.push(`label "${label}" missing from the SVG text`)
      if (figures.some(figure => figure.foreignObjects))
        failures.push('foreignObject survived sanitization')
    }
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
      if (testCase.painted === false && (pixels.red > 0 || pixels.blue > 0))
        failures.push(`diagram painted with images off (red ${pixels.red}, blue ${pixels.blue})`)
      if (testCase.sideBySide && painted) {
        const { minPixels, maxPixels } = testCase.sideBySide
        const [redBox, blueBox] = [pixels.boxes.red, pixels.boxes.blue]
        for (const [name, count] of [
          ['red', pixels.red],
          ['blue', pixels.blue]
        ])
          if (count < minPixels || count > maxPixels)
            failures.push(`${name} picture is ${count} px, outside ${minPixels}-${maxPixels}`)
        if (redBox[2] >= blueBox[0]) failures.push('the two cards are not side by side')
        if (Math.abs(redBox[1] - blueBox[1]) > 2) failures.push('the two cards are not aligned')
        for (const label of ['Left card', 'Right card', 'After the grid.'])
          if (!layer.includes(label)) failures.push(`"${label}" missing from the text layer`)
        if (/<br|ace-max-width/.test(layer)) failures.push('layout markup leaked into the text')
      }
      if (testCase.painted && !testCase.artifacts && /<svg/.test(layer))
        failures.push('SVG markup leaked into the text layer')
      if (testCase.mermaid) {
        // Longest line of the fenced source, e.g. `A[Start here] --> B{Is it ok?}`.
        const fenced = /```mermaid\n([\s\S]*?)\n```/.exec(testCase.content)?.[1] ?? ''
        const sourceLine = fenced
          .split('\n')
          .map(line => line.trim())
          .sort((a, b) => b.length - a.length)[0]
        const hasSource = Boolean(sourceLine && layer.includes(sourceLine))
        if (testCase.source && !layer.includes(testCase.source))
          failures.push('the Mermaid source should stay readable as code')
        if (testCase.painted !== false && !testCase.artifacts && hasSource)
          failures.push('Mermaid source leaked into the text layer of a rendered diagram')
        if (testCase.artifacts && !layer.includes('flowchart TD'))
          failures.push('the artifact source listing is missing')
      } else if (!testCase.painted && !/<svg viewBox/.test(layer))
        failures.push('with images off the SVG source should stay readable as code')
    }
    results.push({ id: testCase.id, pixels, failures })
  }
  // Every Mermaid layout host is removed again: bulk exports must not leak nodes.
  const bodyNodesAfter = await page.evaluate(() => document.body.querySelectorAll('*').length)
  if (bodyNodesAfter !== bodyNodesBefore)
    results.push({
      id: 'dom-cleanup',
      pixels: {},
      failures: [`document grew from ${bodyNodesBefore} to ${bodyNodesAfter} elements`]
    })
  if (pageErrors.length) results.push({ id: 'page', pixels: {}, failures: pageErrors })
} finally {
  await browser.close()
  await fsp.rm(workDir, { recursive: true, force: true })
}

for (const result of results) {
  console.log(
    `${result.failures.length ? 'FAIL' : 'ok  '} ${result.id.padEnd(20)} red ${result.pixels.red ?? '-'} blue ${result.pixels.blue ?? '-'}`
  )
  for (const failure of result.failures) console.log(`       ${failure}`)
}
if (results.some(result => result.failures.length)) {
  console.error('PDF diagram regression failed')
  process.exitCode = 1
}
