/**
 * File extensions for artifacts written into an archive, so `assets/` holds
 * files that open in the right application instead of `.txt` for everything.
 */
import type { ConversationArtifact } from './types'

const LANGUAGE_EXTENSIONS: Record<string, string> = {
  svg: 'svg',
  html: 'html',
  htm: 'html',
  xml: 'xml',
  markdown: 'md',
  md: 'md',
  mermaid: 'mmd',
  mmd: 'mmd',
  javascript: 'js',
  js: 'js',
  jsx: 'jsx',
  typescript: 'ts',
  ts: 'ts',
  tsx: 'tsx',
  react: 'jsx',
  python: 'py',
  py: 'py',
  java: 'java',
  kotlin: 'kt',
  swift: 'swift',
  c: 'c',
  cpp: 'cpp',
  'c++': 'cpp',
  csharp: 'cs',
  'c#': 'cs',
  cs: 'cs',
  go: 'go',
  golang: 'go',
  rust: 'rs',
  rs: 'rs',
  ruby: 'rb',
  rb: 'rb',
  php: 'php',
  css: 'css',
  scss: 'scss',
  json: 'json',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  sql: 'sql',
  bash: 'sh',
  sh: 'sh',
  shell: 'sh',
  zsh: 'sh',
  powershell: 'ps1',
  r: 'r',
  lua: 'lua',
  dart: 'dart',
  scala: 'scala',
  latex: 'tex',
  tex: 'tex',
  csv: 'csv',
  text: 'txt',
  plaintext: 'txt',
  txt: 'txt'
}

const MIME_EXTENSIONS: Array<[RegExp, string]> = [
  [/^image\/svg\+xml\b/i, 'svg'],
  [/^text\/html\b/i, 'html'],
  [/^text\/markdown\b/i, 'md'],
  [/^application\/vnd\.ant\.mermaid\b/i, 'mmd'],
  [/^application\/vnd\.ant\.react\b/i, 'jsx'],
  [/^application\/json\b/i, 'json'],
  [/^text\/csv\b/i, 'csv'],
  [/^text\/css\b/i, 'css'],
  [/^(?:text|application)\/(?:x-)?python\b/i, 'py'],
  [/^(?:text|application)\/(?:javascript|ecmascript)\b/i, 'js']
]

/** Extension (without the dot) for an artifact's content; `txt` when unknown. */
export function artifactFileExtension(
  artifact: Pick<ConversationArtifact, 'type' | 'language' | 'mimeType'>
): string {
  const language = (artifact.language || '').trim().toLowerCase()
  if (language && LANGUAGE_EXTENSIONS[language]) return LANGUAGE_EXTENSIONS[language]
  for (const [pattern, extension] of MIME_EXTENSIONS) {
    if (pattern.test(artifact.mimeType || '')) return extension
  }
  if (artifact.type === 'html') return 'html'
  return 'txt'
}
