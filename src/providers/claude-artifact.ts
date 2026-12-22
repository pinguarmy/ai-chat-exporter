import type { ConversationArtifact } from '../core/types'
import { documentHeading } from '../core/artifact-document'
import { looksLikeMarkdown } from '../core/markdown-detect'
import { readClaudeCitations } from './claude-activity'
import { claudeChartSvg } from './claude-chart'
import { isJsonRecord, type JsonRecord } from '../core/provider-payload'

/** Languages whose provider display source is kept as an inert artifact. */
const DISPLAY_LANGUAGES = new Set(['html', 'markdown', 'svg'])

function displayArtifact(code: unknown, rawLanguage: unknown): ConversationArtifact | null {
  if (typeof code !== 'string' || !code.trim() || typeof rawLanguage !== 'string') return null
  const language = rawLanguage.toLowerCase()
  if (!DISPLAY_LANGUAGES.has(language)) return null
  return {
    type: language === 'markdown' ? 'document' : language === 'html' ? 'html' : 'code',
    title: `Displayed ${language.toUpperCase()} source`,
    content: code,
    language,
    mimeType:
      language === 'html' ? 'text/html' : language === 'svg' ? 'image/svg+xml' : 'text/markdown'
  }
}

/** Capture provider-exposed display source as inert text, never execute it. */
export function extractClaudeDisplayArtifact(block: JsonRecord): ConversationArtifact | null {
  const displayContent = isJsonRecord(block.display_content) ? block.display_content : undefined
  if (block.type !== 'tool_result' || !displayContent) return null
  if (displayContent.type === 'code_block') {
    // Reported (not captured) shape: { type: 'code_block', code, language }.
    return displayArtifact(displayContent.code, displayContent.language)
  }
  if (displayContent.type !== 'json_block' || typeof displayContent.json_block !== 'string')
    return null
  let display: unknown
  try {
    display = JSON.parse(displayContent.json_block)
  } catch {
    return null
  }
  if (!isJsonRecord(display)) return null
  return displayArtifact(display.code, display.language)
}

/** Infer the exported artifact type from both the Claude tool name and payload. */
export function inferClaudeArtifactType(block: JsonRecord): ConversationArtifact['type'] {
  const input: JsonRecord = isJsonRecord(block.input) ? block.input : {}
  const name = String(block.name || '').toLowerCase()
  const inputType = String(input.type || '').toLowerCase()
  const mimeType = String(input.mimeType || input.mime_type || '').toLowerCase()

  if (
    inputType === 'html' ||
    inputType === 'text/html' ||
    name.includes('html') ||
    mimeType.includes('text/html')
  ) {
    return 'html'
  }
  if (inputType === 'document' || inputType === 'text/markdown' || name.includes('document')) {
    return 'document'
  }
  return 'code'
}

type ArtifactShape = Pick<ConversationArtifact, 'type' | 'language' | 'mimeType'>

function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined
}

/**
 * Map Claude's artifact `type` (a MIME string such as `image/svg+xml` or
 * `application/vnd.ant.react`) onto the exported artifact shape. Returns null
 * for unknown or legacy types so the caller can fall back to the older
 * `html`/`document` inference.
 */
export function mapClaudeArtifactMimeType(
  rawType: unknown,
  rawLanguage?: unknown
): ArtifactShape | null {
  const type = optionalString(rawType)?.toLowerCase()
  const language = optionalString(rawLanguage)
  switch (type) {
    case 'image/svg+xml':
      return { type: 'code', language: 'svg', mimeType: 'image/svg+xml' }
    case 'application/vnd.ant.mermaid':
      return { type: 'code', language: 'mermaid', mimeType: type }
    case 'text/html':
      return { type: 'html', language: 'html', mimeType: 'text/html' }
    case 'text/markdown':
      return { type: 'document', language: 'markdown', mimeType: 'text/markdown' }
    case 'application/vnd.ant.react':
      return { type: 'code', language: language || 'jsx', mimeType: type }
    case 'application/vnd.ant.code':
      return { type: 'code', language, mimeType: type }
    default:
      return null
  }
}

const EXTENSION_LANGUAGES: Record<string, string> = {
  bash: 'bash',
  c: 'c',
  cpp: 'cpp',
  cs: 'csharp',
  css: 'css',
  csv: 'csv',
  go: 'go',
  h: 'c',
  hpp: 'cpp',
  htm: 'html',
  html: 'html',
  java: 'java',
  js: 'javascript',
  json: 'json',
  jsx: 'jsx',
  kt: 'kotlin',
  markdown: 'markdown',
  md: 'markdown',
  mjs: 'javascript',
  mmd: 'mermaid',
  php: 'php',
  py: 'python',
  rb: 'ruby',
  rs: 'rust',
  sh: 'bash',
  sql: 'sql',
  svg: 'svg',
  swift: 'swift',
  toml: 'toml',
  ts: 'typescript',
  tsx: 'tsx',
  txt: 'text',
  xml: 'xml',
  yaml: 'yaml',
  yml: 'yaml'
}

const KNOWN_LANGUAGES = new Set([
  ...Object.keys(EXTENSION_LANGUAGES),
  ...Object.values(EXTENSION_LANGUAGES)
])

function fileShape(fileName: string): ArtifactShape {
  const extension = /\.([a-z0-9]+)$/i.exec(fileName)?.[1]?.toLowerCase() || ''
  const language = EXTENSION_LANGUAGES[extension]
  if (language === 'svg') return mapClaudeArtifactMimeType('image/svg+xml')!
  if (language === 'html') return mapClaudeArtifactMimeType('text/html')!
  if (language === 'markdown') return mapClaudeArtifactMimeType('text/markdown')!
  if (language === 'mermaid') return mapClaudeArtifactMimeType('application/vnd.ant.mermaid')!
  return { type: 'code', language }
}

/** True when markup is one `<svg>` element (optionally after an XML prologue). */
export function isSingleSvgRoot(markup: string): boolean {
  const trimmed = markup
    .trim()
    .replace(/^<\?xml[\s\S]*?\?>\s*/i, '')
    .replace(/^<!--[\s\S]*?-->\s*/, '')
  if (!/^<svg[\s>]/i.test(trimmed) || !/<\/svg>$/i.test(trimmed)) return false
  // A second top-level root would start after the first root closes.
  const opens = trimmed.match(/<svg[\s>]/gi)?.length ?? 0
  const closes = trimmed.match(/<\/svg>/gi)?.length ?? 0
  if (opens !== closes) return false
  let depth = 0
  for (const match of trimmed.matchAll(/<svg[\s>]|<\/svg>/gi)) {
    depth += match[0].startsWith('</') ? -1 : 1
    if (depth === 0 && (match.index ?? 0) + match[0].length < trimmed.length) return false
  }
  return true
}

interface VersionedArtifact {
  artifact: ConversationArtifact
  title: string
  /** Edits since the last full content that could not be applied. */
  unapplied: number
}

function unappliedTitle(title: string, unapplied: number): string {
  if (unapplied === 0) return title
  return `${title} (${unapplied} later ${unapplied === 1 ? 'edit' : 'edits'} could not be applied)`
}

/**
 * Collect Claude artifacts along the active branch, in transcript order.
 *
 * Artifacts carrying an `id` are reconstructed to one final version: `create`
 * and `rewrite` set the content, `update` replaces the first occurrence of
 * `old_str` with `new_str`. An edit that cannot be applied leaves the last good
 * content and is made visible in the title instead of guessing. Artifacts
 * without an id keep one entry per tool call.
 */
export class ClaudeArtifactCollector {
  readonly artifacts: ConversationArtifact[] = []
  /** Edits that had no prior version to apply to (counts only, never content). */
  orphanEdits = 0
  private readonly byId = new Map<string, VersionedArtifact>()
  private readonly toolFiles = new Set<ConversationArtifact>()
  private readonly byPath = new Map<string, ConversationArtifact>()

  /** Add an artifact that needs no reconstruction (uploads, documents). */
  push(artifact: ConversationArtifact): void {
    this.artifacts.push(artifact)
  }

  /** Add one content block: display source or an artifact-producing tool call. */
  addBlock(block: JsonRecord): void {
    const display = extractClaudeDisplayArtifact(block)
    if (display) {
      this.addDisplay(display)
      return
    }
    if (block.type !== 'tool_use' || !isJsonRecord(block.input)) return
    const name = String(block.name || '').toLowerCase()
    const input = block.input
    if (name === 'create_file' || name.endsWith(':create_file')) {
      this.addCreateFile(input.path, input.file_text)
    } else if (name === 'write') {
      this.addCreateFile(input.file_path, input.content)
    } else if (name === 'edit') {
      this.editFile(input)
    } else if (/chart_display(?:_v\d+)?$/.test(name)) {
      const content = claudeChartSvg(input)
      if (content)
        this.addToolFile({
          title: optionalString(input.title) || 'Chart',
          content,
          ...mapClaudeArtifactMimeType('image/svg+xml')!
        })
    } else if (name === 'mcp__claude-artifacts__publish_files') {
      this.namePublished(input)
    } else if (name === 'mcp__claude-artifacts__publish_version') {
      if (typeof input.content === 'string' && input.content.trim())
        this.addToolFile({
          title: optionalString(input.title) || 'Artifact',
          content: input.content,
          ...mapClaudeArtifactMimeType('text/html')!
        })
    } else if (name.endsWith('show_widget')) {
      this.addWidget(input)
    } else if (name.startsWith('mcp__')) {
      // A connector's input is private data, not something Claude made to show.
      return
    } else if (typeof input.id === 'string' && input.id) {
      this.addVersioned(block, input, input.id)
    } else if (typeof input.content === 'string' && input.content) {
      this.artifacts.push(this.legacyArtifact(block, input, input.content))
    }
  }

  private addDisplay(display: ConversationArtifact): void {
    const duplicate = this.artifacts.some(
      artifact =>
        artifact.content === display.content &&
        (this.toolFiles.has(artifact) ||
          (artifact.type === display.type && artifact.language === display.language))
    )
    if (!duplicate) this.artifacts.push(display)
  }

  /** Files and widgets are de-duplicated against display source with identical content. */
  private addToolFile(artifact: ConversationArtifact): void {
    if (
      this.artifacts.some(existing => !existing.uploaded && existing.content === artifact.content)
    )
      return
    this.toolFiles.add(artifact)
    this.artifacts.push(artifact)
  }

  private addCreateFile(rawPath: unknown, text: unknown): void {
    const path = optionalString(rawPath)
    if (!path || typeof text !== 'string' || !text.trim()) return
    const known = this.byPath.get(path)
    if (known) {
      known.content = text
      return
    }
    const fileName = path.split(/[\\/]/).filter(Boolean).pop() || 'File'
    const artifact = { title: fileName, content: text, ...fileShape(fileName) }
    this.addToolFile(artifact)
    if (this.artifacts.includes(artifact)) this.byPath.set(path, artifact)
  }

  /** `Edit` replaces one passage, or every one, of a file written before. */
  private editFile(input: JsonRecord): void {
    const file = this.byPath.get(optionalString(input.file_path) ?? '')
    if (!file || typeof input.old_string !== 'string' || typeof input.new_string !== 'string')
      return
    const pieces = file.content.split(input.old_string)
    if (!input.old_string || pieces.length < 2) {
      this.orphanEdits += 1
      return
    }
    file.content =
      input.replace_all === true
        ? pieces.join(input.new_string)
        : [pieces[0], pieces.slice(1).join(input.old_string)].join(input.new_string)
  }

  /** A published page is known by its title rather than by `index.html`. */
  private namePublished(input: JsonRecord): void {
    const title = optionalString(input.title)
    if (!title || !Array.isArray(input.files)) return
    for (const file of input.files) {
      if (!isJsonRecord(file) || file.as !== 'index.html') continue
      const artifact = this.byPath.get(optionalString(file.path) ?? '')
      if (artifact) artifact.title = title
    }
  }

  private addWidget(input: JsonRecord): void {
    if (typeof input.widget_code !== 'string' || !input.widget_code.trim()) return
    const shape = isSingleSvgRoot(input.widget_code)
      ? mapClaudeArtifactMimeType('image/svg+xml')!
      : mapClaudeArtifactMimeType('text/html')!
    this.addToolFile({
      title: optionalString(input.title) || 'Visual',
      content: input.widget_code,
      ...shape
    })
  }

  private shapeFor(block: JsonRecord, input: JsonRecord): ArtifactShape {
    const mapped = mapClaudeArtifactMimeType(input.type, input.language ?? input.lang)
    if (mapped) return mapped
    const type = inferClaudeArtifactType(block)
    const language = optionalString(input.language) || optionalString(input.lang)
    if (type !== 'html' && !language && looksLikeMarkdown(String(input.content || '')))
      return mapClaudeArtifactMimeType('text/markdown')!
    // The tool's own name ("artifacts") is not a language.
    const name = optionalString(block.name)
    const named = name && KNOWN_LANGUAGES.has(name.toLowerCase()) ? name : undefined
    return {
      type,
      language:
        optionalString(input.language) ||
        optionalString(input.lang) ||
        (type === 'code' ? named : undefined),
      mimeType: optionalString(input.mimeType)
    }
  }

  private legacyArtifact(
    block: JsonRecord,
    input: JsonRecord,
    content: string
  ): ConversationArtifact {
    return {
      title: optionalString(input.title) || documentHeading(content) || 'Artifact',
      content,
      ...this.shapeFor(block, input),
      ...readClaudeCitations(input.md_citations ?? input.citations, content)
    }
  }

  private addVersioned(block: JsonRecord, input: JsonRecord, id: string): void {
    const command = optionalString(input.command)?.toLowerCase()
    const existing = this.byId.get(id)
    const fullContent =
      typeof input.content === 'string' && input.content ? input.content : undefined

    if (command !== 'update' && fullContent !== undefined) {
      // create, rewrite, or an untyped call that carries the full content.
      if (!existing) {
        const artifact = this.legacyArtifact(block, input, fullContent)
        this.byId.set(id, { artifact, title: artifact.title || 'Artifact', unapplied: 0 })
        this.artifacts.push(artifact)
        return
      }
      existing.artifact.content = fullContent
      const cited = readClaudeCitations(input.md_citations ?? input.citations, fullContent)
      existing.artifact.references = cited.references ?? existing.artifact.references
      existing.artifact.citationSpans = cited.citationSpans
      existing.unapplied = 0
      this.refresh(existing, block, input)
      return
    }

    if (command !== 'update') return
    if (!existing) {
      this.orphanEdits += 1
      return
    }
    const oldStr = input.old_str
    const newStr = input.new_str
    const at =
      typeof oldStr === 'string' && oldStr && typeof newStr === 'string'
        ? existing.artifact.content.indexOf(oldStr)
        : -1
    if (at < 0) {
      existing.unapplied += 1
    } else {
      const content = existing.artifact.content
      // Offsets belong to the text before this edit; the sources stay listed.
      delete existing.artifact.citationSpans
      existing.artifact.content =
        content.slice(0, at) + (newStr as string) + content.slice(at + (oldStr as string).length)
    }
    this.refresh(existing, block, input)
  }

  /** Keep the latest title and, when the call names one, the latest type. */
  private refresh(state: VersionedArtifact, block: JsonRecord, input: JsonRecord): void {
    state.title = optionalString(input.title) || state.title
    if (optionalString(input.type) || optionalString(input.language)) {
      const shape = this.shapeFor(block, input)
      state.artifact.type = shape.type
      state.artifact.language = shape.language
      state.artifact.mimeType = shape.mimeType
    }
    state.artifact.title = unappliedTitle(state.title, state.unapplied)
  }
}
