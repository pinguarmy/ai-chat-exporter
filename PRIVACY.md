# Privacy Policy — AI Chat Exporter

**Last updated: December 2026**

## Overview

AI Chat Exporter is a browser extension that helps you export your AI chat conversations
to PDF, Markdown, HTML and ZIP files. All processing happens locally in your browser.

## Data Collection

**Conversation exports stay local and are not sent to extension-operated servers.**
Separately, the optional feedback website stores only feedback you explicitly submit,
as described below. We do not sell your data.

The extension accesses the following data solely to perform exports:

- **Conversation content**: The text, code blocks, and metadata of conversations you choose to export from ChatGPT, Gemini, Claude, DeepSeek, Grok, and Google Search AI Mode.
- **Authentication tokens**: Session tokens from AI platforms (stored locally) to access conversation APIs for user-initiated exports. These tokens are used only with the platform you are already signed in to and are never sent to extension-operated servers.
- **User preferences**: Your export settings (filename format, download folder, format preferences) stored in your browser's local storage.

## Data Storage

Extension export data and preferences are stored locally using the `chrome.storage` API:

- `chrome.storage.local`: Export settings, recent export records (conversation IDs, titles and filenames, used to skip already-exported chats), scheduled-export status, and the most recent manual export queue (conversation IDs, titles and URLs, a settings snapshot, progress, and browser download IDs). The queue holds no transcript text and is replaced by the next queue. Status records never hold chat text or raw provider errors.
- `chrome.storage.session`: the conversation you open in the preview page, and Gemini credentials when the content script can access this area. Session storage is memory-backed and cleared when the browser closes. If it is unavailable to the Gemini content script, Gemini credentials fall back to `chrome.storage.local`, which is stored on disk. Credentials are never synced across devices.

Updating from version 1.7 or earlier removes the temporary preview cache, page snapshots and local recovery drafts that those versions stored.

## Remote Content During Preview and PDF Export

Preview and PDF export may load images from URLs included in a conversation.
These requests go to the image host, which may be the AI platform, its CDN, or
another website referenced in the conversation. No image content passes through
extension-operated servers. Disable "Include images" to prevent the extension
from rendering these remote images. Markdown files can retain remote image URLs;
opening them in another application may cause that application to fetch the images.

HTML exports download and embed images under the same rules as PDF exports, which
are described below. An HTML file is a page you open yourself: images that could
not be embedded load from their original address, and an HTML artifact shown in
the file runs its own code in an isolated frame and may load what that code asks
for, such as a chart library. The file sends nothing to extension-operated servers.

For ChatGPT, PDF and ZIP exports also download your own images (uploads,
generated images and charts) from ChatGPT at export time, through an open
ChatGPT tab and your existing session. The bytes go straight into the PDF or the
ZIP's `assets/` folder on your device; nothing is sent to extension-operated
servers. ChatGPT's private file references and signed download links are never
written into exported files, logs or share copies, and downloaded images are not
kept in extension storage. Standalone Markdown and share copies do not download
images.

For Grok, images on `assets.grok.com` may not load outside grok.com, so PDF and
ZIP exports ask an open Grok tab to download them with your existing session
and embed the bytes. If that fails, the export keeps the image's Grok link, as
standalone Markdown always does.

For Gemini, generated images are served from `lh3.googleusercontent.com` and
`lh3.google.com` and only with your Google sign-in, which the Gemini page
itself cannot read. When you export a Gemini conversation with generated images
to PDF, HTML or ZIP, the extension asks for optional access to those two image hosts
(only from your export click, only when such images are present). With access,
the extension downloads each image once with your Google session and writes the
bytes into the PDF or HTML file or the ZIP's `assets/` folder on your device. You can decline,
or remove the access later in the browser's extension settings; the export then
shows a placeholder where each image was. Gemini image links are never written
into exported files, logs or share copies.

For ChatGPT, the web-search pictures shown inside Intelligent UI replies are
public images on `images.openai.com`. A PDF cannot draw them directly (the host
does not allow other pages to read them), so when you export such a
conversation to PDF, HTML or ZIP the extension asks for optional access to
`images.openai.com` (only from your export click, only when such images are
present). With access, the extension downloads each image once, without
cookies, and writes the bytes into the PDF or HTML file or the ZIP's `assets/` folder on
your device. If you decline, the export notes that the image could not be
downloaded. Standalone Markdown keeps the image link that ChatGPT's reply
already contains.

Diagrams are drawn locally. SVG diagrams are sanitized and shown as images, and
Mermaid diagrams are rendered by the Mermaid library bundled with the extension
(MIT licensed, no remote code); their source never leaves your browser.

## Data Transmission

The extension accesses the following AI platforms using your existing signed-in session for exports and schedules you enable. Remote image rendering is described above:

- `chatgpt.com` / `chat.openai.com`, and `codex-cloud-backend.chatgpt.com` when you export a Codex thread
- `gemini.google.com`
- `claude.ai`
- `deepseek.com` / `chat.deepseek.com`
- `grok.com` / `www.grok.com`

On Google Search the extension has no standing access. Only when you open the
popup on an AI Mode page does it read that tab: the chat shown there and the
titles in its history panel. When you open the **Bulk** tab there, it asks Google
for your list of AI Mode chats, and a bulk export loads the chats you selected in
an invisible frame of the same tab, both with your existing signed-in session. The
tokens Google returns for opening those chats stay in that page's memory and are
never exported, stored or logged.

No export data is sent to extension-operated servers. No analytics, telemetry, or tracking.

## Third-Party Services

The extension does not integrate with third-party analytics or advertising.
After uninstalling, your browser may open our optional feedback page hosted on
GitHub Pages. Visiting it makes an ordinary web request to GitHub; no chat data,
account identifier, or extension settings are included in the URL. The page uses
no analytics or local storage and sends no feedback automatically. Clicking
**Submit feedback** sends your selected reasons, optional text (up to 600 characters),
optional contact details (up to 200 characters, used only to reply to your feedback), page language, and a random submission ID to `feedback.pengyuhao.com`, hosted on
Cloudflare Workers with D1 storage. No email or GitHub account is required. Feedback
is visible only through the password-protected maintainer dashboard, not published
as an issue. Do not include private conversations or credentials.

Feedback is retained for up to 180 days, with daily cleanup. To prevent abuse, the
service transiently processes the request IP address and stores only a salted,
time-bucketed HMAC for rate limiting; these counters expire and are cleaned up after
48 hours. The application does not store raw IP addresses, browser fingerprints,
chat content, or extension settings, and application request logging is disabled.
Cloudflare still processes network requests under its own policies. The admin panel
uses a secure session cookie; the public feedback submission sends no credentials.
If you need removal of identifiable feedback, contact the support address below
with sufficient details to locate it. Anonymous submissions cannot always be linked
to a person. The independent GitHub help link leads to public support, subject to
GitHub's privacy policy; it does not prefill your private feedback.

## Data Deletion

Uninstall the extension to remove its browser-managed settings, credentials and
export records. Changing settings or clearing export history does
not delete all extension data. Files you have already downloaded remain on your
computer; delete those files separately if you no longer want them.

## Permissions

| Permission | Purpose |
|------------|---------|
| `storage` | Store export preferences, export records and progress, and the conversation opened in preview |
| `activeTab` | Access the current tab when you open the popup or click export |
| `scripting` | Read Google Search AI Mode chats in the current tab after you open the popup there |
| `downloads` | Save exported files to your computer |
| `alarms` | Check enabled export schedules and resume a paused background export |
| `lh3.googleusercontent.com`, `lh3.google.com` (optional) | Download Gemini generated images into PDF, HTML and ZIP exports; requested from the export click only when needed |
| `images.openai.com` (optional) | Download the public web-search images of ChatGPT Intelligent UI replies into PDF, HTML and ZIP exports, without cookies; requested from the export click only when needed |

## Contact

For privacy questions, email extensions@pengyuhao.com. For public bug reports,
you can also use https://github.com/pinguarmy/ai-chat-exporter/issues.
Do not post private conversations or credentials in public issues.

## Changes

We will update this policy if our practices change. Check the "Last updated" date above.

## Optional archive and share copies

Archive bundles are generated locally. Tool arguments/results are included only
when the user enables tool trace; they can contain private material. Only
provider-exposed ChatGPT events are currently collected. Hidden provider messages
and raw provider payloads are not added by this feature. Archive manifests state
that external attachments are not embedded and that hashes do not authenticate
the provider. Share copies redact common credential patterns, report how many
replacements were made, and require review for other private information.
