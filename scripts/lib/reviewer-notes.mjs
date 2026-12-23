/**
 * What store reviewers need to know about the permissions. Sent to Firefox
 * (approval_notes) and Edge (submission notes); the Chrome Web Store has no API
 * for it, so its dashboard text is kept in docs/release-workflow.md.
 */
export const REVIEWER_NOTES = [
  'Optional host permissions, requested only when the user clicks Export for PDF, HTML or ZIP and the chat contains such images:',
  '- lh3.googleusercontent.com, lh3.google.com: download the images Gemini generated in that chat, using the existing Google sign-in, and embed them in the local file.',
  '- images.openai.com: download, without cookies, the public web images shown in a ChatGPT reply and embed them in the local file.',
  'Nothing else is read from these hosts. If the user declines, the export still completes with a placeholder for each image. All processing is local; no data is sent to the developer.',
  "scripting: used with activeTab only. When the user opens the popup on a Google Search AI Mode page, the bundled google-ai-mode.js is injected into that tab to read the chat being exported; for a bulk export it also requests the user's own AI Mode chat list from Google and loads the selected chats in an invisible same-origin frame of that tab. No remote code, no host permission for Google Search."
].join('\n')
