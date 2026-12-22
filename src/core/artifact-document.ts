/**
 * Artifacts that are written documents (research reports, notes) rather than
 * source files. Exports show them formatted, like a reply, not as a code block.
 */
import type { ConversationArtifact } from './types'

export function isDocumentArtifact(artifact: ConversationArtifact): boolean {
  return (
    !artifact.uploaded &&
    Boolean(artifact.content.trim()) &&
    (/^(?:markdown|md)$/i.test(artifact.language || '') ||
      /^text\/markdown\b/i.test(artifact.mimeType || ''))
  )
}

/** Apply `change` to the text outside fenced code. */
function mapProseLines(markdown: string, change: (line: string) => string): string {
  let fence = ''
  return markdown
    .split('\n')
    .map(line => {
      const marker = /^\s*(`{3,}|~{3,})/.exec(line)?.[1]
      if (fence) {
        if (marker && marker[0] === fence[0] && marker.length >= fence.length) fence = ''
        return line
      }
      if (marker) {
        fence = marker
        return line
      }
      return change(line)
    })
    .join('\n')
}

/** Shift headings so the highest one becomes `top`; the outline stays intact. */
export function demoteHeadings(markdown: string, top: number): string {
  let highest = 7
  mapProseLines(markdown, line => {
    const level = /^(#{1,6})\s/.exec(line)?.[1].length
    if (level) highest = Math.min(highest, level)
    return line
  })
  const shift = top - highest
  if (highest > 6 || shift <= 0) return markdown
  return mapProseLines(markdown, line =>
    line.replace(/^(#{1,6})(?=\s)/, marks => '#'.repeat(Math.min(6, marks.length + shift)))
  )
}

const plain = (text: string) =>
  text
    .replace(/[*_`#]/g, '')
    .replace(/\s+/g, ' ')
    .trim()

/** The document without a first heading that only repeats its title. */
export function withoutRepeatedTitle(markdown: string, title: string | undefined): string {
  const heading = /^\s*#{1,2}\s+(.+?)\s*#*\s*(?:\n|$)/.exec(markdown)
  return heading && title && plain(heading[1]) === plain(title)
    ? markdown.slice(heading[0].length).trimStart()
    : markdown
}

/** Text of a document's leading heading, used as its name when it has none. */
export function documentHeading(markdown: string): string | undefined {
  const heading = /^\s*#{1,2}\s+(.+?)\s*#*\s*(?:\n|$)/.exec(markdown)
  return (heading && plain(heading[1]).slice(0, 200)) || undefined
}
