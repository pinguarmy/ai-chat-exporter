# AI Chat Exporter user guide

The detailed, task-by-task manual. For a quick overview and install links, see the [README](../README.md) ([简体中文](../README.zh-CN.md)). For how the exporter proves a transcript is complete, see the [architecture guide](../GUIDE.md). To report a problem, see [Support](../README.md#support).

Contents: [Export the current conversation](#export-the-current-conversation) · [Export selected messages](#export-selected-messages) · [Google Search AI Mode](#google-search-ai-mode) · [Chats that cannot be verified](#chats-that-cannot-be-verified) · [Bulk export](#bulk-export) · [Export workflow](#export-workflow) · [Custom filenames](#custom-filenames) · [Download folders](#download-folders) · [Scheduled auto-export](#scheduled-auto-export)

## Export the current conversation

1. Open any conversation on **ChatGPT**, **Gemini**, **Claude**, **DeepSeek**, or **Grok**
2. Click the **AI Chat Exporter** icon in your toolbar
3. Choose **Editable Markdown**, **Interactive HTML**, **Reading PDF**, or **Archive ZIP**
4. Click **Export**. The filename is shown below the button; the completed filename appears after the browser finishes the download.

On another website, the popup links to the supported providers. No exporter account is needed. **Advanced Export Options** also lists what the current export includes.

## Claude Code and Codex sessions

Sessions opened on the web export like any other chat:

- **Claude Code**: `claude.ai/code/session_…`
- **Codex**: `chatgpt.com/local/…`

The file holds your messages and the replies. Commands, file edits and other steps
are left out unless **Include search details** is on; thinking follows **Include
thinking process**. Output of a step is cut after 4,000 characters, and a connector
appears by name only, never with its data. Pictures you sent are kept in HTML, PDF
and ZIP. These sessions are exported one at a time: they are not part of the bulk
list or of scheduled exports.

## Google Search AI Mode

Open a chat in Google Search **AI Mode** (your own or a shared link), then open the
popup and export it. Questions, quoted selections, headings, lists, tables, code,
formulas and sources are kept. Google offers no data to check a chat against, so the
file is always an [unverified copy](#chats-that-cannot-be-verified) of what the page
shows. Messages have no dates, and only the main page is listed for a citation such as
"Example +2". Google offers no address that reopens one of your own chats, so the file
has no "Open original chat" link; shared chats keep theirs. The extension runs on
Google Search only when you open its popup there.

To export several chats, open the popup on any AI Mode page and choose the **Bulk** tab.
The list comes from the same request that fills Google's own history panel, with the
date of each chat, so the panel need not be open. Google does not say whether older
chats exist beyond it. The selected chats are loaded one after another in an invisible
frame of that page and saved; the chat you are looking at stays as it is. Keep the
popup and the tab open meanwhile.

If the list request fails, the list shows what the history panel shows. If the frame
fails, the chats are opened in the tab itself, one after another. If Google asks you to
confirm that you are human, the run stops; confirm it, then use **Retry failed**. ZIP
archives, background runs and scheduled exports are not available for AI Mode, and
these chats are not counted as archived.

AI Mode also works without a Google account: the open chat can be exported, but there is
no history to list. Its sources are then links through Google's own redirect. The AI
Overview above ordinary search results is not an AI Mode chat; switch to **AI Mode** first.

The history list and the reading of its chats were tested with one signed-in Google
account in December 2026. Google's own page can show a long chat without its beginning;
the file then holds the turns that the page shows.

## Export selected messages

Open **Preview & select messages**, then choose **All messages**, **Select messages**, or **Last answer**. **Copy Markdown** always copies text; the download buttons name Markdown or ZIP, HTML and PDF explicitly. Preview downloads show the browser-confirmed filename and can be cancelled while running. Copy, Markdown and PDF use the same source order and selection. Partial files carry an unavoidable scope notice and never enter the complete-archive history. Conversation-wide artifacts, tool records and raw provider data are excluded. A partial ZIP is not offered.

## Chats that cannot be verified

The exporter reads each chat through the provider's own data and checks that it is complete. Sometimes it cannot: Gemini with activity history turned off, a provider error, or an expired sign-in. The page itself may also be missing messages, because long chats only render the part you have scrolled to.

When that happens the popup says the chat could not be verified, and the export button becomes **Save unverified copy**. If the chat could not be read at all, use **Save what this page shows**. Either way the file holds only what the page had loaded, says so at the top, ends in `-unverified`, is never a ZIP archive, and is not counted as archived, so bulk and scheduled exports still treat the chat as not exported.

## Bulk export

You can load account history from a signed-in provider homepage; opening a
specific conversation is only necessary for Current Chat export. Current-chat
read errors do not block the bulk list. History reads wait up to 30 seconds,
then try the visible sidebar with a 5-second timeout. Sidebar results are
marked incomplete and must not be treated as the full account archive. Reload
the provider page and refresh the list if neither read succeeds. Provider
errors follow the selected extension language (English, Simplified/Traditional
Chinese, German, Japanese, or Korean).

The ChatGPT list includes archived chats and the chats in your projects. It counts as
complete only when all of these lists were read to their end. Temporary chats are never
part of ChatGPT's history.

1. Navigate to ChatGPT, Gemini, Claude, DeepSeek, or Grok
2. Click the extension icon → **Bulk** tab
3. Wait for conversations to load (uses the provider API where available, with a DOM fallback)
4. Search titles and select conversations with checkboxes, or expand **Quick selection** to apply date and quantity rules. The collapsed summary retains the current rules. Manual selections can exceed the quick-selection limit.
5. Choose a format. **Advanced Export Options** includes message timestamps for both Markdown and PDF.
6. Click **Export Selected**. When skipping archived conversations is enabled, chats that you already exported are left out, unless the provider reports activity in them since that export.

## Export workflow

The popup keeps date and quantity rules in **Quick selection**. The summary shows
the current rules; a line below it says how many archived chats a run will skip. Advanced changes apply to the current
session until **Save as defaults** is clicked; **Reset to defaults** restores saved
preferences. Both buttons appear once something was changed. Preview inherits the current session's choices.

Markdown bulk exports run in the background when Save As is disabled. Closing the
popup does not cancel them. Reopen the popup to stop the run or resume remaining
items after interruption. A browser/worker restart reconciles recorded downloads
and marks the queue interrupted; resuming is explicit. The most recent queue
replaces the previous queue. HTML, PDF and Save As exports require the popup to stay
open.

For Markdown, **Archive bundle** optionally downloads a ZIP containing
`conversation.md`, `references.json`, `trace.json`, `manifest.json`, and inline
artifact files. The manifest hashes each payload and reports source diagnostics.
ChatGPT images (your uploads, generated images and Python charts) are downloaded
into `assets/image-N.png|jpg|webp|gif` and linked from `conversation.md`; other
external attachments are not downloaded. The manifest's `assets_coverage` counts
embedded, unresolved and failed images and external attachments.

ChatGPT returns images as private file references, not links. PDF and ZIP exports
download them at export time through a ChatGPT tab that is already open, using
your own signed-in session (the tab you export from, or the tab a background bulk
run reads from; no tab is opened just for images). Only PNG, JPEG, WebP and GIF are kept, up to about 15 MB per image
and 60 MB per conversation; if ChatGPT throttles, the remaining images are not
requested. An image that cannot be downloaded (no ChatGPT tab, an expired file,
throttling) is listed as "image could not be downloaded" instead of being dropped.
Standalone Markdown never embeds images; it notes that the image is included in
PDF and ZIP exports. Share copies never download images. Not live-tested against
every ChatGPT account type: the download endpoint is private and may change.

Grok images (on `assets.grok.com`) are embedded the same way, through an open
Grok tab, at the position where they appeared in the answer. Grok's image host
may refuse requests from anywhere but grok.com, so a remote link alone may not
load later. If the download fails (no Grok tab, the host refuses, throttling),
the PDF and ZIP keep the Grok link as before. Standalone Markdown always keeps
the Grok link.

Gemini generated images need your Google sign-in on Google's image hosts, which
the Gemini page cannot read. The first time you export a Gemini chat with
generated images to PDF or ZIP from the popup or the preview, the browser asks
you to allow access to `lh3.googleusercontent.com` and `lh3.google.com`. Allow
it to embed the images where they appeared; decline and the export continues
with "image could not be downloaded" notes. Background bulk exports use the
access only if you granted it earlier; they never ask. Standalone Markdown notes
that the image is included in PDF and ZIP exports and never contains the image
link. Gemini's image data is undocumented and read defensively: if Google
changes it, the images are simply left out. The Gemini and Grok routes were checked on
real chats in December 2026.

ChatGPT Intelligent UI replies can show web-search pictures from
`images.openai.com`. The first time you export such a chat to PDF or ZIP from
the popup or the preview, the browser asks you to allow access to
`images.openai.com`. Allow it to embed the pictures where they appeared, at
about the size ChatGPT showed them; decline and the export continues with
"image could not be downloaded" notes. Background bulk exports use the access
only if you granted it earlier. Standalone Markdown keeps the image links. Enable **Include tool trace** separately to include provider-exposed
ChatGPT tool arguments/results. Other providers report unavailable trace coverage;
this is not a full internal execution history.

**Create share copy** redacts common credential patterns and marks the archive with
its redaction count. It cannot identify every secret or private fact; inspect the
copy before sharing. Rendered preview, copy, standalone Markdown and PDF also apply the heuristic credential redaction when this setting is active; attachment/reference targets are omitted. This is not anonymization of names or private prose. Raw provider payloads are excluded from share copies; a private archive can include them only when explicitly enabled and available.

## Interactive HTML

**Interactive HTML** saves the conversation as one web page that opens in any
current browser, offline, in light or dark. It is the format that keeps the most
of what the chat page showed:

- ChatGPT Intelligent UI replies keep working sliders, option buttons and charts,
  starting from the state the reply was left in. Actions that need ChatGPT, such
  as asking a follow-up, show a short note instead.
- HTML artifacts, Canvas pages and complete web pages written in a code block
  are shown running, each in an isolated frame, with **Open full size** and the
  source code below. A page that loads libraries from the internet needs a
  connection. React artifacts are kept as source code only.
- Research reports and other documents are formatted, with their own sources.
- Thinking, search steps and long source lists are folded.
- Code has a copy button, images open full size, and longer chats get an outline.

When a formula inside a reply changes its shape while you use a control, the file
shows its LaTeX source; formulas in which only the numbers change stay typeset.
Share copies always use the static version of a reply. Images are downloaded and
embedded under the same rules as for PDF. Background bulk jobs and scheduled
exports stay Markdown only.

## Sources, thinking and search details

Citations appear as numbers that match the **Sources** list under the answer.
**Source References** decides whether that list holds public links (the default),
titles only, or all sanitized links. With public links, a source from a private
connector such as Gmail or Drive, or one of unknown origin, still shows its title
only. Installations from before this default keep the setting they have.

Two switches, both off by default, add what happened before an answer:

- **Include thinking process** adds the thinking the provider itself shows for
  the answer. Hidden reasoning is never available and is not guessed.
- **Include search details** adds the search queries, the pages found or opened,
  and code the assistant ran, as far as the provider reports them.

They apply to every format. HTML and the preview fold them, Markdown quotes them
above the answer. Claude's grouped research steps come from a separate service
and are not included. The provider response shapes behind both switches are
reverse-engineered and have not been live-tested on every plan and mode.

## Document header

Every Markdown, HTML and PDF export starts with the conversation title. With
**Conversation Details** on (the default), one short line follows it:
platform · model · conversation date · **Open original chat** link. The date is
the provider's creation date, or the first message's date when the provider
gives none; parts the provider did not supply are left out. Message times are
shown as readable local times (turn them off with **Message Timestamps**), and
an answer shows its own model only when it differs from the conversation's.
The export time appears once, in the footer.

Two extras under **Conversation Details**, both off by default, are available in
Settings and in **Advanced Export Options**:

- **Message Count** adds the number of exported messages to the details line.
- **Technical Details** adds the archival field list below the details line:
  transcript source, source verification, merged progress drafts, and the
  `provider_created_at`, `first_visible_message_at`, `last_visible_message_at`,
  `last_visible_message_at_source`, `message_timestamp_coverage`, `exported_at`,
  `models_observed` and `validation_scope` fields as explicit ISO UTC values.

Turning **Conversation Details** off keeps the title and removes the details
line, the extras and message times. Partial-export, unverified-copy and
share-copy notices are always shown, whatever these settings. The ZIP
`manifest.json` always contains the complete machine-readable record.

ChatGPT references are normalized before marker cleanup, including nested web
sources and entity labels. Unresolved references remain visible diagnostics rather
than invented citations. Structural verification does not prove authenticity.

Some ChatGPT replies contain parts that only ChatGPT's own page can draw. Exports
show them as text instead:

- **Interactive charts** become the chart description followed by a table of
  its data (one column per series). Very large charts show the first 100 rows
  and 10 series; a final `… (+N)` row or column says how many were left out.
- **Writing blocks** (for example an email draft) become a bold subject line
  followed by the text of the draft.
- **Intelligent UI replies** (cards, sliders, interactive charts and other
  components) keep working in HTML exports. Other formats render them once, as a
  static snapshot in the state the reply was left in:
  - charts drawn by the reply become SVG diagrams (see below);
  - computed numbers and text are filled in, and only the branch of a
    conditional that applies is shown;
  - a slider joins its label line, such as *Income **£20** · slider 10–50,
    step 5*, and a choice of options shows the selected one as **[Selected]**;
  - cards that sit side by side stay side by side (a table without a header
    row in Markdown, a borderless grid in PDF and preview);
  - images the reply searched for are shown at about the size ChatGPT framed
    them, and are embedded in PDF and ZIP exports (see above); images that
    never loaded are left out;
  - legend colours become coloured circles (🔵 🟢 🔴 …); buttons are left out,
    except those that open a web page, which become links.

  When a reply uses something this snapshot cannot reproduce faithfully, the
  export falls back to the plain Markdown version ChatGPT keeps of the same
  reply. That version has no charts and may say "Current value unavailable".
  Its image carousels still show the resolved images, or are left out; they are
  not reported as unresolved references. Simple card grids that the PDF and
  preview can draw keep their layout. The Intelligent UI format is
  undocumented: its support is reverse-engineered from a single real reply and
  may miss constructs other replies use.
- **Web image carousels** become references to the pages the images came from,
  following your citation setting; the images themselves are not downloaded.
  Other display-only markers are removed or replaced by their short
  description.

These ChatGPT formats are undocumented and may change.

Gemini's interactive visualizations run in HTML exports, are stored as files in a
ZIP, and are named with a short note in Markdown and PDF. Libraries they load from
the web still need a connection. Claude's inline bar and line charts are
redrawn as pictures (Markdown keeps their SVG source), and pages Claude publishes during a chat are exported with their source.

## SVG diagrams

Assistants often answer with a diagram written as SVG code, either in a
```` ```svg ```` block or as bare `<svg …>…</svg>` markup. PDF and preview show
such a diagram as a picture, like the provider's own page does, instead of the
markup. Fenced `xml`, `html` or unlabeled blocks that hold nothing but one SVG
drawing count as diagrams too, as do SVG artifacts (shown above their source).

- Diagrams are images: they follow **Include images**, not **Include code
  blocks**. With images off, the SVG source is shown as a code block.
- Every diagram is sanitized first and drawn as an image, so it cannot run
  scripts or load anything from the network. Scripts, event handlers, embedded
  HTML and external links or images are removed; a diagram that has nothing
  drawable left, is malformed, or is larger than 512 KB stays as source code.
- Markdown keeps fenced SVG unchanged and wraps bare SVG in an
  ```` ```svg ```` block so the file stays readable and editable.
- An **Archive bundle** ZIP also stores each sanitized diagram as
  `assets/diagram-N.svg`, linked just above its code block and hashed in
  `manifest.json`. Bulk exports that run in the background cannot sanitize
  SVG, so their archives keep the code blocks without diagram files. Archived artifacts use
  their real file type (`.svg`, `.html`, `.md`, `.py`, …) instead of `.txt`.

### Mermaid diagrams

Assistants deliver Mermaid diagrams as text. ```` ```mermaid ```` blocks and
Claude Mermaid artifacts are drawn as pictures in PDF and preview, like SVG
diagrams. Flowcharts, sequence, class, state, ER,
Gantt, pie and the other Mermaid diagram types render with their labels.

- They follow **Include images**; with images off they stay code blocks. An
  artifact shows the picture above its source.
- Rendering happens locally with the Mermaid library shipped in the extension.
  It is loaded only when the conversation being previewed or exported to PDF
  contains a Mermaid block. Diagrams use a fixed neutral theme and Mermaid's
  strict security level, and the result is sanitized like any SVG diagram.
- A diagram with invalid syntax, an unsupported type, more than 20 000
  characters of source, or that takes longer than 8 seconds stays a readable
  code block; the export is never dropped. At most 24 diagrams per conversation
  are drawn; later ones stay code. In the preview, diagrams appear a moment
  after the text.
- Diagrams that ask for the ELK layout (`flowchart-elk`, `layout: elk`) are laid
  out with Mermaid's default layout, which keeps the extension package small.
- Markdown and ZIP archives keep ```` ```mermaid ```` blocks unchanged: Obsidian,
  GitHub and VS Code draw them themselves.

## Custom filenames

Configure filename patterns in Settings:

| Token | Output | Example |
|-------|--------|---------|
| `{date}` | Conversation start date (falls back to export date) | `2026-06-08` |
| `{datetime}` | Conversation start date and time (falls back to export time) | `2026-06-08T093000` |
| `{conv_date}` | Conversation start date | `2026-06-08` |
| `{conv_datetime}` | Conversation start date & time | `2026-06-08T093000` |
| `{end_date}` | Export date (alias) | `2026-06-11` |
| `{last_message_date}` | Latest known exported-message date (device-local; `unknown` if missing) | `2026-06-11` |
| `{last_message_datetime}` | Latest known exported-message time (device-local, with offset; `unknown` if missing) | `2026-06-11T093000+0900` |
| `{id}` | First eight sanitized conversation ID characters | `a1b2c3d4` |
| `{full_id}` | Full sanitized conversation ID | `a1b2c3d4-1234-4567-89ab-123456789abc` |
| `{title}` | Session title | `how-to-learn-python` |
| `{platform}` | Platform name | `chatgpt` |
| `{index}` | Number (bulk) | `001` |
| `{msgcount}` | Message count | `24` |

Default pattern: `{date}-{title}` → `2026-06-08-how-to-learn-python.pdf`

To recognize recent replies without confusing them with a re-download, use
`{last_message_datetime}-{title}-{id}`. These tokens use **device-local time**,
with an explicit offset on the datetime (for example, `+0900` for JST or `-0700` for Pacific
daylight time), so no manual conversion is needed. They use the maximum valid
timestamp among the messages actually exported, never the download time, conversation creation
time, or a provider's generic activity timestamp. A re-export alone does not
change them while the device timezone is unchanged. They do **not** guarantee
the last edit time of older messages, and missing timestamps or an incomplete transcript can hide more recent work.
`unknown` means unavailable, not inactive.

With **Technical Details** enabled, Markdown and PDF show the same
`last_visible_message_at` as an ISO UTC timestamp (or `unknown`), its source,
and `message_timestamp_coverage` as known/total transcript messages (before any
optional progress-draft merging). ZIP manifests always
include these fields. Existing `{date}`, `{datetime}` and `{end_date}`
keep their original meanings. This feature does not filter chats by age.

## Languages and scripts

Conversations in any language export without changing a character. This is
verified on a synthetic multilingual corpus (`tests/fixtures/multilingual`):
Simplified/Traditional Chinese, Japanese, Korean, Arabic, Hebrew (with mixed
right-to-left and left-to-right text), Persian, Hindi, Bengali, Tamil, Thai,
Russian, Greek, Vietnamese, accented Latin, emoji (ZWJ families, flags, skin
tones), decomposed (NFD) text, zero-width joiners, full-width punctuation, math
and non-ASCII code. No provider was involved; real provider rendering is not
covered by it.

- **Markdown and ZIP** are UTF-8 without a byte-order mark and reproduce the
  text exactly, including its Unicode normalization form. ZIP entry names carry
  the UTF-8 flag and a Unix host byte, so `unzip`, Windows Explorer, macOS and
  Python's `zipfile` all show names such as `assets/1-日本語.txt` correctly.
- **Filenames** keep the title's own script. Only characters the file system
  rejects, bidi override and zero-width spoofing characters, and unpaired
  surrogates are removed; the zero-width joiners that spell Persian, Indic and
  emoji sequences are kept. Names are shortened to 200 UTF-8 bytes on a
  character boundary (never through an emoji, flag, accent or Thai/Indic
  cluster), and a long title shrinks so `{date}` and `{id}` survive.
- **PDF visuals.** Text that Helvetica can encode (English and accented Latin
  such as `é`, `ö`, `ñ`) is drawn as sharp vector text, fitted to the width the
  browser laid it out in so a label cannot run into its value. Every other
  script, Chinese included (Simplified, Traditional, full-width punctuation and
  Chinese identifiers inside code blocks), plus Japanese kana, Korean, Arabic,
  Hebrew, Hindi, Thai, Cyrillic, Greek, Vietnamese and emoji, is drawn by the
  browser itself and stored as a high-resolution picture, so shaping, combining
  marks, colour emoji and fonts are exactly what the browser shows, in every PDF
  viewer. Chinese is therefore not vector text: it stays readable when zoomed
  in, but its edges soften at very high zoom, and a Chinese conversation
  produces a larger file (about 350 KB per page, against about 70 KB with the
  earlier vector drawing, which depended on the viewer supplying a CJK font:
  Poppler without `poppler-data` drew blanks, and the substitute font's widths
  made bold labels overlap their values). A document with any such character is
  drawn as a picture throughout, Latin included. Right-to-left blocks are
  right-aligned. Turn off **Searchable Text** if you need the page to depend
  only on the browser-drawn image.
- **PDF search and copy** (Searchable Text on) were verified for every script
  above, Chinese included, with PDFium (Chrome and Edge), `pypdf`, `pdf.js`,
  `pdfminer` and Poppler's `pdftotext`, which all read the hidden text through
  the PDF's `ToUnicode` map; no CJK font or `poppler-data` is needed. Limits:
  right-to-left text is stored in visual order like Chrome's own PDFs, so a
  reader's re-ordering can move punctuation or numbers next to Arabic/Hebrew and
  scramble phrases in mixed-direction lines (single words remain searchable);
  Arabic/Hebrew vowel marks may be reordered; a ZWNJ inside a right-to-left word
  can split it for some readers; Poppler's `pdftotext` may add spaces inside
  Thai and Devanagari words, and its default reading order can place a
  full-width run after the lines below it (`pdftotext -raw` keeps the order).
  Bullets of right-to-left lists are drawn on the left (the page renderer draws
  markers itself). Equations are
  typeset from LaTeX as MathML. The page rasterizer (`html2canvas`) paints
  glyphs only, so fraction bars, radical signs and stretched brackets are drawn
  from the browser's layout before each page is rendered, and inline `$...$`
  formulas stay in their sentence. A paragraph that holds an inline formula is
  drawn by the browser in the page font, not as PDF vector text, so it can look
  different from the paragraphs around it. Over- and underbraces, accents
  stretched over several letters and `\boxed`/`\cancel` are not drawn. The LaTeX
  source stays in the PDF's hidden text and in Markdown, so nothing is lost from
  the archive; check formulas in the Markdown/ZIP export.

## Download folders

Choose where files are saved in Settings:

- **Default** → `Downloads/` root
- **By Platform** → `Downloads/ChatGPT/`, `Downloads/Gemini/`, `Downloads/Claude/`, `Downloads/DeepSeek/`, or `Downloads/Grok/`
- **Custom** → Any folder name you choose (Unicode supported)

## Scheduled auto-export

Scheduled export is an optional setting on the Options page. Turn it on, choose
the providers, and pick how often to run: hourly, every 6 hours, daily or
weekly. The browser must be running with the extension enabled; the extension
checks every 15 minutes for providers that are due, so a run starts at or
shortly after its time. Scheduled files are Markdown and use the same filename
and folder settings as manual exports. **Trigger Run Now** runs immediately.

**Skip Already Archived** is on by default for each provider: each run exports
only chats that have not been exported yet, or that were active after their last
export, up to **Per-platform max**. If more remain, the next check continues with
them. The extension remembers the latest 5,000 exports of each provider. Turn it
off to re-export the most recently active chats (up to the max) on every run,
without clearing export history.

**Overwrite same-name scheduled files** is a separate, per-provider opt-in. When
enabled, a scheduled download replaces a file at exactly the same path instead
of adding a numbered copy. Manual exports are unchanged. For one latest file per
chat, turn overwrite on and use the stable filename pattern
**`{platform}-{full_id}`**. Same-name files are replaced regardless of their
contents, so use a dedicated download folder. Old files under other names are not
deleted.

**Rate limits.** **Request Rate Limit Delay** is the minimum gap between
reading two chats. If a provider asks the extension to slow down for up to two
minutes, the run waits and retries the chat; if it asks for longer, that
provider is paused (at least 15 minutes) and Options shows "Rate limited.
Resumes automatically after HH:MM". The chats it did not read are not counted as
failed and are exported later. **Trigger Run Now** ignores the pause.

The ChatGPT **Stage recently changed chats** mode of version 1.7 has been
removed. If you used it, updating pauses the ChatGPT schedule so it does not
start exporting your whole history; turn ChatGPT back on to use the standard
mode.

With **Create share copy** on, scheduled files are share copies too: common
credential patterns are redacted, and `{id}` and `{full_id}` become a stable code
instead of the provider's conversation ID, so same-name overwrite still keeps one
file per chat.
