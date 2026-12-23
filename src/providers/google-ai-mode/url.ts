/** Recognizing a Google Search AI Mode page by its address alone. */

/** www.google.com and the national sites (google.de, google.co.jp, google.com.hk). */
const GOOGLE_SEARCH_HOST = /^(?:www\.)?google\.(?:com|[a-z]{2}|co\.[a-z]{2}|com\.[a-z]{2})$/

/** `udm=50` selects the AI Mode tab of Google Search. */
const AI_MODE_UDM = '50'

/** Ordinary result pages, other Google products and unparseable URLs are not AI Mode. */
export function isGoogleAiModeUrl(url: string): boolean {
  try {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' || !GOOGLE_SEARCH_HOST.test(parsed.hostname)) return false
    return parsed.pathname === '/search' && parsed.searchParams.get('udm') === AI_MODE_UDM
  } catch {
    return false
  }
}
