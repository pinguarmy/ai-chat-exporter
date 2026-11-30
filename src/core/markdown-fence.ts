/**
 * Fenced code recognition for renderers that must not treat code as prose.
 *
 * A fence opens with three or more backticks or tildes and closes with the same
 * character, at least as long, with nothing else on the line, as in CommonMark.
 * A backtick fence's info string cannot contain backticks, so a line such as
 * ```npm i``` stays inline code. Unlike CommonMark, any indentation is accepted:
 * assistant answers often nest fences inside list items deeper than three
 * spaces, and the earlier renderer accepted those. An unclosed fence runs to the
 * end of the content.
 */
export type FencedSegment =
  { type: 'text'; content: string } | { type: 'code'; info: string; code: string }

const FENCE_LINE = /^[ \t]*(`{3,}|~{3,})([^\r\n]*?)[ \t]*\r?$/

export function splitFencedCode(content: string): FencedSegment[] {
  const segments: FencedSegment[] = []
  let text: string[] = []
  let code: string[] = []
  let opening = ''
  let info = ''
  for (const line of content.split('\n')) {
    const fence = FENCE_LINE.exec(line)
    if (opening) {
      if (
        fence &&
        fence[1][0] === opening[0] &&
        fence[1].length >= opening.length &&
        fence[2] === ''
      ) {
        segments.push({ type: 'code', info, code: code.join('\n') })
        opening = ''
        code = []
      } else {
        code.push(line)
      }
    } else if (fence && (fence[1][0] === '~' || !fence[2].includes('`'))) {
      if (text.length) segments.push({ type: 'text', content: text.join('\n') })
      text = []
      opening = fence[1]
      info = fence[2].trim()
    } else {
      text.push(line)
    }
  }
  if (opening) segments.push({ type: 'code', info, code: code.join('\n') })
  if (text.length) segments.push({ type: 'text', content: text.join('\n') })
  return segments
}
