/**
 * True when text is a Markdown document rather than code: at least two kinds of
 * Markdown structure and no line that only a program would start with. Needed
 * because Research reports arrive without a declared type.
 */
export function looksLikeMarkdown(content: string): boolean {
  if (
    /^\s*(?:#!|<\?|<!doctype|<html|<svg|[{[]\s*$)/i.test(content) ||
    /^(?:import\s|from\s+\S+\s+import|export\s|const\s|let\s|var\s|def\s|class\s+\w+\s*[:({]|function\s|#include|package\s|using\s+\w)/m.test(
      content.replace(/^(`{3,}|~{3,})[\s\S]*?^\1/gm, '')
    )
  )
    return false
  const signs = [
    /^#{1,4} \S/m,
    /^#{1,6} .+\n[\s\S]*\n#{1,6} \S/m,
    /^\s{0,3}[-*+] \S/m,
    /^\s{0,3}\d+\. \S/m,
    /\*\*[^*\n]+\*\*/,
    /\[[^\]\n]+\]\(https?:/,
    /^\|.+\|\s*\n\|[\s:|-]+\|/m
  ]
  return signs.filter(sign => sign.test(content)).length >= 2
}
