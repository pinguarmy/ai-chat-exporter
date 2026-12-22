// English is the source of truth: every key is a `MessageKey` and every value the English copy.
// Sections are by domain; keys must be unique across sections.

/** Export options, diagnostics, share copy, ZIP package and bulk-selection rules */
export const exportOptions = {
  'Keep this popup open until the export finishes.':
    'Keep this popup open until the export finishes.',
  'Interactive HTML': 'Interactive HTML',
  'Thinking process': 'Thinking process',
  'Search and tools': 'Search and tools',
  'Searched: {0}': 'Searched: {0}',
  'Web search': 'Web search',
  '{0} results': '{0} results',
  'Opened page': 'Opened page',
  Tool: 'Tool',
  'Include thinking process': 'Include thinking process',
  'Adds the thinking the provider shows for each answer. HTML files keep it folded.':
    'Adds the thinking the provider shows for each answer. HTML files keep it folded.',
  'Include search details': 'Include search details',
  'Adds what the assistant searched for, the pages it found or opened, and the code it ran.':
    'Adds what the assistant searched for, the pages it found or opened, and the code it ran.',
  HTML: 'HTML',
  'HTML (.html)': 'HTML (.html)',
  'Export as HTML': 'Export as HTML',
  'Download HTML': 'Download HTML',
  'Web page with working charts and buttons': 'Web page with working charts and buttons',
  'HTML for reading in a browser, with working charts, buttons and canvases.':
    'HTML for reading in a browser, with working charts, buttons and canvases.',
  Contents: 'Contents',
  Copied: 'Copied',
  'Source code': 'Source code',
  Interactive: 'Interactive',
  'Open full size': 'Open full size',
  Close: 'Close',
  Print: 'Print',
  'Switch theme': 'Switch theme',
  'Back to top': 'Back to top',
  'Saved offline copy. Sending or loading more data is not possible here.':
    'Saved offline copy. Sending or loading more data is not possible here.',
  'Save what this page shows': 'Save what this page shows',
  'Saved as an unverified copy: only what the page has loaded, possibly incomplete, and not added to export history.':
    'Saved as an unverified copy: only what the page has loaded, possibly incomplete, and not added to export history.',
  'This chat could not be verified as complete.': 'This chat could not be verified as complete.',
  'Save unverified copy': 'Save unverified copy',
  'Nothing readable was found on this page.': 'Nothing readable was found on this page.',
  'Unverified copy: contains only what the page had loaded. The provider could not confirm that this conversation is complete.':
    'Unverified copy: contains only what the page had loaded. The provider could not confirm that this conversation is complete.',
  'Export diagnostics': 'Export diagnostics',
  unresolved_references: 'unresolved_references',
  duplicate_message_ids: 'duplicate_message_ids',
  tool_calls_without_observed_result: 'tool_calls_without_observed_result',
  'Failed: {0}': 'Failed: {0}',
  'Conversation ID': 'Conversation ID',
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
  'Includes Markdown, hashes, inline artifacts and downloadable ChatGPT images. Other external attachments are not downloaded.':
    'Includes Markdown, hashes, inline artifacts and downloadable ChatGPT images. Other external attachments are not downloaded.',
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
  '{0} messages': '{0} messages',
  Unknown: 'Unknown',
  'Quick Export': 'Quick Export',
  'Export failed': 'Export failed',
  'Could not read this conversation.': 'Could not read this conversation.',
  'No conversation to export': 'No conversation to export',
  'Advanced Export Options': 'Advanced Export Options',
  'Conversation Details': 'Conversation Details',
  'Show platform, model, date, and a link to the original chat under the title':
    'Show platform, model, date, and a link to the original chat under the title',
  'Add the number of messages to the details line':
    'Add the number of messages to the details line',
  'Technical Details': 'Technical Details',
  'Add transcript source, verification, and timestamp coverage for archiving':
    'Add transcript source, verification, and timestamp coverage for archiving',
  'Open original chat': 'Open original chat',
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
  'Runs while the browser and the extension are running, at or shortly after each interval.':
    'Runs while the browser and the extension are running, at or shortly after each interval.',
  'Runs immediately, ignoring the interval and any rate-limit pause.':
    'Runs immediately, ignoring the interval and any rate-limit pause.',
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
  Frequency: 'Frequency',
  'Per-platform max': 'Per-platform max',
  'Minimum interval between starting detail reads for each provider ({0}s)':
    'Minimum interval between starting detail reads for each provider ({0}s)',
  Hourly: 'Hourly',
  'Every 6 Hours': 'Every 6 Hours',
  Daily: 'Daily',
  Weekly: 'Weekly',
  'Enable schedule for {0}': 'Enable schedule for {0}',
  'Max limit for {0}': 'Max limit for {0}',
  'Background Task Status': 'Background Task Status',
  'Running Auto-Export...': 'Running Auto-Export...',
  'Last started:': 'Last started:',
  'Last finished:': 'Last finished:',
  'Exported:': 'Exported:',
  'Failed:': 'Failed:',
  'Sign-in required': 'Sign-in required',
  'Ready — signed in': 'Ready — signed in',
  'Rate limited — retry later': 'Rate limited — retry later',
  'Check failed': 'Check failed',
  'Download interrupted': 'Download interrupted',
  'Error:': 'Error:',
  'No background exports completed yet.': 'No background exports completed yet.',
  'Trigger Run Now': 'Trigger Run Now',
  'Clear Logs & History': 'Clear Logs & History',
  'Stopped by user. Completed files were kept; queued conversations will be eligible next run.':
    'Stopped by user. Completed files were kept; queued conversations will be eligible next run.',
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
  'Format:': 'Format:',
  Selected: 'Selected',
  'Detecting...': 'Detecting...',
  'Extracting conversation content': 'Extracting conversation content',
  User: 'User',
  System: 'System',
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
  min: 'min',
  Collapse: 'Collapse',
  Expand: 'Expand',
  'Saved to': 'Saved to',
  Day: 'Day',
  'Next run: {0}': 'Next run: {0}',
  'Due on the next background check': 'Due on the next background check',
  'Not checked yet': 'Not checked yet'
}

/** Generated Markdown/PDF documents */
export const exportedDocument = {
  'Untitled Conversation': 'Untitled Conversation',
  Platform: 'Platform',
  Model: 'Model',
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
  'image unavailable': 'image unavailable',
  'included in PDF and ZIP exports': 'included in PDF and ZIP exports',
  'image could not be downloaded': 'image could not be downloaded',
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
  'Per-platform subfolders': 'Per-platform subfolders',
  'Browser default download folder': 'Browser default download folder',
  'Scope: {0} selected conversations · {1} · saved to {2}':
    'Scope: {0} selected conversations · {1} · saved to {2}',
  'Reading PDF': 'Reading PDF',
  'Editable Markdown': 'Editable Markdown',
  'Archive ZIP': 'Archive ZIP'
}

/** Preview and download actions */
export const snapshot = {
  'Copy Markdown': 'Copy Markdown',
  'Copy failed': 'Copy failed',
  'Download Markdown': 'Download Markdown',
  'Download PDF': 'Download PDF',
  'Cancel download': 'Cancel download',
  'Download cancelled': 'Download cancelled',
  Delete: 'Delete',
  Cancel: 'Cancel',
  'Preview is unavailable right now.': 'Preview is unavailable right now.'
}

/** Quick start, onboarding and popup main flow */
export const onboarding = {
  'Download ZIP': 'Download ZIP',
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
  'Rate limited. Resumes automatically after {0}.': 'Rate limited. Resumes automatically after {0}.'
}

export type MessageKey = keyof typeof en
