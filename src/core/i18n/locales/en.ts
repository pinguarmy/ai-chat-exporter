// English is the source of truth: every key is a `MessageKey` and every value the English copy.
// Sections are by domain; keys must be unique across sections.

/** Export options, diagnostics, share copy, ZIP package and bulk-selection rules */
export const exportOptions = {
  'ChatGPT history': 'ChatGPT history',
  'Preview reads one list page. Download uses the current limits and settings. Scheduling stays unchanged.':
    'Preview reads one list page. Download uses the current limits and settings. Scheduling stays unchanged.',
  'Found {0} · Downloaded {1} · Skipped {2} · Failed {3} · Deferred {4}':
    'Found {0} · Downloaded {1} · Skipped {2} · Failed {3} · Deferred {4}',
  'This page may leave gaps. Review skipped entries and check for more pages.':
    'This page may leave gaps. Review skipped entries and check for more pages.',
  'List offset {0}': 'List offset {0}',
  'Missing activity time for {0} entries.': 'Missing activity time for {0} entries.',
  'Oldest pending activity {0} ({1} tracked)': 'Oldest pending activity {0} ({1} tracked)',
  'The recent window may have gaps. Check the history pages.':
    'The recent window may have gaps. Check the history pages.',
  'End of list reached. Changes during paging can leave gaps.':
    'End of list reached. Changes during paging can leave gaps.',
  'Cannot start a history check. Check the background task status.':
    'Cannot start a history check. Check the background task status.',
  'Preview history page': 'Preview history page',
  'Download previewed batch': 'Download previewed batch',
  'Finish page': 'Finish page',
  'Export diagnostics': 'Export diagnostics',
  unresolved_references: 'unresolved_references',
  duplicate_message_ids: 'duplicate_message_ids',
  tool_calls_without_observed_result: 'tool_calls_without_observed_result',
  'Failed: {0}': 'Failed: {0}',
  'Conversation ID': 'Conversation ID',
  'Keep this page open for PDF or Save As exports. Use the full workspace for long runs.':
    'Keep this page open for PDF or Save As exports. Use the full workspace for long runs.',
  'Open full export workspace': 'Open full export workspace',
  'Resume remaining': 'Resume remaining',
  Interrupted: 'Interrupted',
  Finished: 'Finished',
  Running: 'Running',
  'Background export': 'Background export',
  Waiting: 'Waiting',
  '{0} is limiting requests. Resuming automatically in {1}. Completed files are kept.':
    '{0} is limiting requests. Resuming automatically in {1}. Completed files are kept.',
  '{0} is limiting requests. Resume remaining to continue. Completed files are kept.':
    '{0} is limiting requests. Resume remaining to continue. Completed files are kept.',
  'Redacts common credentials. Review private content before sharing.':
    'Automatically redacts common passwords, keys, and tokens before packaging. Review private content before sharing.',
  'Create share copy': 'Create shareable redacted copy',
  'Tool arguments and results may contain private data. Only provider-exposed events are available.':
    'Records tools called by AI (e.g. search, code execution). Note: Tool arguments and results may contain private information.',
  'Include tool trace': 'Include tool records',
  'Include raw provider data': 'Include raw provider data',
  'Packs the original platform response (gzip) into the archive for long-term preservation or re-parsing. Larger file; stays only in your download.':
    'Packs the original platform response (gzip) into the archive for long-term preservation or re-parsing. Larger file; stays only in your download.',
  'Progress drafts merged': 'Progress drafts merged',
  'Includes Markdown, hashes and inline artifacts. External attachments are not downloaded.':
    'Includes Markdown, hashes and inline artifacts. External attachments are not downloaded.',
  'Download ZIP with manifest': 'Download ZIP package',
  'Archive bundle': 'Package download (ZIP)',
  'When enabled, downloads a .zip containing Markdown, a manifest of references, and checksums. When disabled, downloads a single .md file.':
    'When enabled, downloads a .zip containing Markdown, a manifest of references, and checksums. When disabled, downloads a single .md file.',
  'Changes here apply to this session. Save explicitly to change defaults.':
    'Changes here apply to this session. Save explicitly to change defaults.',
  'Save as defaults': 'Save as defaults',
  'Reset to defaults': 'Reset to defaults',
  'Selected {0} · Will export {1} · Skip {2}': 'Selected {0} · Will export {1} · Skip {2}',
  'Quick selection': 'Quick selection',
  'Up to {0}': 'Up to {0}',
  'Skip archived': 'Skip archived',
  'Apply these rules to select conversations. Manual selections can exceed this limit.':
    'Apply these rules to select conversations. Manual selections can exceed this limit.'
}

/** Popup */
export const popup = {
  '{0} is limiting requests. Resuming automatically in {1}':
    '{0} is limiting requests. Resuming automatically in {1}',
  '{0} is limiting requests. The export will resume automatically.':
    '{0} is limiting requests. The export will resume automatically.',
  '{0} is still limiting requests. Export paused; use Retry failed after {1}.':
    '{0} is still limiting requests. Export paused; use Retry failed after {1}.',
  'The provider': 'The provider',
  'AI Chat Exporter': 'AI Chat Exporter',
  '100% free · open source': '100% free · open source',
  'Open Settings': 'Open Settings',
  'Toggle Theme': 'Toggle Theme',
  'Current Chat': 'Current Chat',
  'Bulk Export': 'Bulk Export',
  'No Chat Detected': 'No Chat Detected',
  'Open a conversation on a supported platform to export:':
    'Open a conversation on a supported platform to export:',
  '{0} messages': '{0} messages',
  Unknown: 'Unknown',
  'Live Preview ↗': 'Live Preview ↗',
  'Quick Export': 'Quick Export',
  'Exported as Markdown!': 'Exported as Markdown!',
  'PDF exported successfully!': 'PDF exported successfully!',
  'Export failed': 'Export failed',
  'Could not read this conversation.': 'Could not read this conversation.',
  'No conversation to export': 'No conversation to export',
  'Advanced Export Options': 'Advanced Export Options',
  'Include Metadata': 'Include Metadata',
  'Add date, title, and platform at the top of exports':
    'Add date, title, and platform at the top of exports',
  'Include Code Blocks': 'Include Code Blocks',
  'Export code blocks in messages': 'Export code blocks in messages',
  'Include Images': 'Include Images',
  'Export images embedded in conversations': 'Export images embedded in conversations',
  'Include Uploaded Files': 'Include Uploaded Files',
  'Preserve references to files you uploaded to chat':
    'Preserve references to files you uploaded to chat',
  'Source References': 'Source References',
  'Control citation titles and private connector links':
    'Web pages and files cited in AI answers. Controls how much link information to export.',
  'Do not export references': 'Do not export references',
  'Titles only (recommended)': 'Titles only (recommended)',
  'Public links': 'Public links also included',
  'All sanitized links': 'All links (sanitized)',
  Sources: 'Sources',
  'Visible messages': 'Visible messages',
  'Transcript source': 'Transcript source',
  'Source verification': 'Source verification',
  'Provider API': 'Provider API',
  'Rendered page': 'Rendered page',
  'Provider API + rendered media': 'Provider API + rendered media',
  'Verified by provider structure': 'Verified by provider structure',
  'Verified source': 'Verified source',
  'Not verified': 'Not verified',
  'Export verification failed': 'Export verification failed',
  '{0} account history loaded.': '{0} account history loaded.',
  '{0} account history loaded ({1} pages).': '{0} account history loaded ({1} pages).',
  '{0} returned a partial history. The count shown is not complete; refresh to retry.':
    '{0} returned a partial history. The count shown is not complete; refresh to retry.',
  '{0} returned a partial history after {1} pages. The count shown is not complete; refresh to retry.':
    '{0} returned a partial history after {1} pages. The count shown is not complete; refresh to retry.',
  '{0} full history could not be loaded. Showing only currently visible sidebar items; refresh to retry.':
    '{0} full history could not be loaded. Showing only currently visible sidebar items; refresh to retry.',
  '{0} history request failed: {1}': '{0} history request failed: {1}',
  'Export Content': 'Export Content',
  PDF: 'PDF',
  'PDF Appearance': 'PDF Appearance',
  'Use a centered, neutral reading layout': 'Use a centered, neutral reading layout',
  'Minimal centered (recommended)': 'Minimal centered (recommended)',
  'Classic conversation cards': 'Classic conversation cards',
  'Searchable Text': 'Searchable Text',
  'Add a searchable and copyable text layer to PDF pages':
    'Add a searchable and copyable text layer to PDF pages',
  'Assistant Label': 'Assistant Label',
  'Use provider or model name when available': 'Use provider or model name when available',
  'Message Timestamps': 'Message Timestamps',
  'Show input and answer times when available': 'Show input and answer times when available',
  'Auto (provider/model)': 'Auto (provider/model)',
  Structure: 'Structure',
  'Advanced options': 'Advanced options',
  'Export Artifacts': 'Export Artifacts',
  'Isolate code artifacts and documents': 'Isolate code artifacts and documents',
  Refresh: 'Refresh',
  'Refresh conversation list': 'Refresh conversation list',
  'Loading conversations...': 'Loading conversations...',
  'Loading full Gemini history…': 'Loading full Gemini history…',
  'Gemini account history loaded. You do not need to scroll the sidebar.':
    'Gemini account history loaded. You do not need to scroll the sidebar.',
  'Gemini returned a partial history. Refresh to retry; sidebar scrolling cannot complete it.':
    'Gemini returned a partial history. Refresh to retry; sidebar scrolling cannot complete it.',
  'Gemini full history could not be loaded. Showing only current sidebar items; refresh to retry.':
    'Gemini full history could not be loaded. Showing only current sidebar items; refresh to retry.',
  'Gemini history request failed. Showing only current sidebar items.':
    'Gemini history request failed. Showing only current sidebar items.',
  'Gemini is rate limiting this history request. Showing only current sidebar items.':
    'Gemini is rate limiting this history request. Showing only current sidebar items.',
  Started: 'Started',
  'Last active': 'Last active',
  'Date unavailable': 'Date unavailable',
  'No conversations found. Click Refresh to load.':
    'No conversations found. Click Refresh to load.',
  'conversations found': 'conversations found',
  'Fetching...': 'Fetching...',
  'Exporting:': 'Exporting: ',
  'Bulk export completed!': 'Bulk export completed!',
  'Bulk export completed with some failures.': 'Bulk export completed with some failures.',
  'Bulk export failed': 'Bulk export failed',
  'Several conversations failed in a row. Export paused; check the provider page, then use Retry failed.':
    'Several conversations failed in a row. Export paused; check the provider page, then use Retry failed.',
  'No conversations selected': 'No conversations selected',
  selected: 'selected',
  'Stop Export': 'Stop Export',
  'Stopping…': 'Stopping…',
  'Export stopped. Completed files were kept.': 'Export stopped. Completed files were kept.',
  'Date & Quantity Selection': 'Date & Quantity Selection',
  'Select a date range and a maximum number of conversations in one step. The cap keeps each bulk run bounded; dates come from the provider when available.':
    'Select a date range and a maximum number of conversations in one step. The cap keeps each bulk run bounded; dates come from the provider when available.',
  'Select Matching': 'Select Matching',
  From: 'From',
  To: 'To',
  'Max conversations': 'Max conversations',
  'The start date must be on or before the end date.':
    'The start date must be on or before the end date.',
  'Already archived conversations are excluded from this quick selection.':
    'Already archived conversations are excluded from this quick selection.',
  'Skip Already Archived': 'Skip Already Archived',
  'Turn off to re-export up to Per-platform max chats on every run without clearing export history.':
    'Turn off to re-export up to Per-platform max chats on every run without clearing export history.',
  'Use the recent export history to avoid duplicate bulk downloads. You can turn this off to intentionally export again.':
    'Use the recent export history to avoid duplicate bulk downloads. You can turn this off to intentionally export again.',
  'All selected conversations are already archived. Turn off duplicate protection to export them again.':
    'All selected conversations are already archived. Turn off duplicate protection to export them again.',
  'Search by title...': 'Search by title...',
  'Clear search': 'Clear search',
  'No matching conversations found.': 'No matching conversations found.',
  '{0} of {1} shown · {2} selected': '{0} of {1} shown · {2} selected',
  'Select all visible': 'Select all visible',
  'Deselect visible': 'Deselect visible',
  'Select all visible conversations': 'Select all visible conversations',
  'Export results': 'Export results',
  'Completed: {0} · Failed: {1}': 'Completed: {0} · Failed: {1}',
  'Retry failed': 'Retry failed',
  'Retry failed ({0})': 'Retry failed ({0})',
  'Failed items:': 'Failed items:',
  'Rate limited': 'Rate limited',
  'Network error': 'Network error',
  'Verification failed': 'Verification failed',
  'Export error': 'Export error',
  'Unknown error': 'Unknown error'
}

/** Format selector and buttons */
export const formatSelector = {
  'Markdown (.md)': 'Markdown (.md)',
  'PDF Document': 'PDF Document',
  Download: 'Download',
  Export: 'Export',
  Copy: 'Copy',
  'Export as PDF': 'Export as PDF',
  'Export as Markdown': 'Export as Markdown',
  'Export as ZIP archive': 'Export as ZIP archive',
  'Will download: {0} ({1})': 'Will download: {0} ({1})',
  'Pure Markdown document': 'Pure Markdown document',
  'Markdown + references + tool records bundle': 'Markdown + references + tool records bundle',
  'PDF document': 'PDF document',
  'Exporting...': 'Exporting...',
  'Export Successful': 'Export Successful'
}

/** Options page */
export const options = {
  'Extension Settings': 'Extension Settings',
  'General & Appearance': 'General & Appearance',
  'Default Format': 'Default Format',
  'Primary format used for one-click exports': 'Primary format used for one-click exports',
  'UI Theme': 'UI Theme',
  'Select color theme for extension popup and options':
    'Select color theme for extension popup and options',
  'Light Mode': 'Light Mode',
  'Dark Mode': 'Dark Mode',
  English: 'English',
  简体中文: '简体中文',
  繁體中文: '繁體中文',
  'Export Content Configuration': 'Export Content Configuration',
  'Filename Pattern': 'Filename Pattern',
  Filename: 'Filename',
  'Preview: {0}': 'Preview: {0}',
  'Edit Pattern': 'Edit Pattern',
  Variables: 'Variables',
  Reset: 'Reset',
  'Edit filename pattern': 'Edit filename pattern',
  'Close filename editor': 'Close filename editor',
  'Insert {0}': 'Insert {0}',
  Preview: 'Preview',
  'Download Folder Strategy': 'Download Folder Strategy',
  'Organize downloaded exports into subfolders': 'Organize downloaded exports into subfolders',
  'Default Downloads Folder': 'Default Downloads Folder',
  'Organize By Platform': 'Organize By Platform',
  'Use Custom Subfolder': 'Use Custom Subfolder',
  'Custom Subfolder Name': 'Custom Subfolder Name',
  'Exports will be placed inside: Downloads/[folder name]':
    'Exports will be placed inside: Downloads/[folder name]',
  'Where files can go': 'Where files can go',
  'Choose Downloads root, a platform subfolder, or your own Downloads subfolder. Browser extensions cannot write directly to an arbitrary absolute path.':
    'Choose Downloads root, a platform subfolder, or your own Downloads subfolder. Browser extensions cannot write directly to an arbitrary absolute path.',
  'Open Downloads Folder': 'Open Downloads Folder',
  'Ask where to save interactive exports': 'Ask where to save interactive exports',
  'Opens the browser Save As chooser so you can select any local folder. This prompts once per file and is not used by scheduled export.':
    'Opens the browser Save As chooser so you can select any local folder. This prompts once per file and is not used by scheduled export.',
  'Write your own pattern or insert variables. {date} is the first day of this conversation; {end_date} is the export day.':
    'Write your own pattern or insert variables. {date} is the first day of this conversation; {end_date} is the export day.',
  '{last_message_datetime} uses device-local time with an offset (for example +0900 for JST). Missing times show unknown. This is the latest exported-message timestamp, not export time or a guarantee of the last content edit.':
    '{last_message_datetime} uses device-local time with an offset (for example +0900 for JST). Missing times show unknown. This is the latest exported-message timestamp, not export time or a guarantee of the last content edit.',
  'Last visible message date (local)': 'Last visible message date (local)',
  'Last visible message date & time (local, with offset)':
    'Last visible message date & time (local, with offset)',
  'Conversation Date (start)': 'Conversation Date (start)',
  'Conversation Date & Time (start)': 'Conversation Date & Time (start)',
  'Export Date (YYYY-MM-DD)': 'Export Date (YYYY-MM-DD)',
  'Conversation Date (start, alias)': 'Conversation Date (start, alias)',
  'Conversation Date & Time (start, alias)': 'Conversation Date & Time (start, alias)',
  'Conversation Title': 'Conversation Title',
  'Number (for bulk)': 'Number (for bulk)',
  'Message Count': 'Message Count',
  'Overwrite same-name scheduled files': 'Overwrite same-name scheduled files',
  'Replaces an existing file only when the full download path matches. Use {platform}-{full_id} for one stable file per chat. Old differently named files are not removed. Manual exports are unchanged.':
    'Replaces an existing file only when the full download path matches. Use {platform}-{full_id} for one stable file per chat. Old differently named files are not removed. Manual exports are unchanged.',
  'Conversation ID (full)': 'Conversation ID (full)',
  'Scheduled Auto-Export': 'Scheduled Auto-Export',
  'Silently export new chats automatically from platforms when extension is running in background. Files are saved in Markdown.':
    'Silently export new chats automatically from platforms when extension is running in background. Files are saved in Markdown.',
  'Enable Scheduled Export': 'Enable Scheduled Export',
  'Enables automated background scans and continuous backup':
    'Enables automated background scans and continuous backup',
  'Request Rate Limit Delay': 'Request Rate Limit Delay',
  'Request delay range': 'Request delay range',
  'Max Conversations Per Run': 'Max Conversations Per Run',
  'Max total conversations per run': 'Max total conversations per run',
  'Close Tab After Export': 'Close Tab After Export',
  'Automatically close tabs spawned for background fetching':
    'Automatically close tabs spawned for background fetching',
  'Platform Schedule Details': 'Platform Schedule Details',
  Frequency: 'Frequency',
  'Per-platform max': 'Per-platform max',
  'Most chats to attempt from this platform in one scheduled run.':
    'Most chats to attempt from this platform in one scheduled run.',
  'Conversation concurrency': 'Conversation concurrency',
  'Conversation concurrency for {0}': 'Conversation concurrency for {0}',
  'Up to {0} detail reads may overlap for {1}. 1 is recommended; higher can finish sooner when requests are slow, but may trigger this provider’s rate limit.':
    'Up to {0} detail reads may overlap for {1}. 1 is recommended; higher can finish sooner when requests are slow, but may trigger this provider’s rate limit.',
  '{0} concurrent reads': '{0} concurrent reads',
  '1 — Recommended': '1 — Recommended',
  '1 — One platform at a time': '1 — One platform at a time',
  '2 — Balanced (recommended)': '2 — Balanced (recommended)',
  '3 — Fastest (up to 3 platforms)': '3 — Fastest (up to 3 platforms)',
  'Platforms in Parallel': 'Platforms in Parallel',
  'How many different providers may run together (1–3). This is separate from each provider’s conversation concurrency.':
    'How many different providers may run together (1–3). This is separate from each provider’s conversation concurrency.',
  'Minimum interval between starting detail reads for each provider ({0}s)':
    'Minimum interval between starting detail reads for each provider ({0}s)',
  'Total limit across every enabled platform in this one run (1–200). It is a safety budget, not the number saved forever.':
    'Total limit across every enabled platform in this one run (1–200). It is a safety budget, not the number saved forever.',
  Hourly: 'Hourly',
  'Every 6 Hours': 'Every 6 Hours',
  Daily: 'Daily',
  Weekly: 'Weekly',
  'Enable schedule for {0}': 'Enable schedule for {0}',
  'Frequency for {0}': 'Frequency for {0}',
  'Max limit for {0}': 'Max limit for {0}',
  'Background Task Status': 'Background Task Status',
  'Running Auto-Export...': 'Running Auto-Export...',
  'Last started:': 'Last started:',
  'Last finished:': 'Last finished:',
  'Exported:': 'Exported:',
  'Failed:': 'Failed:',
  'Recovered by page fallback:': 'Recovered by page fallback:',
  'Sign-in required': 'Sign-in required',
  'Ready — signed in': 'Ready — signed in',
  'Rate limited — retry later': 'Rate limited — retry later',
  'Check failed': 'Check failed',
  'Provider rate limit reached': 'Provider rate limit reached',
  'Conversation details unavailable': 'Conversation details unavailable',
  'Conversation details incomplete': 'Conversation details incomplete',
  'Page fallback unavailable': 'Page fallback unavailable',
  'Page fallback incomplete': 'Page fallback incomplete',
  'Export content could not be prepared': 'Export content could not be prepared',
  'Download request rejected': 'Download request rejected',
  'Download interrupted': 'Download interrupted',
  'Download did not complete in time': 'Download did not complete in time',
  'Export history could not be saved': 'Export history could not be saved',
  'Rate limited: {0}. New reads for these providers stopped; queued conversations remain eligible next run. Reduce conversation concurrency or increase the request delay before retrying.':
    'Rate limited: {0}. New reads for these providers stopped; queued conversations remain eligible next run. Reduce conversation concurrency or increase the request delay before retrying.',
  'Error:': 'Error:',
  'No background exports completed yet.': 'No background exports completed yet.',
  'Trigger Run Now': 'Trigger Run Now',
  'Clear Logs & History': 'Clear Logs & History',
  'Stopped by user. Completed files were kept; queued conversations will be eligible next run.':
    'Stopped by user. Completed files were kept; queued conversations will be eligible next run.',
  'Stop requested — finishing the current browser operation.':
    'Stop requested — finishing the current browser operation.',
  About: 'About',
  'Settings saved successfully!': 'Settings saved successfully!',
  'Settings could not be saved.': 'Settings could not be saved.',
  'Settings could not be saved. Please retry.': 'Settings could not be saved. Please retry.'
}

/** Preview page */
export const preview = {
  Rendered: 'Rendered',
  Markdown: 'Markdown',
  'Loading preview...': 'Loading preview...',
  'No conversation to preview': 'No conversation to preview',
  'Failed to load conversation': 'Failed to load conversation',
  'Copied!': 'Copied!',
  'Downloaded!': 'Downloaded!',
  'Format:': 'Format:',
  Selected: 'Selected',
  'Detecting...': 'Detecting...',
  'Extracting conversation content': 'Extracting conversation content',
  User: 'User',
  System: 'System',
  'Conversation {0} is unavailable for preview': 'Conversation {0} is unavailable for preview',
  'Conversation is unavailable': 'Conversation is unavailable',
  'Download failed': 'Download failed',
  'View GitHub Repository': 'View GitHub Repository',
  'Select all conversations': 'Select all conversations',
  'Select all': 'Select all',
  'Deselect all': 'Deselect all',
  'Conversation library': 'Conversation library',
  Schedule: 'Schedule',
  On: 'On',
  Off: 'Off',
  'Export interval': 'Export interval',
  'Runs every {0} minutes for enabled platforms. You can override an individual platform below.':
    'Runs every {0} minutes for enabled platforms. You can override an individual platform below.',
  'Scheduled export interval (minutes)': 'Scheduled export interval (minutes)',
  min: 'min',
  'Custom interval': 'Custom interval',
  'Interval (minutes)': 'Interval (minutes)',
  'Runs on a rolling interval from the last completed run. Very short intervals can trigger provider rate limits.':
    'Runs on a rolling interval from the last completed run. Very short intervals can trigger provider rate limits.',
  'Runs every {0} minutes, at or shortly after the interval is due.':
    'Runs every {0} minutes, at or shortly after the interval is due.',
  'Custom interval for {0}': 'Custom interval for {0}',
  Collapse: 'Collapse',
  Expand: 'Expand',
  Output: 'Output',
  'Saved to': 'Saved to',
  'Scheduled exports are Markdown only — the background worker cannot render PDF. PDF remains available from manual Current Chat and Bulk Export.':
    'Scheduled exports are Markdown only — the background worker cannot render PDF. PDF remains available from manual Current Chat and Bulk Export.',
  'Runs while Chrome and the extension are alive. The worker checks every 15 minutes, so a set time means at or shortly after it — never to the exact second.':
    'Runs while Chrome and the extension are alive. The worker checks every 15 minutes, so a set time means at or shortly after it — never to the exact second.',
  'Runs while Chrome and the extension are alive. Changing the interval above applies that rolling schedule to every enabled platform; individual platform settings can override it. A set time means at or shortly after it — never to the exact second.':
    'Runs while Chrome and the extension are alive. Changing the interval above applies that rolling schedule to every enabled platform; individual platform settings can override it. A set time means at or shortly after it — never to the exact second.',
  'Time (local)': 'Time (local)',
  Day: 'Day',
  'Runs at or shortly after {0}, local time.': 'Runs at or shortly after {0}, local time.',
  'No time set — runs on a rolling interval from the last run.':
    'No time set — runs on a rolling interval from the last run.',
  'Local time for {0}': 'Local time for {0}',
  'Weekday for {0}': 'Weekday for {0}',
  'Next run: {0}': 'Next run: {0}',
  'Due on the next background check': 'Due on the next background check',
  'Calculating next run…': 'Calculating next run…',
  'Checked {0}': 'Checked {0}',
  'Not checked yet': 'Not checked yet',
  'Status reflects the last background check; it does not keep your provider credentials.':
    'Status reflects the last background check; it does not keep your provider credentials.'
}

/** Generated Markdown/PDF documents */
export const exportedDocument = {
  'Untitled Conversation': 'Untitled Conversation',
  Metadata: 'Metadata',
  Platform: 'Platform',
  Model: 'Model',
  URL: 'URL',
  Messages: 'Messages',
  Created: 'Created',
  Attachments: 'Attachments',
  Artifacts: 'Artifacts',
  'AI-generated artifacts and research documents referenced in this conversation:':
    'AI-generated artifacts and research documents referenced in this conversation:',
  Artifact: 'Artifact',
  Type: 'Type',
  Language: 'Language',
  'MIME type': 'MIME type',
  Open: 'Open',
  Assistant: 'Assistant',
  Image: 'Image',
  'Image unavailable': 'Image unavailable',
  'Image attachment': 'Image attachment',
  'image omitted': 'image omitted',
  'external image content is not embedded': 'external image content is not embedded',
  'image unavailable': 'image unavailable',
  Attachment: 'Attachment',
  'Exported from {0} on {1}': 'Exported from {0} on {1}'
}

/** Selection export and fidelity warnings */
export const exportScope = {
  'Heuristic credential redaction only. Review names, private content and unrecognized secrets before sharing.':
    'Heuristic credential redaction only. Review names, private content and unrecognized secrets before sharing.',
  'Export scope': 'Export scope',
  'All messages': 'All messages',
  'Select messages': 'Select messages',
  'Last answer': 'Last answer',
  '{0} of {1} selected': '{0} of {1} selected',
  'Select message {0}': 'Select message {0}',
  'Partial export: only the selected messages are included. This is not a complete archive.':
    'Partial export: only the selected messages are included. This is not a complete archive.',
  'Partial export: {0} of {1} messages. This is not a complete conversation archive.':
    'Partial export: {0} of {1} messages. This is not a complete conversation archive.',
  'Archive bundles are unavailable for partial exports; download uses Markdown.':
    'Archive bundles are unavailable for partial exports; download uses Markdown.',
  'No assistant answer is available to export.': 'No assistant answer is available to export.',
  'Select at least one message to copy or download.':
    'Select at least one message to copy or download.',
  'Select at least one message to export': 'Select at least one message to export',
  'What this export includes': 'What this export includes',
  '{0} messages · {1} source references · {2} attachment labels · {3} artifact bodies':
    '{0} messages · {1} source references · {2} attachment labels · {3} artifact bodies',
  '{0} artifacts have no captured body. Only their available labels or links are included.':
    '{0} artifacts have no captured body. Only their available labels or links are included.',
  '{0} images have no available URL. Their labels remain in the export.':
    '{0} images have no available URL. Their labels remain in the export.',
  'External files are not downloaded. Remote images may expire. Interactive apps, Canvas documents and artifact versions are not guaranteed to be captured.':
    'External files are not downloaded. Remote images may expire. Interactive apps, Canvas documents and artifact versions are not guaranteed to be captured.',
  'The ZIP preserves captured inline artifact text. It does not replay interactive apps or include their server data.':
    'The ZIP preserves captured inline artifact text. It does not replay interactive apps or include their server data.'
}

/** Export results, workspace handoff and preset copy */
export const exportFlow = {
  'Exported: {0}': 'Exported: {0}',
  'Open download folder': 'Open download folder',
  'Could not open the download folder.': 'Could not open the download folder.',
  Cancelled: 'Cancelled',
  'Recapture failed: {0}': 'Recapture failed: {0}',
  'Showing the previous capture from {0}.': 'Showing the previous capture from {0}.',
  'This workspace handoff belongs to a different tab. Defaults were restored; please reselect conversations.':
    'This workspace handoff belongs to a different tab. Defaults were restored; please reselect conversations.',
  'The workspace handoff expired or was already used. Defaults were restored; please reselect conversations.':
    'The workspace handoff expired or was already used. Defaults were restored; please reselect conversations.',
  '{0} restored selection(s) are not in the refreshed list and were skipped.':
    '{0} restored selection(s) are not in the refreshed list and were skipped.',
  'Per-platform subfolders': 'Per-platform subfolders',
  'Browser default download folder': 'Browser default download folder',
  'Scope: {0} selected conversations · {1} · saved to {2}':
    'Scope: {0} selected conversations · {1} · saved to {2}',
  'Workspace opened without your current selection: session storage is unavailable.':
    'Workspace opened without your current selection: session storage is unavailable.',
  'Reading PDF': 'Reading PDF',
  'Editable Markdown': 'Editable Markdown',
  'Archive ZIP': 'Archive ZIP',
  'Your current selection could not be carried over: session storage is unavailable. The workspace was not opened.':
    'Your current selection could not be carried over: session storage is unavailable. The workspace was not opened.',
  'Open workspace without selection': 'Open workspace without selection'
}

/** Page snapshot and local recovery */
export const snapshot = {
  'Page snapshot': 'Page snapshot',
  'Capture page snapshot': 'Capture page snapshot',
  'Capturing…': 'Capturing…',
  'Save Markdown': 'Save Markdown',
  'Copy Markdown': 'Copy Markdown',
  'Copying…': 'Copying…',
  'Preview ↗': 'Preview ↗',
  'Export PDF ↗': 'Export PDF ↗',
  Recapture: 'Recapture',
  'Local recovery': 'Local recovery',
  'Protection on': 'Protection on',
  Paused: 'Paused',
  'Stop protection': 'Stop protection',
  'Open recovery page': 'Open recovery page',
  'Capture failed. Please retry.': 'Capture failed. Please retry.',
  'The page changed while capturing. Please retry.':
    'The page changed while capturing. Please retry.',
  'Saved {0}': 'Saved {0}',
  'This chat could not be verified as complete, so a page snapshot was saved instead: {0}. It contains what the page has loaded.':
    'This chat could not be verified as complete, so a page snapshot was saved instead: {0}. It contains what the page has loaded.',
  'A page snapshot could not be saved either: {0}':
    'A page snapshot could not be saved either: {0}',
  'Copy failed': 'Copy failed',
  'You can still save what this page shows with “Capture page snapshot” below.':
    'You can still save what this page shows with “Capture page snapshot” below.',
  'Copied Markdown!': 'Copied Markdown!',
  'Still generating': 'Still generating',
  'Generation stopped': 'Generation stopped',
  'Generation status unknown': 'Generation status unknown',
  'Captured: {0}': 'Captured: {0}',
  'Last saved: {0}': 'Last saved: {0}',
  'Save failed': 'Save failed',
  'Save failed: {0}': 'Save failed: {0}',
  'Preparing preview…': 'Preparing preview…',
  'Working…': 'Working…',
  'Download Markdown': 'Download Markdown',
  'Download PDF': 'Download PDF',
  'Cancel download': 'Cancel download',
  'Delete temporary snapshot': 'Delete temporary snapshot',
  'Download cancelled': 'Download cancelled',
  'Could not delete temporary snapshot': 'Could not delete temporary snapshot',
  'Local recovery drafts': 'Local recovery drafts',
  'No recovery drafts available.': 'No recovery drafts available.',
  'Loading recovery drafts…': 'Loading recovery drafts…',
  'Delete all drafts': 'Delete all drafts',
  'Delete permanently': 'Delete permanently',
  'Confirm deletion': 'Confirm deletion',
  'Untitled conversation': 'Untitled conversation',
  'Captured {0}': 'Captured {0}',
  'Last saved {0}': 'Last saved {0}',
  'The answer was still generating at capture time.':
    'The answer was still generating at capture time.',
  'Generation status at capture time is unknown.': 'Generation status at capture time is unknown.',
  'Snapshot output could not be prepared under the current settings.':
    'Snapshot output could not be prepared under the current settings.',
  'Page snapshot is unavailable for preview': 'Page snapshot is unavailable for preview',
  'Recovery draft is missing or invalid': 'Recovery draft is missing or invalid',
  Delete: 'Delete',
  Cancel: 'Cancel',
  'The source tab was closed before the capture finished. Please retry.':
    'The source tab was closed before the capture finished. Please retry.',
  'Open a supported conversation tab to capture a snapshot.':
    'Open a supported conversation tab to capture a snapshot.',
  'Download cancelled. Nothing was saved.': 'Download cancelled. Nothing was saved.',
  'Preview is unavailable right now.': 'Preview is unavailable right now.',
  'Protection could not be enabled. Please retry.':
    'Protection could not be enabled. Please retry.',
  'Protection could not be stopped. Please retry.':
    'Protection could not be stopped. Please retry.',
  'Save the conversation content currently loaded and readable on this page. The full history is not verified.':
    'Save the conversation content currently loaded and readable on this page. The full history is not verified.',
  'Scope: content observed on this page (DOM only)':
    'Scope: content observed on this page (DOM only)',
  'The source tab was closed. This captured snapshot can still be exported.':
    'The source tab was closed. This captured snapshot can still be exported.',
  'PDF opens in the preview page; keep that tab open until the download finishes.':
    'PDF opens in the preview page; keep that tab open until the download finishes.',
  'Markdown and PDF only — no ZIP archives, raw provider data, or tool records. Output follows your current privacy settings.':
    'Markdown and PDF only — no ZIP archives, raw provider data, or tool records. Output follows your current privacy settings.',
  'Local protection is on for this conversation.': 'Local protection is on for this conversation.',
  'Local protection is paused for this conversation.':
    'Local protection is paused for this conversation.',
  'Drafts can be viewed and cleared on the recovery page.':
    'Drafts can be viewed and cleared on the recovery page.',
  'Enable local protection for this conversation': 'Enable local protection for this conversation',
  'PDF export does not start automatically. Choose Download PDF below when you are ready.':
    'PDF export does not start automatically. Choose Download PDF below when you are ready.',
  'Copy and download are disabled. Adjust the output settings and reopen the preview to export this capture.':
    'Copy and download are disabled. Adjust the output settings and reopen the preview to export this capture.',
  'Saved checkpoints contain only observed page content, not complete verified history. They cannot restore a conversation to its provider.':
    'Saved checkpoints contain only observed page content, not complete verified history. They cannot restore a conversation to its provider.',
  'Drafts stay only in this browser — retained for up to 7 days and limited to 4 MiB.':
    'Drafts stay only in this browser — retained for up to 7 days and limited to 4 MiB.',
  'Drafts stay only in this browser and are limited to 4 MiB in total.':
    'Drafts stay only in this browser and are limited to 4 MiB in total.',
  'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser, for 7 days unless you choose a longer time on the recovery page, up to 4 MiB in total. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.':
    'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser, for 7 days unless you choose a longer time on the recovery page, up to 4 MiB in total. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.',
  'Enable expanded local storage': 'Enable expanded local storage',
  'Use default storage limits': 'Use default storage limits',
  'Expanded storage is on: no fixed draft byte limit. Browser and disk limits still apply; at most 20 drafts.':
    'Expanded storage is on: no fixed draft byte limit. Browser and disk limits still apply; at most 20 drafts.',
  'Default storage: 1 MiB per draft, 4 MiB total, at most 20 drafts. Existing drafts are not evicted to make room.':
    'Default storage: 1 MiB per draft, 4 MiB total, at most 20 drafts. Existing drafts are not evicted to make room.',
  'Expanded storage needs browser permission. It does not upload or sync drafts. Returning to default limits keeps existing drafts but may pause new saves.':
    'Expanded storage needs browser permission. It does not upload or sync drafts. Returning to default limits keeps existing drafts but may pause new saves.',
  'Storage permission was not granted. Existing drafts were retained.':
    'Storage permission was not granted. Existing drafts were retained.',
  'Storage setting could not be saved. Please retry.':
    'Storage setting could not be saved. Please retry.',
  'Save Markdown directly': 'Save Markdown directly',
  'Direct Markdown saving does not use the 1 MiB temporary preview cache.':
    'Direct Markdown saving does not use the 1 MiB temporary preview cache.',
  'Markdown saved.': 'Markdown saved.',
  'Download failed or was cancelled. Please retry.':
    'Download failed or was cancelled. Please retry.',
  'Local recovery is off by default and stays only in this browser. Default limits are 7 days and 4 MiB total. Change retention or enable expanded storage on the recovery page. Nothing is uploaded or synced; protection does not resume after a browser restart.':
    'Local recovery is off by default and stays only in this browser. Default limits are 7 days and 4 MiB total. Change retention or enable expanded storage on the recovery page. Nothing is uploaded or synced; protection does not resume after a browser restart.',
  'Keep drafts for': 'Keep drafts for',
  '{0} days': '{0} days',
  'Until I delete them': 'Until I delete them',
  'Retention could not be saved. Please retry.': 'Retention could not be saved. Please retry.',
  'Open fixed snapshot preview (copy / Markdown / PDF)':
    'Open fixed snapshot preview (copy / Markdown / PDF)',
  'Heuristic safe-share: {0} redactions; review for remaining sensitive information.':
    'Heuristic safe-share: {0} redactions; review for remaining sensitive information.',
  'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser — retained for up to 7 days and limited to 4 MiB. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.':
    'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser — retained for up to 7 days and limited to 4 MiB. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.',
  "Stopping protection does not delete saved drafts. Deleting a draft also stops that draft's protection, and protection does not resume by itself.":
    "Stopping protection does not delete saved drafts. Deleting a draft also stops that draft's protection, and protection does not resume by itself.",
  'Permanently delete all local recovery drafts? This cannot be undone. Any draft still under protection loses that protection and it does not resume by itself.':
    'Permanently delete all local recovery drafts? This cannot be undone. Any draft still under protection loses that protection and it does not resume by itself.',
  'Permanently delete this local recovery draft? This cannot be undone. If this draft is still protected, protection stops and does not resume by itself.':
    'Permanently delete this local recovery draft? This cannot be undone. If this draft is still protected, protection stops and does not resume by itself.',
  'Page snapshot · captured at {0}. Includes only conversation content loaded and readable on this page at capture time; complete history has not been verified. Unloaded messages and external attachment contents may be absent.':
    'Page snapshot · captured at {0}. Includes only conversation content loaded and readable on this page at capture time; complete history has not been verified. Unloaded messages and external attachment contents may be absent.',
  'External image content may be unavailable.': 'External image content may be unavailable.',
  'Recovery request failed. Please retry.': 'Recovery request failed. Please retry.',
  'Invalid recovery list': 'Invalid recovery list',
  'Recovery list unavailable': 'Recovery list unavailable',
  'Recovery draft unavailable': 'Recovery draft unavailable',
  'Preview could not be opened': 'Preview could not be opened',
  'The recovery drafts could not be deleted. Saved content was retained; please retry.':
    'The recovery drafts could not be deleted. Saved content was retained; please retry.',
  'The recovery draft could not be deleted. Saved content was retained; please retry.':
    'The recovery draft could not be deleted. Saved content was retained; please retry.'
}

/** Quick start, onboarding and popup main flow */
export const onboarding = {
  'Download ZIP': 'Download ZIP',
  'Capture without downloading': 'Capture without downloading',
  'Capture first to inspect or copy the page before saving. The main save button above captures and downloads in one step.':
    'Capture first to inspect or copy the page before saving. The main save button above captures and downloads in one step.',
  'Quick start': 'Quick start',
  '1. Open your chat': '1. Open your chat',
  'Open a conversation on a supported site, then click the extension icon again.':
    'Open a conversation on a supported site, then click the extension icon again.',
  '2. Choose a file': '2. Choose a file',
  'PDF for reading or printing. Markdown for editing. ZIP for an archive with inline source files.':
    'PDF for reading or printing. Markdown for editing. ZIP for an archive with inline source files.',
  '3. Save and find it': '3. Save and find it',
  'Files go to your browser download folder unless you choose another location in Settings.':
    'Files go to your browser download folder unless you choose another location in Settings.',
  'Preview lets you select messages or save only the last answer.':
    'Preview lets you select messages or save only the last answer.',
  'No exporter account. Chats are processed in your browser; preview copies and optional recovery drafts use extension storage. External images may load from their original sites.':
    'No exporter account. Chats are processed in your browser; preview copies and optional recovery drafts use extension storage. External images may load from their original sites.',
  'Preview & select messages': 'Preview & select messages',
  'PDF for reading or printing.': 'PDF for reading or printing.',
  'ZIP contains Markdown, a manifest and captured inline files. External files are not downloaded.':
    'ZIP contains Markdown, a manifest and captured inline files. External files are not downloaded.',
  'Markdown for editing in a notes app.': 'Markdown for editing in a notes app.',
  'Complete history could not be verified. This action saves only content loaded on this page as a labelled snapshot, not a complete archive.':
    'Complete history could not be verified. This action saves only content loaded on this page as a labelled snapshot, not a complete archive.',
  'Preview page snapshot PDF': 'Preview page snapshot PDF',
  'Save page snapshot Markdown': 'Save page snapshot Markdown',
  'The snapshot filename includes its capture time and is not added to complete-archive history.':
    'The snapshot filename includes its capture time and is not added to complete-archive history.',
  'Saved to: {0}': 'Destination: {0}',
  'Choose a location when saving': 'Choose a location when saving',
  'Change in Settings': 'Change in Settings',
  'Share copy is on. Common credentials are hidden, but review private content before sharing.':
    'Share copy is on. Common credentials are hidden, but review private content before sharing.',
  'Source structure is verified, not authenticity or all external resources.':
    'Source structure is verified, not authenticity or all external resources.'
}

/** Provider error messages */
export const providerErrors = {
  'No conversation open': 'No conversation open',
  'Open a conversation for current-chat export, or use Bulk Export to load account history.':
    'Open a conversation for current-chat export, or use Bulk Export to load account history.',
  '{0} could not verify the complete conversation. Reload the provider page and retry.':
    '{0} could not verify the complete conversation. Reload the provider page and retry.',
  'Sign in to the provider, then refresh the conversation list.':
    'Sign in to the provider, then refresh the conversation list.',
  'History loading timed out. Showing only visible sidebar conversations; refresh to retry.':
    'History loading timed out. Showing only visible sidebar conversations; refresh to retry.',
  'History could not be loaded. Reload the provider page and refresh the list.':
    'History could not be loaded. Reload the provider page and refresh the list.',
  'Provider read timed out. Refresh to retry.': 'Provider read timed out. Refresh to retry.',
  'The operation failed. Reload the provider page and retry.':
    'The operation failed. Reload the provider page and retry.'
}

/** Optional weekday and hour window for automatic scheduled exports */
export const scheduleWindow = {
  'Automatic export days & hours': 'Automatic export days & hours',
  'Device local time zone: {0}': 'Device local time zone: {0}',
  'Limit to selected weekdays': 'Limit to selected weekdays',
  'Weekdays (Mon–Fri)': 'Weekdays (Mon–Fri)',
  'Weekdays means Monday–Friday; public holidays are not excluded.':
    'Weekdays means Monday–Friday; public holidays are not excluded.',
  'Limit to a daily time window': 'Limit to a daily time window',
  'Window start (inclusive)': 'Window start (inclusive)',
  'No weekdays selected — automatic exports are paused.':
    'No weekdays selected — automatic exports are paused.',
  'Choose valid, different start and end times — automatic exports are paused.':
    'Choose valid, different start and end times — automatic exports are paused.',
  'An overnight window belongs to its starting weekday. After the window closes, no new provider requests start; downloads already started can finish. Run now bypasses these restrictions.':
    'An overnight window belongs to its starting weekday. After the window closes, no new provider requests start; downloads already started can finish. Run now bypasses these restrictions.',
  'Runs immediately, bypassing the next-due check and allowed days/hours':
    'Runs immediately, bypassing the next-due check and allowed days/hours',
  'No automatic run: check weekdays, window and platform time.':
    'No automatic run: check weekdays, window and platform time.',
  'Allowed window ended. New provider requests stopped and this run was not recorded as finished; completed files were kept and queued work stays eligible next time.':
    'Allowed window ended. New provider requests stopped and this run was not recorded as finished; completed files were kept and queued work stays eligible next time.',
  'With days/hours restrictions, the browser checks once per minute. Platform export frequencies stay unchanged.':
    'With days/hours restrictions, the browser checks once per minute. Platform export frequencies stay unchanged.',
  'Window end (inclusive minute)': 'Window end (inclusive minute)',
  'Interval schedules follow window start + N × interval, not save time or last run. Only the latest due slot runs after a late wake. Explicit daily/weekly times take priority.':
    'Interval schedules follow window start + N × interval, not save time or last run. Only the latest due slot runs after a late wake. Explicit daily/weekly times take priority.'
}

export const en = {
  ...exportOptions,
  ...popup,
  ...formatSelector,
  ...options,
  ...preview,
  ...exportedDocument,
  ...exportScope,
  ...exportFlow,
  ...snapshot,
  ...onboarding,
  ...providerErrors,
  ...scheduleWindow,
  'Stage recently changed chats': 'Stage recently changed chats',
  'Save verified versions as Markdown in AI Chat Exports/ChatGPT Recent.':
    'Save verified versions as Markdown in AI Chat Exports/ChatGPT Recent.',
  'Recent ChatGPT detail requests per run': 'Recent ChatGPT detail requests per run',
  'The total run limit and shared request delay also apply. A higher limit does not guarantee more downloads or continued access.':
    'The total run limit and shared request delay also apply. A higher limit does not guarantee more downloads or continued access.',
  'Each scheduled check reads one page for today and yesterday in your local time. A weekly schedule can miss several days. Turning this off pauses the ChatGPT schedule.':
    'Each scheduled check reads one page for today and yesterday in your local time. A weekly schedule can miss several days. Turning this off pauses the ChatGPT schedule.',
  'Stopped after {0} failed attempts in a row.': 'Stopped after {0} failed attempts in a row.',
  'The first list page may not cover the full activity window.':
    'The first list page may not cover the full activity window.',
  '{0} not attempted on this page, {1} with no known saved version, {2} already up to date.':
    '{0} not attempted on this page, {1} with no known saved version, {2} already up to date.',
  'ChatGPT checks are paused until {0} after a provider restriction.':
    'ChatGPT checks are paused until {0} after a provider restriction.',
  'Rate limited. Resumes automatically after {0}.': 'Rate limited. Resumes automatically after {0}.'
}

export type MessageKey = keyof typeof en
