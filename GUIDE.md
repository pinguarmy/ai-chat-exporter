# AI Chat Exporter: Architecture Guide

How the exporter works and why: the data-integrity model that decides when a transcript may be called complete, and the provider rules behind it. Read it before changing a parser, an exporter, or the bulk or scheduled paths. Layer import rules are in [src/README.md](src/README.md); commands and workflow in [CONTRIBUTING.md](CONTRIBUTING.md).

## Source layout

```
src/
├── core/          Pure logic, no chrome.*: Conversation model, integrity, exporters
│                  (Markdown, HTML, PDF, ZIP), filenames, share redaction, i18n
├── providers/     Shared parser runtime and fallback, provider APIs, normalizers
├── platform/      chrome.* adapters: settings, downloads, export history, background messages
├── hooks/         React hooks shared by the pages
├── background/    Service worker: manual and scheduled export, message routing
├── components/    popup/ and options/ UI plus shared components
├── contents/      One parser per provider (chatgpt, claude, deepseek, gemini, grok)
├── entrypoints/   WXT entrypoints
├── tabs/          The preview page
└── styles/
```

## Data-integrity model

The exporter separates **what the transcript looks like** from **whether its source proves completeness**. A `Conversation` carries `source` (`api`, `dom` or `mixed`), `sourceCompleteness` (`verified` or `unverified`) and, where available, structured `verification` evidence.

`core/conversation-integrity.ts` provides two checks:

- shape analysis: message counts, recognized roles, empty content, one-sided conversations;
- exportability: whether the source may be saved as a complete archive.

A provider-verified API transcript may legitimately be one-sided (the user stopped generation). An unverified DOM read is never promoted to a complete archive just because it contains both roles.

When a chat cannot be verified, the user can still save an **unverified copy** (`core/export-scope.ts`): the document says it holds only what the page had loaded, the filename ends in `-unverified`, ZIP archives are not offered, and it never enters export history. Message selections from the preview page follow the same partial-export rules.

### Claude

Claude virtualizes long histories in the DOM, so:

1. DOM parsing is used for rendered formatting, media and page state, and is marked unverified.
2. Current and detail export require provider API detail.
3. The active API branch must be structurally valid: the selected leaf's parent chain reaches a real root with no missing parent or cycle.
4. A failed or unverifiable API detail produces a visible error, never a silent downgrade to the DOM.

Do not replace the structural rule with message-count ratios. A legitimate active fork may be short while abandoned branches are large, and a small response can still have a broken parent chain.

### ChatGPT

Detail responses may hold a `mapping` tree with abandoned edits and regenerations. A mapping is verified only when the explicit `current_node` exists and its parent chain reaches a real root. A best-effort leaf chosen without `current_node` stays unverified. Older flat `messages` responses remain supported. The DOM may enrich a verified transcript with matched media; it cannot replace a failed branch verification.

### Branch resolution

`resolveClaudeActiveBranch()` picks one branch by, in order: an explicit current or active leaf pointer, provider active flags, then the longest structurally complete chain. `resolveChatGptActiveBranch()` uses the same root-reaching invariant but requires `current_node` for verification.

## Conversation lists

Bulk history uses provider APIs where available. List responses report completeness:

```ts
{ data: ConversationListItem[], meta: { source: 'api' | 'sidebar', complete: boolean, pagesFetched? } }
```

If Claude's page 1 succeeds and a later page fails, the items so far are shown but labelled partial. ChatGPT, DeepSeek and Grok discard a partially paginated list and fall back to the visible sidebar. A sidebar list is always incomplete.

DeepSeek's API needs the page's bearer token (`localStorage.userToken`) and refuses with HTTP 200 plus an error code, so `providers/deepseek-session.ts` turns such an answer into a failure: it must never read as an account without chats. History pages follow a `pinned` + `updated_at` cursor that includes its own row.

## Rendered media enrichment

Provider API text and order stay authoritative, but the DOM can hold browser-resolved image URLs the API lacks. `mergeRenderedImageAttachments()` aligns rendered messages to authoritative ones by exact provider message ID, then unique normalized text, then same-role position counted from the **end** of the rendered window plus text similarity. The last rule matters for virtualized chats: API messages 72–79 may be DOM indexes 0–7. Enrichment must stay conservative; an unrelated turn never receives an image because its position looks similar.

## Export formats

- **Markdown** (`export-markdown.ts`): title and details line (`export-header.ts`, shared with PDF/preview), role-labelled messages in order, fenced code, image and attachment references, artifacts.
- **HTML** (`export-html-file.ts`, message bodies from `export-html.ts`): one self-contained page. Intelligent UI replies are drawn by `dil-html.ts`; the page carries the reply's markup and a bundled copy of the same module (`src/html-runtime/`, built by `scripts/html-runtime-plugin.mts`), which draws the reply again when a control changes. Reply code runs only in the bounded evaluator (`dil-expression.ts`), and HTML artifacts only in `sandbox` frames without `allow-same-origin`.
- **ZIP** (`export-archive.ts`): `conversation.md`, `references.json`, `trace.json`, `manifest.json` (hashes each payload, records source diagnostics and unavailable coverage) and inline artifact files. Not offered for partial or unverified exports.
- **PDF** (`export-pdf.ts`, HTML from `export-html.ts`, shared with the preview): multi-page rendering with an optional searchable text layer.

Filename tokens are listed in the [user guide](docs/user-guide.md#custom-filenames). `{last_message_date}` and `{last_message_datetime}` are device-local, `unknown` when missing, and never fall back to export time (`core/transcript-metadata.ts`).

## Provider throttling

Large runs can make a provider throttle the account. That is a reason to slow down, not to fail chats.

- **Detection.** ChatGPT, Claude, DeepSeek and Grok treat HTTP 429/502/503/504/529, a Cloudflare challenge, and 403/5xx with `Retry-After` as `ProviderRateLimitError`, carrying `Retry-After` as a number only. Gemini counts only 429/503 or an explicit `Retry-After`. A JSON 401/403 stays an authentication failure. Throttled reads answer `{ error, meta: { rateLimited: true, retryAfterMs? } }`; `readRateLimit` reads that shape. A throttled history page is retried in the parser up to three times (`providers/throttle-retry.ts`); a list cut short is returned as incomplete.
- **Bulk export** spaces reads with `AdaptiveThrottle` (`core/adaptive-throttle.ts`): a per-provider base interval plus jitter, doubled after a throttle, with an escalating back-off, then the **same** chat is retried. The background job persists its throttle state and resumes through an alarm; the popup run uses tighter limits because it must stay open. A throttled read never opens a fallback page.
- **Scheduled export** uses a fixed request delay (at least the provider base interval). A throttle with a `Retry-After` of up to two minutes is waited out once; otherwise the platform pauses for at least 15 minutes (`platformStatuses[platform].retryAt`) and the unread chats stay eligible.

## Scheduled export

`background/scheduled-export.ts`. A 15-minute alarm checks every enabled platform; a platform is due when its interval (hourly, every 6 hours, daily or weekly) has passed since its last run and it is not paused for a throttle. Due platforms run one after another: open the provider in an inactive tab, read the list, skip already-exported chats (or, in repeat mode, take the most recently active), read each chat through the API with a page fallback for incomplete detail, download Markdown, record history. Scheduled files are Markdown only.

The checkpoint advances after each run except when the user stopped it, or when archive-once still has a backlog that a throttle or the per-run limit left (the next check then continues it). **Trigger Run Now** ignores the interval and any pause. Status never stores conversation titles, IDs, text or raw provider errors.

## Content-script messages

Handled by `providers/parser-runtime.ts`. Requests to the background worker use the typed contract in `platform/background-messages.ts`.

| Message | Response |
| --- | --- |
| `PARSE_CONVERSATION` | `{ data: Conversation, meta? }` or `{ error, meta? }` |
| `PARSE_PAGE` | `{ data: Conversation }`: the rendered page only, for an unverified copy |
| `DETECT_PLATFORM` | `{ data: { platform, isConversationPage, title } }` |
| `FETCH_CONVERSATION_LIST` | `{ data: ConversationListItem[] }` (sidebar) |
| `FETCH_ALL_CONVERSATIONS` | `{ data, meta: { source, complete, ... } }` |
| `FETCH_CONVERSATION_DETAIL` | `{ data: Conversation, meta? }` or `{ error, meta? }` |

The runtime briefly caches deterministic detail failures so background polling does not hit a provider every 750 ms; a user's Refresh bypasses that cache.

## Key decisions

1. Provider-specific authority, not one universal fallback rule.
2. Source completeness is first-class: a balanced-looking transcript does not prove a virtualized DOM holds the whole chat.
3. Structural branch validation beats count heuristics.
4. API text and order, enriched with confidently matched DOM media.
5. Visible failure beats silent data loss; an unverified copy is always labelled as such.
6. Manual, bulk, preview and scheduled paths share one exportability contract.
7. Bounded provider traffic and minimal permissions.

## Adding a platform

1. Create `src/contents/<name>-parser.ts` implementing `ProviderParser`, and `src/entrypoints/<name>.content.ts` (copy an existing one) with its `matches`; add the host to `host_permissions` in `package.json`.
2. Decide the provider's source authority: is the DOM enough, is API detail required, can a page fallback recover detail, how is history completeness proven?
3. Set `source`, `sourceCompleteness` and `verification` only when the provider can state them confidently.
4. Register the shared parser runtime with provider-specific flags or handlers, and add hostname detection and labels.
5. Add regression tests for normal, incomplete, authentication, long-chat and media cases.
