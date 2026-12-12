# AI Chat Exporter: Architecture Guide

This guide explains **how the exporter works and why**: the module layout, the data-integrity model that decides when a transcript may be called complete, and the design decisions behind each provider integration. Read it before changing a parser, an exporter or the bulk/scheduled paths.

Where the other documents fit:

| Document | Audience | Covers |
| --- | --- | --- |
| [README.md](README.md) / [README.zh-CN.md](README.zh-CN.md) | Users | What it is, install links, quick usage, privacy, support |
| [docs/user-guide.md](docs/user-guide.md) | Users | Detailed feature manual: selection, bulk, filenames, folders, scheduled export |
| [CONTRIBUTING.md](CONTRIBUTING.md) | Contributors | Setup, scripts, workflow, code style, build and load |
| **GUIDE.md** (this file) | Contributors | Architecture, integrity rules, provider authority, adding a platform |
| [src/README.md](src/README.md) | Contributors | Layer import rules and where new code goes |
| [docs/MAINTENANCE.md](docs/MAINTENANCE.md), [docs/release-workflow.md](docs/release-workflow.md) | Maintainers | Verification gates, publishing |

## Source Layout

The authoritative layer rules (including what each layer may import) are in [src/README.md](src/README.md). In short:

```
src/
├── core/          Pure logic, no chrome.*: Conversation model, integrity/verification,
│                  exporters (Markdown, HTML/PDF, ZIP archive), filename, share redaction, i18n/
├── providers/     Provider-specific and parser-shared code: parser-runtime.ts,
│                  parser-fallback.ts, provider APIs, message normalizers, provider errors
├── platform/      chrome.* adapters: settings store, downloads, export history,
│                  recovery drafts, typed background messages
├── hooks/         React hooks shared by popup, options and tabs
├── background/    Service worker modules (wired by start.ts): manual and scheduled export,
│                  downloads, recovery, message routing
├── components/    popup/ and options/ UI plus shared components
├── contents/      One parser module per provider (chatgpt, claude, deepseek, gemini, grok)
├── entrypoints/   WXT entrypoints: background, one content script per provider, one HTML page each
│                  for popup, options and the tabs/ pages
├── tabs/          preview, export-workspace and recovery pages
├── styles/        popup, options, print, workspace, snapshot and recovery CSS
├── popup.tsx      Popup entry (Current + Bulk tabs)
└── options.tsx    Settings page entry
tests/             Vitest suite mirroring src/ (see tests/README.md)
```

## Design System

All styles use CSS custom properties defined in `src/styles/popup.css`.

### Color Palette
| Variable | Light | Dark | Usage |
|---|---|---|---|
| `--bg-primary` | `#ffffff` | `#0f172a` | Card backgrounds |
| `--bg-secondary` | `#f9fafb` | `#1e293b` | Subtle backgrounds |
| `--text-primary` | `#111827` | `#f8fafc` | Main text |
| `--text-secondary` | `#4b5563` | `#cbd5e1` | Muted text |
| `--primary` | `#6366f1` | `#6366f1` | Buttons, accents |
| `--success` | `#22c55e` | `#22c55e` | Success messages |
| `--error` | `#ef4444` | `#ef4444` | Error messages |

### Geometry
| Variable | Value | Usage |
|---|---|---|
| `--radius-sm` | `4px` | Chips, badges |
| `--radius-md` | `8px` | Cards, inputs |
| `--radius-lg` | `12px` | Chat bubbles |
| `--radius-full` | `9999px` | Pills, toggles |

### Typography
Font stack: `-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif`

## Core Data-Integrity Model

The exporter intentionally separates **what the transcript looks like** from **whether its source proves completeness**.

`Conversation` may carry:

- `source`: `api`, `dom`, or `mixed`
- `sourceCompleteness`: `verified` or `unverified`

`conversation-integrity.ts` provides two related checks:

- transcript-shape analysis: message counts, recognized roles, empty content, one-sided conversations
- exportability: whether this source is safe to save as an archive

A provider-verified API transcript may legitimately be one-sided (for example the user stopped generation). An explicitly unverified DOM snapshot is never promoted to a complete archive merely because it contains both user and assistant turns.

### Claude-specific authority rule

Claude virtualizes long histories in the live DOM. Therefore:

1. DOM parsing remains useful for rendered formatting/media and page state.
2. Claude DOM conversations are marked `sourceCompleteness: 'unverified'`.
3. Current/detail export requires provider API detail.
4. Claude's active API branch must be structurally valid: the selected leaf's parent chain must reach a real root with no missing parent or cycle.
5. A failed/unverifiable Claude API detail request produces a visible error. It does **not** silently downgrade to DOM for archival export.

Do not replace this structural rule with message-count ratios such as “80 records became 8”. A legitimate active fork may be short while abandoned branches are much larger; conversely, a small response can still have a broken parent chain.

### ChatGPT-specific authority rule

ChatGPT detail responses may contain a `mapping` tree with abandoned edits and regenerated answers. Therefore:

1. A mapping response is verified only when the explicit `current_node` exists and its parent chain reaches a real root without a missing parent or cycle.
2. A best-effort leaf selected because `current_node` is absent remains diagnostic and unverified.
3. Older flat `messages` detail responses remain supported as provider API transcripts.
4. The live DOM is marked unverified and may enrich a verified API transcript with confidently matched rendered media; it cannot replace a failed branch verification.

## How Each Feature Works

### 1. Platform Auto-Detection

`popup.tsx` checks the active tab hostname and maps it to a supported provider. Provider content scripts are injected only on their configured matches.

### 2. Current Conversation Parsing

Each provider parser implements the shared `ParserRuntimeParser` contract used by `parser-runtime.ts`.

Typical flow:

1. Parse the currently rendered page.
2. Resolve current conversation ID.
3. Fetch provider detail when supported/required.
4. Apply provider-specific source authority rules.
5. Return the exportable conversation or an explicit failure.

For Claude and ChatGPT, structurally verified API detail is authoritative and the DOM is enrichment-only for archive purposes.

### 3. Provider Active-Branch Resolution

Claude API detail may return a tree containing regenerated/abandoned siblings. `resolveClaudeActiveBranch()` selects one branch using, in order:

1. explicit current/active leaf pointer when supplied by the provider;
2. provider active flags;
3. the longest structurally complete leaf chain when no active pointer exists.

A selected chain is accepted only if it reaches a root. Missing parents, cycles, or an explicit leaf that is absent from the payload are treated as integrity failures.

ChatGPT follows the same root-reaching invariant through `resolveChatGptActiveBranch()`, but its explicit `current_node` is required for verification. A missing pointer may still produce a best-effort transcript for diagnostics, never a verified archive.

### 4. Conversation List Fetching (Bulk)

Bulk history uses provider APIs where available. History completeness is separate from the number of items currently returned.

Provider list responses expose completeness metadata when API pagination or a sidebar fallback can be distinguished:

```ts
{
  data: ConversationListItem[],
  meta: {
    source: 'api' | 'sidebar',
    complete: boolean,
    pagesFetched?: number
  }
}
```

For Claude specifically, if page 1 succeeds but a later page fails, the items already retrieved may still be shown, but the UI must label the history as **partial**. ChatGPT, DeepSeek, and Grok discard a partially paginated API list and fall back to the visible sidebar. In every provider, sidebar fallback is explicitly incomplete.

### 5. Rendered Media Enrichment

Provider API text/order remains authoritative when it wins source selection, but the live DOM can contain browser-resolved image URLs unavailable in the API payload.

`mergeRenderedImageAttachments()` aligns rendered messages to authoritative messages using:

1. exact provider message ID;
2. unique normalized message text;
3. same-role ordinal position counted from the **end** of the rendered window plus text similarity.

The third rule is important for virtualized chats. For example, API messages `72..79` may correspond to DOM indexes `0..7`; raw array-index equality is not a valid alignment rule.

Media enrichment must remain conservative: unrelated same-role turns must never receive an image merely because their positions are similar.

### 6. Export Formats

**Markdown** (`export-markdown.ts`):
- optional metadata header
- role-labelled messages in conversation order
- fenced code blocks
- Markdown images/attachment references
- artifact section when enabled

**ZIP archive** (`export-archive.ts`):
- `conversation.md`, `references.json`, `trace.json`, `manifest.json` and inline artifact files
- manifest hashes each payload and records source diagnostics and unavailable coverage
- not offered for partial selections or page snapshots

**PDF** (`export-pdf.ts`, HTML rendering in `export-html.ts`, shared with the preview page):
- styled HTML representation
- multi-page rendering
- optional searchable/copyable text layer
- direct download through extension download handling

### 7. Filename Templates

The user-facing token table and examples are in the [user guide](docs/user-guide.md#custom-filenames). Notable rules: `{date}` falls back to export time, while `{last_message_date}` / `{last_message_datetime}` are device-local, reported as `unknown` when missing, and never fall back to export time. `{id}` keeps its eight-character behavior; `{full_id}` is the full sanitized ID.

Engine: `src/core/filename.ts` → `generateFilename(pattern, conversation, index?)`

The last-message tokens and metadata share `visibleMessageTimes()` in
`src/core/transcript-metadata.ts`. They describe exported messages, not a
provider's generic `updated_at` or edits to older content. Metadata reports
timestamp coverage so sparse data is not mistaken for proof of inactivity.

### 8. Download Folders

Setting: `default | by-platform | custom` (see the [user guide](docs/user-guide.md#download-folders)).

Browser-extension downloads remain inside the browser's download flow. Interactive exports may use Save As; scheduled exports do not open a chooser.

### 9. Bulk Export Flow

1. User opens Bulk tab.
2. Fetch provider history via `FETCH_ALL_CONVERSATIONS` where supported.
3. Display source/completeness state when available.
4. User selects conversations.
5. Fetch each authoritative detail sequentially/with bounded provider traffic.
6. Validate exportability.
7. Render/download each valid conversation; one failed item does not abort the whole queue.
8. Record completed exports for deduplication.

For Claude, foreground bulk does not open a background tab merely to repeat the same authoritative API path after a deterministic detail failure.

**Provider throttling.** Large runs (a few hundred Claude detail requests in a row was reported in issue #46) can make a provider or its CDN throttle the account. That is not a transcript problem, and the extension treats it as a reason to slow down, not to fail chats.

- **Detection.** ChatGPT, Claude, DeepSeek and Grok list/detail reads classify HTTP 429/502/503/504/529, a Cloudflare challenge (`cf-mitigated`, or an HTML body where JSON was promised) and 403/5xx responses carrying `Retry-After` as `ProviderRateLimitError`, carrying the provider's `Retry-After` as a number only. Gemini (Google, not Cloudflare) counts only 429/503 or an explicit `Retry-After`. A JSON 401/403 stays an authentication failure everywhere. The parser runtime answers every throttled read as `{ error: PROVIDER_RATE_LIMITED_ERROR, meta: { rateLimited: true, retryAfterMs? } }` (`rateLimitedResponse`), and `readRateLimit` reads that shape, the error or the sentinel string. A throttled history page is retried in-parser up to three times (5 s / 15 s / 45 s or `Retry-After` up to 2 min, `src/providers/throttle-retry.ts`); a list cut short is returned with `complete: false, rateLimited: true` and is never treated as complete.
- **Pacing.** Every bulk path spaces provider reads with `AdaptiveThrottle` (`src/core/adaptive-throttle.ts`): a per-provider base interval (Claude 2 s, ChatGPT/DeepSeek 1.2 s, Gemini/Grok 1.5 s) plus jitter. A throttle doubles the interval (up to 20 s) and backs off for the longer of `Retry-After` and an escalating 30 s, 1, 2, 5, 10, 15 min step, then retries the **same** chat; steady success relaxes the interval again. A run only pauses after too many throttles in a row, a single wait beyond its limit, or its total wait budget.
- **No pressure amplifiers.** A throttled read never opens a fallback provider page (popup bulk, background job or scheduled run), and a background-tab read stops polling at the first throttled answer.
- **Background job** (the default Markdown bulk path). It reads every conversation through ONE provider tab per platform (a tab you already have open, which it never closes, or a single inactive tab it opens and closes itself) with one `FETCH_CONVERSATION_DETAIL` call per chat, instead of loading a full provider page per chat. Only non-Claude chats whose direct answer is neither throttled nor usable fall back to a per-conversation tab. On a throttle the job saves `status: 'waiting'` with `resumeAt`, sleeps in 20 s chunks that touch `chrome.storage.local`, registers the `manual-export-resume` alarm, then retries the same chat. A worker restart keeps the job waiting and the alarm resumes it with the persisted throttle state. Limits (`BACKGROUND_THROTTLE_LIMITS`): a single wait over one hour, eight throttles in a row, or four hours of waiting make the job `interrupted` (`interruptReason: 'rate_limited'`, untried chats stay untried, completed files are kept) with one automatic resume at `resumeAt`; after that, **Resume remaining** continues it.
- **Foreground popup run** (PDF, or Markdown with a save dialog). The popup shows "… is limiting requests. Resuming automatically in m:ss" and retries the same chat; **Stop** works during the wait. Its limits are tighter because the popup must stay open (`FOREGROUND_THROTTLE_LIMITS`: 15 min per wait, six in a row, one hour in total); after that it stops, keeps completed files and lists the current and untried chats under **Retry failed** with a suggested time.
- Five consecutive non-throttle failures still stop either run (`BULK_CONSECUTIVE_FAILURE_LIMIT`). Throttling is server-side, which is why it survives restarting the browser or reinstalling. Scheduled runs are covered in section 10. Not live-tested against signed-in provider accounts.

### 10. Scheduled Export

Scheduled export uses the same exportability contract as manual/bulk export. It must not create a weaker archive merely because it is running in the background.

Provider requests are paced/bounded, run state is persisted, completed exports are deduplicated, and safe aggregate failure categories are retained without storing conversation text in diagnostics.

Archive-once and repeat use provider list metadata to decide whether to advance the existing last-run checkpoint after an export attempt.

#### Adaptive pacing and provider cooldown

Scheduled detail reads go through `AdaptiveThrottle` (`src/core/adaptive-throttle.ts`) instead of a fixed delay. The base spacing is `max(Request Rate Limit Delay, BASE_REQUEST_INTERVAL_MS[provider])`, so the user's setting is a floor. The throttle serializes read starts, which keeps **Max concurrent conversations** overlap semantics: slow reads overlap, starts stay spaced. Spacing doubles after a throttle, relaxes after steady success, and a provider `Retry-After` is honoured.

- A throttled read (`readRateLimit` on the response: `meta.rateLimited`, optional `meta.retryAfterMs`) **never triggers the page fallback**. `resolveScheduledConversation` returns `rate_limited` directly with the `retryAfterMs`, because opening a whole provider page adds load when the provider is pushing back.
- A short throttle is waited out inside the run (`SCHEDULED_THROTTLE_LIMITS`: single wait at most 5 minutes, 4 consecutive throttles, 20 minutes of waiting in total) and the same conversation is retried. The retry reuses its run-budget claim and records no failure. A wait that would end at or after the automatic-run deadline is not taken: the window never leaks past its end.
- A longer throttle stops new reads for that provider only. Remaining conversations are untried, not failed, and stay eligible.
- The run then persists a per-provider **cooldown** (`scheduledExport-rateLimit-<platform>` = `{ until, streak }`, numbers only). The due scan in `scheduled-export.ts` skips that provider until `until`, so the one-minute window wake-ups cannot hammer it. `lastRun` is not advanced, so the provider retries as soon as the cooldown ends instead of waiting a full interval. Repeat mode is the one exception: it has no dedup index, so resuming re-exports the batch from its start. When **Overwrite same-name scheduled files** is on, that only refreshes the same files and the cadence is left alone; when it is off and part of the batch was already delivered, the batch counts as attempted (#27's cadence), so the delivered part is not saved again as numbered copies. A throttled list fetch (including a list cut short by a throttle, which is never exported from) gets the same treatment.
- The cooldown is the longest of Retry-After, the in-run back-off and a streak step (2, 5, 10, 20, 40, 60 minutes). Each consecutive throttled run lengthens it; a run that reads without being throttled clears the record. A missing or malformed record means no cooldown, so older installs need no migration.
- **Run now** ignores the cooldown (explicit user action), and a success then clears it. Recent-ChatGPT mode keeps its own `retryAfterUntil` (which still applies even to Run now); Options shows the later of the two.
- Options shows "Rate limited. Resumes automatically after HH:MM" under the provider and the next-run estimate is never earlier than the cooldown.

#### Optional days and hours for automatic runs

Optional global **Automatic export days & hours** restricts all automatic runs while preserving each platform's frequency. Both restrictions are off by default, including migrated settings. Select any weekdays, or use **Weekdays (Mon-Fri)**; public holidays are not excluded. Times use the device's current local time zone, shown in Settings, not a fixed UTC offset.

- Start and end minutes are both inclusive: an end of 17:00 allows starts through 17:00:59 and the window closes at 17:01:00. An overnight window such as Friday 22:00-06:00 continues into Saturday morning and belongs to Friday.
- With a time window, interval schedules use fixed local slots: start 09:00 with a 2-hour interval means 09:00, 11:00, 13:00, 15:00, 17:00. The end need not align with an interval. Saving settings or a late run does not shift the grid. A late browser wake runs only the latest due slot, not every missed slot. The slot is computed in real elapsed minutes, so a DST change cannot create or skip a run. A nonexistent slot is skipped and a repeated wall-clock slot is not run twice.
- Daily and weekly schedules with an explicit platform time keep that time. A daily 18:00 target with a 09:00-17:00 window has no automatic run; Settings reports the conflict and does not move the target. Without an explicit time, intervals of at least 24 hours use eligible window starts at least that many local-calendar minutes apart.
- An enabled empty day selection, a missing or invalid time, or equal start and end times pauses automatic exports. Turn the time-window control off for unrestricted hours.
- With either restriction on, the browser checks once per minute so a narrow window cannot fall between alarm ticks. This adds local wake-ups, not extra provider exports. With both restrictions off, the original check cadence is kept.
- **No provider request starts after the window closes.** Each automatic run carries a serialized deadline (`{ notAfter }`, the first millisecond the window no longer allows new work) to the content-script runtime. Every ChatGPT, Claude, DeepSeek, Gemini and Grok request checks it immediately before the request is sent: list pagination, token and organization lookups, authentication retries, back-off retries and conversation-detail fetches. Page-parse fallbacks and the recent-ChatGPT page and detail reads do the same. A request already in flight is not aborted, but no follow-up request is sent. Downloads already started may finish.
- A run that stops this way is **paused, not failed**. The result is incomplete with a distinct `windowClosed` reason, and the platform keeps no `error` or `auth_required` state. A paused run never exports from a partial or sidebar list, does not advance the successful-run checkpoint, and does not consume the repeat-mode slot, so queued conversations stay eligible in the next window. A genuine provider failure inside the window keeps the existing retry policy. Queued platforms keep their own start time, so a platform that waited behind another one is still judged by the window when it actually starts.
- **Trigger Run Now** and manual exports deliberately bypass the global enable switch, the due-time check and these restrictions. They carry no deadline and use the unchanged request path. Run Now still uses enabled platforms and the existing run limits. A completed manual run within an interval slot consumes that slot; for intervals shorter than 24 hours, a manual run before the window does not consume the upcoming start slot.
- ChatGPT recent-change mode consumes its attempt slot when the attempt starts, by design. A window that closes before the attempt starts leaves the slot unused, but a pause part-way through the attempt keeps it consumed.
- Next-run times in Settings are estimates for the next browser check.

ChatGPT has an opt-in mode, **Stage recently changed chats**. You can choose it while the ChatGPT or global schedule is paused. Turning this mode off pauses the ChatGPT schedule in the same settings change. To return to archive-once or repeat, turn the ChatGPT schedule on again. The manual run button runs only the standard modes.

On each due alarm, the extension reads one page ordered by activity. The window starts at midnight yesterday in the browser's local time and ends when the run starts. The check consumes its slot before opening ChatGPT, including when the page is empty or the window is partly covered. Chats outside the window, beyond the first page or beyond the run limit can go unsaved. A weekly schedule can miss several days of activity.

The extension filters out missing activity times and versions already saved. Set **Recent ChatGPT detail requests per run** to 1–100. The default is 3. A stored recent-mode limit of 1 or 2 from an older version is kept. The extension reads details one at a time. **Request Rate Limit Delay** sets the minimum gap between detail requests to 1–10 seconds. Each attempt counts against **Max Conversations Per Run**, the shared limit across platforms. A higher limit allows more attempts from the same page. It cannot guarantee more downloads or continued access. The extension can skip a missing chat, an unverified transcript, or a chat it cannot render. If three such failures occur in a row, the check stops. Only a completed, recorded file resets that count. The next due check gives untried versions priority while they remain on the first page and within the time window. If a request fails ambiguously or the provider restricts access, the run stops. A recurring ambiguous error can leave later chats unsaved. A provider's `Retry-After` survives worker restarts and mode changes, including a return to standard ChatGPT scheduling. When ChatGPT rate-limits a request without a usable wait time, scheduled ChatGPT checks pause for 15 minutes.

The mode stages verified Markdown in `AI Chat Exports/ChatGPT Recent` under the browser's downloads folder. It uses your language and export settings, including reference privacy and the share-copy setting. Each version has its own filename; share copies omit the ChatGPT conversation ID from the filename. The extension records the provider's activity timestamp from the detail response only after the browser confirms a download at the staging path.

**ChatGPT history** uses the same worker, pacing, stop conditions, download folder and detail limits. It does not turn on the schedule or consume a scheduled slot. Its preview reads one metadata page at a saved offset. Apply requires the current preview ID and requests details only for planned IDs without matching receipts. It can download a newer verified version. The checkpoint advances only when all eligible IDs have confirmed download records. At the end of the list the offset returns to zero. List changes during paging can leave gaps.

Browser local storage keeps the manual page plan, offset, up to 1,000 outstanding IDs with activity times and the recent window warning under `chatgpt-history-progress-v1`. The status reports skipped and deferred rows separately from failed attempts and browser-confirmed downloads. **Clear Logs & History** removes the plan, offset, outstanding inventory and warning.

Version records are separate from the standard export history. **Clear Logs & History** and deleting a staged file keep these records. An earlier export with no record starts with an unknown version. A stopped worker can recover a download after the download ID is recorded. A crash before that write can leave a copy that the next export may download again with a unique filename. Before restoring an older extension build, pause ChatGPT and let active downloads settle. Older builds cannot interpret pending records from this mode.

### 11. Retry Behavior

`parser-runtime.ts` briefly caches deterministic authoritative-detail failures so background hydration loops do not hit the same provider endpoint every ~750 ms.

A user-triggered Retry/Refresh explicitly bypasses that cooldown and performs a fresh verification attempt. Background polling and user intent must not share the same retry semantics.

## Message Protocol

Page-to-provider communication uses `chrome.tabs.sendMessage`; requests to the background worker use the typed contract in `src/platform/background-messages.ts` (`sendBackgroundMessage`), not raw `chrome.runtime.sendMessage`. The content-script messages below are handled by `src/providers/parser-runtime.ts`.

| Message Type | Direction | Typical response |
|---|---|---|
| `PARSE_CONVERSATION` | popup → content | `{ data: Conversation, meta? }` or `{ error, meta? }` |
| `DETECT_PLATFORM` | popup → content | `{ data: { platform, ... } }` |
| `FETCH_CONVERSATION_LIST` | popup → content | `{ data: ConversationListItem[] }` |
| `FETCH_ALL_CONVERSATIONS` | popup → content | `{ data, meta: { source?, complete?, ... } }` |
| `FETCH_CONVERSATION_DETAIL` | popup/background → content | `{ data: Conversation, meta? }` or `{ error, meta? }` |
| `CHATGPT_CATCH_UP` | extension page → background | Preview takes no ID. Apply requires the preview ID. Returns `{ data: true }` on acceptance. |
| `FETCH_RECENT_CHATGPT_PAGE` | background → ChatGPT content, optional `data.offset` | `{ data: { items, hasMore } }` or `{ error, meta? }` |
| `FETCH_RECENT_CHATGPT_DETAIL` | background → ChatGPT content | `{ data: Conversation }` or `{ error, meta? }` |

Provider-specific metadata is part of the integrity surface; callers should not discard it when the UI needs to distinguish verified, partial, or sidebar-only data.

## Testing and Build

Commands, scripts and the pull request workflow live in [CONTRIBUTING.md](CONTRIBUTING.md); verification and release gates in [docs/MAINTENANCE.md](docs/MAINTENANCE.md); the test layout in [tests/README.md](tests/README.md). Passing unit tests does not prove a live provider integration works. Report which providers were live-tested.

Important regression areas:

- provider DOM/API parsing
- Claude and ChatGPT active-branch structural validation
- source verification/exportability
- partial history pagination
- virtualized-tail media alignment
- Markdown/PDF/ZIP rendering
- scheduled export policy
- download completion/cancellation
- filename/date handling

Manual acceptance criteria live in [docs/checklists/DOGFOOD-TEST-MATRIX.md](docs/checklists/DOGFOOD-TEST-MATRIX.md).

## Key Design Decisions

1. **Provider-specific authority, not one universal fallback rule.** A DOM fallback is acceptable only for providers/paths where it is known to be safe. Claude detail export explicitly requires verified API data.
2. **Source completeness is first-class.** A balanced-looking transcript is not proof that a virtualized DOM contains the whole chat.
3. **Structural branch validation beats count heuristics.** Claude active-branch correctness is proven by parent linkage, not message ratios.
4. **API text/order + DOM media enrichment.** Rendered media can enrich a confidently matched API turn without changing authoritative ordering or inventing attachments for another turn.
5. **Visible failure beats silent data loss.** If completeness cannot be verified for a provider that requires it, stop the archive and explain why.
6. **Manual, bulk, preview, and scheduled paths share the same exportability contract.**
7. **Bound provider traffic.** Cooldowns, pacing, and sequential/bounded detail reads prevent fallback loops from becoming rate-limit storms.
8. **Minimal permissions and explicit browser download behavior.**

## Adding a New Platform

1. Create `src/contents/newplatform-parser.ts` and implement the methods required by `ParserRuntimeParser`, then add `src/entrypoints/newplatform.content.ts` (copy an existing one) with the provider's `matches` and `runAt`, plus the matching `host_permissions` in the `manifest` field of `package.json`.
2. Decide and document the provider's source-authority policy:
   - Is DOM sufficient for archive completeness?
   - Is API detail required?
   - Can a page-level fallback safely recover detail?
   - How is branch/history completeness proven?
3. Populate `Conversation.source` / `sourceCompleteness` when the provider can state them confidently.
4. Register the shared parser runtime with provider-specific policy flags/handlers.
5. Add hostname detection and platform unions/labels.
6. Add regression tests for normal, incomplete, authentication, long-chat, and media cases.
7. Add manual acceptance cases to `docs/checklists/DOGFOOD-TEST-MATRIX.md`.

A new provider should never inherit a fallback policy solely because another provider uses it.
