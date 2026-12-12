import type { MessageKey } from './en'

// Complete locale: every English key has a translation (enforced by the type below).

/** Export options, diagnostics, share copy, ZIP package and bulk-selection rules */
export const exportOptions = {
  'ChatGPT history': 'ChatGPT 歷史補匯出',
  'Preview reads one list page. Download uses the current limits and settings. Scheduling stays unchanged.':
    '預覽只讀取一頁清單。下載沿用目前限額與匯出設定，排程保持不變。',
  'Found {0} · Downloaded {1} · Skipped {2} · Failed {3} · Deferred {4}':
    '發現 {0} · 已下載 {1} · 略過 {2} · 失敗 {3} · 待處理 {4}',
  'This page may leave gaps. Review skipped entries and check for more pages.':
    '本頁可能有遺漏。請檢查略過的記錄和後續頁面。',
  'List offset {0}': '清單起點 {0}',
  'Missing activity time for {0} entries.': '{0} 筆記錄缺少活動時間。',
  'Oldest pending activity {0} ({1} tracked)': '最早待處理時間為 {0}（共追蹤 {1} 筆）',
  'The recent window may have gaps. Check the history pages.':
    '近期記錄可能有遺漏，請檢查歷史清單。',
  'End of list reached. Changes during paging can leave gaps.':
    '已到清單末尾。翻頁期間的變動仍可能造成遺漏。',
  'Cannot start a history check. Check the background task status.':
    '無法開始歷史檢查，請查看背景工作狀態。',
  'Preview history page': '預覽一頁歷史',
  'Download previewed batch': '下載已預覽的批次',
  'Finish page': '完成此頁',
  'Export diagnostics': '匯出診斷',
  unresolved_references: '未解析的引用',
  duplicate_message_ids: '重複訊息 ID',
  tool_calls_without_observed_result: '未觀察到對應結果的工具呼叫',
  'Failed: {0}': '失敗 {0}',
  Waiting: '等待中',
  '{0} is limiting requests. Resuming automatically in {1}. Completed files are kept.':
    '{0} 正在限制請求。將於 {1} 後自動繼續。已完成的檔案會保留。',
  '{0} is limiting requests. Resume remaining to continue. Completed files are kept.':
    '{0} 正在限制請求。可按「繼續剩餘」繼續。已完成的檔案會保留。',
  'Conversation ID': '對話 ID',
  'Keep this page open for PDF or Save As exports. Use the full workspace for long runs.':
    'PDF 或另存新檔匯出需保持頁面開啟，長任務請使用完整工作頁。',
  'Open full export workspace': '開啟完整匯出工作頁',
  'Resume remaining': '繼續剩餘項',
  Interrupted: '已中斷',
  Finished: '已結束',
  Running: '執行中',
  'Background export': '背景匯出',
  'Redacts common credentials. Review private content before sharing.':
    '自動遮蔽常見的密碼、金鑰和權杖後再打包。分享前請再手動檢查一遍個人隱私內容。',
  'Create share copy': '產生可分享的去識別化副本',
  'Tool arguments and results may contain private data. Only provider-exposed events are available.':
    '記錄 AI 在對話中呼叫的工具（如搜尋、程式碼執行）。注意：工具參數和結果可能包含你的個人私密資訊。',
  'Include tool trace': '包含工具記錄',
  'Include raw provider data': '包含平台原始資料',
  'Packs the original platform response (gzip) into the archive for long-term preservation or re-parsing. Larger file; stays only in your download.':
    '將平台回傳的原始資料一併打包（gzip 壓縮），便於長期存檔或日後重新解析。檔案會較大，只保存在你的下載裡。',
  'Progress drafts merged': '合併流式過程草稿',
  'Includes Markdown, hashes and inline artifacts. External attachments are not downloaded.':
    '包含 Markdown、雜湊與內嵌產物，不下載外部附件。',
  'Download ZIP with manifest': '下載 ZIP 打包檔案',
  'Archive bundle': '打包下載（ZIP）',
  'When enabled, downloads a .zip containing Markdown, a manifest of references, and checksums. When disabled, downloads a single .md file.':
    '開啟後下載的是 .zip 檔案，內含 Markdown 正文、引用清單和校驗資訊；未開啟則直接下載單一 .md 檔案。',
  'Changes here apply to this session. Save explicitly to change defaults.':
    '此處修改僅用於本次工作，儲存後才會更改預設設定。',
  'Save as defaults': '儲存為預設',
  'Reset to defaults': '恢復預設',
  'Selected {0} · Will export {1} · Skip {2}': '已選 {0} · 將匯出 {1} · 略過 {2}',
  'Quick selection': '快捷選取',
  'Up to {0}': '最多 {0} 則',
  'Skip archived': '略過已封存',
  'Apply these rules to select conversations. Manual selections can exceed this limit.':
    '點擊套用後依條件勾選。手動勾選可以超過此數量。',
  'Stage recently changed chats': '暫存最近有變動的對話',
  'Save verified versions as Markdown in AI Chat Exports/ChatGPT Recent.':
    '將已驗證的版本以 Markdown 格式儲存到 AI Chat Exports/ChatGPT Recent。',
  'Recent ChatGPT detail requests per run': 'ChatGPT 最近變更模式每次詳細資料請求上限',
  'The total run limit and shared request delay also apply. A higher limit does not guarantee more downloads or continued access.':
    '每次執行的總上限和共用請求間隔仍適用。調高上限並不能保證下載更多對話或持續存取服務。',
  'Each scheduled check reads one page for today and yesterday in your local time. A weekly schedule can miss several days. Turning this off pauses the ChatGPT schedule.':
    '每次排程檢查只讀取一頁，找出本地時間今天和昨天有活動的對話。每週檢查可能漏掉幾天的對話。關閉此模式會暫停 ChatGPT 排程匯出。',
  'Stopped after {0} failed attempts in a row.': '連續 {0} 個對話無法儲存，本次檢查已停止。',
  'The first list page may not cover the full activity window.':
    '第一頁清單可能未涵蓋整個活動時間範圍。',
  '{0} not attempted on this page, {1} with no known saved version, {2} already up to date.':
    '本頁有 {0} 個對話未嘗試匯出、{1} 個沒有已知的儲存版本、{2} 個已是最新。',
  'ChatGPT checks are paused until {0} after a provider restriction.':
    'ChatGPT 限制了存取，排程檢查已暫停至 {0}。'
} satisfies Partial<Record<MessageKey, string>>

/** Popup */
export const popup = {
  '{0} is limiting requests. Resuming automatically in {1}': '{0} 正在限制請求。{1} 後自動繼續',
  '{0} is limiting requests. The export will resume automatically.':
    '{0} 正在限制請求。匯出將自動繼續。',
  '{0} is still limiting requests. Export paused; use Retry failed after {1}.':
    '{0} 仍在限制請求。匯出已暫停；請在 {1} 之後使用「重試失敗項目」。',
  'The provider': '服務商',
  'AI Chat Exporter': 'AI 聊天匯出器',
  '100% free · open source': '100% 免費 · 開源',
  'Open Settings': '開啟設定',
  'Toggle Theme': '切換主題',
  'Current Chat': '目前聊天',
  'Bulk Export': '批次匯出',
  'No Chat Detected': '未偵測到聊天',
  'Open a conversation on a supported platform to export:': '在支援的平台上開啟一個對話即可匯出：',
  '{0} messages': '{0} 則訊息',
  Unknown: '未知',
  'Live Preview ↗': '即時預覽 ↗',
  'Quick Export': '快速匯出',
  'Exported as Markdown!': '已匯出為 Markdown！',
  'PDF exported successfully!': 'PDF 匯出成功！',
  'Export failed': '匯出失敗',
  'Could not read this conversation.': '無法讀取此對話。',
  'No conversation to export': '沒有可匯出的對話',
  'Advanced Export Options': '進階匯出選項',
  'Include Metadata': '包含中繼資料',
  'Add date, title, and platform at the top of exports': '在匯出文件頂部加入日期、標題和平台資訊',
  'Include Code Blocks': '包含程式碼區塊',
  'Export code blocks in messages': '匯出訊息中的程式碼區塊',
  'Include Images': '包含圖片',
  'Export images embedded in conversations': '匯出對話中嵌入的圖片',
  'Include Uploaded Files': '包含已上傳檔案',
  'Preserve references to files you uploaded to chat': '保留您上傳到聊天中的檔案引用',
  'Source References': '來源引用',
  'Control citation titles and private connector links':
    'AI 回答中引用的網頁和檔案，控制匯出多少連結資訊。',
  'Do not export references': '不匯出引用',
  'Titles only (recommended)': '只保留標題（建議）',
  'Public links': '公開連結也保留',
  'All sanitized links': '全部連結（已做去識別化）',
  Sources: '來源',
  'Visible messages': '可見訊息數',
  'Transcript source': '對話來源',
  'Source verification': '來源驗證',
  'Provider API': '服務商 API',
  'Rendered page': '頁面呈現內容',
  'Provider API + rendered media': '服務商 API + 頁面媒體',
  'Verified by provider structure': '已透過服務商結構驗證',
  'Verified source': '已驗證來源',
  'Not verified': '未驗證',
  'Export verification failed': '匯出驗證失敗',
  '{0} account history loaded.': '已載入 {0} 帳號歷史。',
  '{0} account history loaded ({1} pages).': '已載入 {0} 帳號歷史（{1} 頁）。',
  '{0} returned a partial history. The count shown is not complete; refresh to retry.':
    '{0} 僅傳回部分歷史。目前計數不完整，請重新整理重試。',
  '{0} returned a partial history after {1} pages. The count shown is not complete; refresh to retry.':
    '{0} 在 {1} 頁後僅傳回部分歷史。目前計數不完整，請重新整理重試。',
  '{0} full history could not be loaded. Showing only currently visible sidebar items; refresh to retry.':
    '無法載入 {0} 的完整歷史；目前僅顯示可見的側邊欄項目，請重新整理重試。',
  '{0} history request failed: {1}': '{0} 歷史請求失敗：{1}',
  'Export Content': '匯出內容',
  PDF: 'PDF',
  'PDF Appearance': 'PDF 外觀',
  'Use a centered, neutral reading layout': '使用置中、中性的閱讀版式',
  'Minimal centered (recommended)': '極簡置中（推薦）',
  'Classic conversation cards': '傳統對話卡片',
  'Searchable Text': '可搜尋文字',
  'Add a searchable and copyable text layer to PDF pages': '為 PDF 頁面加入可搜尋、可複製的文字層',
  'Assistant Label': '助手名稱',
  'Use provider or model name when available': '優先使用平台或模型名稱',
  'Message Timestamps': '訊息時間',
  'Show input and answer times when available': '有時間資料時顯示提問和回答時間',
  'Auto (provider/model)': '自動（平台/模型）',
  Structure: '結構',
  'Advanced options': '進階選項',
  'Export Artifacts': '匯出工件',
  'Isolate code artifacts and documents': '隔離程式碼工件和文件',
  Refresh: '重新整理',
  'Refresh conversation list': '重新整理對話列表',
  'Loading conversations...': '正在載入對話...',
  'Loading full Gemini history…': '正在載入完整 Gemini 歷史…',
  'Gemini account history loaded. You do not need to scroll the sidebar.':
    '已從 Gemini 帳號載入完整歷史，無需捲動側邊欄。',
  'Gemini returned a partial history. Refresh to retry; sidebar scrolling cannot complete it.':
    'Gemini 僅傳回部分歷史。請重新整理重試；捲動側邊欄無法補全它。',
  'Gemini full history could not be loaded. Showing only current sidebar items; refresh to retry.':
    '無法載入 Gemini 的完整歷史；目前僅顯示側邊欄項目，請重新整理重試。',
  'Gemini history request failed. Showing only current sidebar items.':
    'Gemini 歷史請求失敗，目前僅顯示側邊欄項目。',
  'Gemini is rate limiting this history request. Showing only current sidebar items.':
    'Gemini 正在限制這次歷史請求，目前僅顯示側邊欄項目。',
  Started: '開始於',
  'Last active': '最近活動',
  'Date unavailable': '日期不可用',
  'No conversations found. Click Refresh to load.': '未找到對話。點擊重新整理以載入。',
  'conversations found': '個對話',
  'Fetching...': '讀取中...',
  'Exporting:': '正在匯出：',
  'Bulk export completed!': '批次匯出完成！',
  'Bulk export completed with some failures.': '批次匯出完成，但部分失敗。',
  'Bulk export failed': '批次匯出失敗',
  'Several conversations failed in a row. Export paused; check the provider page, then use Retry failed.':
    '連續多個對話失敗。匯出已暫停；請檢查服務商頁面後點選「重試失敗項目」。',
  'No conversations selected': '未選擇任何對話',
  selected: '已選擇',
  'Stop Export': '停止匯出',
  'Stopping…': '正在停止…',
  'Export stopped. Completed files were kept.': '已停止匯出；已完成的檔案會保留。',
  'Date & Quantity Selection': '日期與數量選擇',
  'Select a date range and a maximum number of conversations in one step. The cap keeps each bulk run bounded; dates come from the provider when available.':
    '一步選取日期範圍和最多對話數。這個上限讓每次批次任務保持可控；日期以平台提供的資料為準。',
  'Select Matching': '選取符合條件的對話',
  From: '開始日期',
  To: '結束日期',
  'Max conversations': '最多對話數',
  'The start date must be on or before the end date.': '開始日期不能晚於結束日期。',
  'Already archived conversations are excluded from this quick selection.':
    '這次快速選取會排除已歸檔的對話。',
  'Skip Already Archived': '略過已歸檔對話',
  'Turn off to re-export up to Per-platform max chats on every run without clearing export history.':
    '關閉後，每次依「單一平台上限」重新匯出對話，並保留匯出歷史。',
  'Use the recent export history to avoid duplicate bulk downloads. You can turn this off to intentionally export again.':
    '使用最近的匯出歷史避免批次重複下載。如需重新匯出，可關閉此項。',
  'All selected conversations are already archived. Turn off duplicate protection to export them again.':
    '所選對話都已歸檔。關閉重複保護後可再次匯出。',
  'Search by title...': '依標題搜尋...',
  'Clear search': '清除搜尋',
  'No matching conversations found.': '未找到符合的對話。',
  '{0} of {1} shown · {2} selected': '顯示 {0} / {1} · 已選 {2}',
  'Select all visible': '全選目前結果',
  'Deselect visible': '取消全選目前結果',
  'Select all visible conversations': '選取所有可見對話',
  'Export results': '匯出結果',
  'Completed: {0} · Failed: {1}': '已完成：{0} · 失敗：{1}',
  'Retry failed': '重試失敗項目',
  'Retry failed ({0})': '重試失敗項目 ({0})',
  'Failed items:': '失敗項目：',
  'Rate limited': '已限流',
  'Network error': '網路錯誤',
  'Verification failed': '內容驗證失敗',
  'Export error': '匯出失敗',
  'Unknown error': '未知錯誤'
} satisfies Partial<Record<MessageKey, string>>

/** Format selector and buttons */
export const formatSelector = {
  'Markdown (.md)': 'Markdown (.md)',
  'PDF Document': 'PDF 文件',
  Download: '下載',
  Export: '匯出',
  Copy: '複製',
  'Export as PDF': '匯出為 PDF',
  'Export as Markdown': '匯出為 Markdown',
  'Export as ZIP archive': '下載 ZIP 封存檔',
  'Will download: {0} ({1})': '將下載：{0}（{1}）',
  'Pure Markdown document': '純 Markdown 文件',
  'Markdown + references + tool records bundle': 'Markdown + 引用 + 工具記錄打包',
  'PDF document': 'PDF 文件',
  'Exporting...': '正在匯出...',
  'Export Successful': '匯出成功'
} satisfies Partial<Record<MessageKey, string>>

/** Options page */
export const options = {
  'Extension Settings': '擴充功能設定',
  'General & Appearance': '一般與外觀',
  'Default Format': '預設格式',
  'Primary format used for one-click exports': '用於一鍵匯出的主要格式',
  'UI Theme': 'UI 主題',
  'Select color theme for extension popup and options': '選擇擴充功能彈出視窗和設定的主題',
  'Light Mode': '淺色模式',
  'Dark Mode': '深色模式',
  English: 'English',
  简体中文: '简体中文',
  繁體中文: '繁體中文',
  'Export Content Configuration': '匯出內容配置',
  'Filename Pattern': '檔案名稱模式',
  Filename: '檔名',
  'Preview: {0}': '預覽：{0}',
  'Edit Pattern': '編輯模式',
  Variables: '變數',
  Reset: '重設',
  'Edit filename pattern': '編輯檔名模式',
  'Close filename editor': '關閉檔名編輯器',
  'Insert {0}': '插入 {0}',
  Preview: '預覽',
  'Download Folder Strategy': '下載資料夾策略',
  'Organize downloaded exports into subfolders': '將下載的匯出檔案整理到子資料夾中',
  'Default Downloads Folder': '預設下載資料夾',
  'Organize By Platform': '按平台整理',
  'Use Custom Subfolder': '使用自訂子資料夾',
  'Custom Subfolder Name': '自訂子資料夾名稱',
  'Exports will be placed inside: Downloads/[folder name]':
    '匯出檔案將存放在：Downloads/[資料夾名稱]',
  'Where files can go': '檔案儲存位置',
  'Choose Downloads root, a platform subfolder, or your own Downloads subfolder. Browser extensions cannot write directly to an arbitrary absolute path.':
    '可選擇下載根目錄、按平台子資料夾，或自訂 Downloads 子資料夾。瀏覽器擴充功能不能直接寫入任意絕對路徑。',
  'Open Downloads Folder': '開啟下載資料夾',
  'Ask where to save interactive exports': '每次互動匯出時詢問儲存位置',
  'Opens the browser Save As chooser so you can select any local folder. This prompts once per file and is not used by scheduled export.':
    '開啟瀏覽器「另存為」視窗，以選擇任意本機資料夾。每個檔案都會詢問一次；排程匯出不會使用此方式。',
  'Write your own pattern or insert variables. {date} is the first day of this conversation; {end_date} is the export day.':
    '可自行編寫模式或插入變數。{date} 是該對話第一則訊息的日期；{end_date} 是匯出當天。',
  '{last_message_datetime} uses device-local time with an offset (for example +0900 for JST). Missing times show unknown. This is the latest exported-message timestamp, not export time or a guarantee of the last content edit.':
    '{last_message_datetime} 使用裝置本地時間並附時區偏移（如 JST 為 +0900）。缺失時顯示 unknown。它是匯出訊息中最晚的時間戳，不是下載時間，也不保證反映最近一次內容編輯。',
  'Last visible message date (local)': '最後可見訊息日期（本地）',
  'Last visible message date & time (local, with offset)': '最後可見訊息日期與時間（本地，含時區）',
  'Conversation Date (start)': '對話日期（開始）',
  'Conversation Date & Time (start)': '對話日期與時間（開始）',
  'Export Date (YYYY-MM-DD)': '匯出日期（YYYY-MM-DD）',
  'Conversation Date (start, alias)': '對話日期（開始，別名）',
  'Conversation Date & Time (start, alias)': '對話日期與時間（開始，別名）',
  'Conversation Title': '對話標題',
  'Number (for bulk)': '序號（批次匯出用）',
  'Message Count': '訊息數量',
  'Overwrite same-name scheduled files': '覆寫同名排程匯出檔案',
  'Replaces an existing file only when the full download path matches. Use {platform}-{full_id} for one stable file per chat. Old differently named files are not removed. Manual exports are unchanged.':
    '僅在完整下載路徑相同時覆寫既有檔案。使用 {platform}-{full_id} 可讓每個對話維持固定檔名。不會刪除舊的不同名檔案；手動匯出不受影響。',
  'Conversation ID (full)': '完整對話 ID',
  'Scheduled Auto-Export': '排程自動匯出',
  'Silently export new chats automatically from platforms when extension is running in background. Files are saved in Markdown.':
    '當擴充功能在背景執行時，自動從平台靜默匯出新聊天。檔案將儲存為 Markdown。',
  'Enable Scheduled Export': '啟用排程匯出',
  'Enables automated background scans and continuous backup': '啟用自動背景掃描和持續備份',
  'Request Rate Limit Delay': '請求速率限制延遲',
  'Request delay range': '請求延遲範圍',
  'Max Conversations Per Run': '每次執行最大對話數',
  'Max total conversations per run': '每次執行的最大對話總數',
  'Close Tab After Export': '匯出後關閉分頁',
  'Automatically close tabs spawned for background fetching': '自動關閉為背景讀取產生的分頁',
  'Platform Schedule Details': '平台排程詳情',
  Frequency: '頻率',
  'Per-platform max': '單一平台上限',
  'Most chats to attempt from this platform in one scheduled run.':
    '一次排程執行中，最多嘗試匯出此平台的多少個對話。',
  'Conversation concurrency': '單一平台對話並行數',
  'Conversation concurrency for {0}': '{0} 的對話並行數',
  'Up to {0} detail reads may overlap for {1}. 1 is recommended; higher can finish sooner when requests are slow, but may trigger this provider’s rate limit.':
    '{1} 最多允許 {0} 個對話詳情讀取重疊進行。建議從 1 開始；請求較慢時調高會更快，但也更可能觸發該平台限流。',
  '{0} concurrent reads': '{0} 個並行讀取',
  '1 — Recommended': '1 — 建議',
  '1 — One platform at a time': '1 — 每次一個平台',
  '2 — Balanced (recommended)': '2 — 均衡（建議）',
  '3 — Fastest (up to 3 platforms)': '3 — 最快（最多 3 個平台）',
  'Platforms in Parallel': '並行平台數',
  'How many different providers may run together (1–3). This is separate from each provider’s conversation concurrency.':
    '允許多少個不同平台同時執行（1–3）。這與每個平台的對話並行數分開設定。',
  'Minimum interval between starting detail reads for each provider ({0}s)':
    '同一平台啟動下一次對話詳情讀取前的最小間隔（{0} 秒）',
  'Total limit across every enabled platform in this one run (1–200). It is a safety budget, not the number saved forever.':
    '這一次執行中所有已啟用平台合計可處理的上限（1–200）。這是安全預算，不是永久儲存數量。',
  Hourly: '每小時',
  'Every 6 Hours': '每 6 小時',
  Daily: '每天',
  Weekly: '每週',
  'Enable schedule for {0}': '啟用 {0} 的排程',
  'Frequency for {0}': '{0} 的頻率',
  'Max limit for {0}': '{0} 的最大限制',
  'Background Task Status': '背景任務狀態',
  'Running Auto-Export...': '正在執行自動匯出...',
  'Last started:': '上次開始：',
  'Last finished:': '上次完成：',
  'Exported:': '已匯出：',
  'Failed:': '失敗：',
  'Recovered by page fallback:': '頁面備援恢復：',
  'Sign-in required': '需要登入',
  'Ready — signed in': '已就緒 · 已登入',
  'Rate limited — retry later': '已限流 · 請稍後重試',
  'Check failed': '檢查失敗',
  'Provider rate limit reached': '已觸發平台限流',
  'Conversation details unavailable': '對話詳情無法使用',
  'Conversation details incomplete': '對話詳情不完整',
  'Page fallback unavailable': '頁面備援無法使用',
  'Page fallback incomplete': '頁面備援內容不完整',
  'Export content could not be prepared': '匯出內容無法準備',
  'Download request rejected': '下載請求被拒絕',
  'Download interrupted': '下載被中斷',
  'Download did not complete in time': '下載未能及時完成',
  'Export history could not be saved': '匯出歷史無法儲存',
  'Rate limited: {0}. New reads for these providers stopped; queued conversations remain eligible next run. Reduce conversation concurrency or increase the request delay before retrying.':
    '已觸發限流：{0}。這些平台不會再啟動新的讀取；排隊中的對話會保留到下次執行。重試前請降低對話並行數或增加請求延遲。',
  'Error:': '錯誤：',
  'No background exports completed yet.': '尚未完成背景匯出。',
  'Trigger Run Now': '立即觸發執行',
  'Clear Logs & History': '清除日誌與歷史',
  'Stopped by user. Completed files were kept; queued conversations will be eligible next run.':
    '使用者已停止任務。已完成檔案會保留；未開始的對話會在下次執行時繼續可匯出。',
  'Stop requested — finishing the current browser operation.':
    '已要求停止，正在結束目前的瀏覽器操作。',
  About: '關於',
  'Settings saved successfully!': '設定儲存成功！',
  'Settings could not be saved.': '無法儲存設定。',
  'Settings could not be saved. Please retry.': '無法儲存設定，請重試。'
} satisfies Partial<Record<MessageKey, string>>

/** Preview page */
export const preview = {
  Rendered: '渲染檢視',
  Markdown: 'Markdown',
  'Loading preview...': '正在載入預覽...',
  'No conversation to preview': '沒有可預覽的對話',
  'Failed to load conversation': '載入對話失敗',
  'Copied!': '已複製！',
  'Downloaded!': '已下載！',
  'Format:': '格式：',
  Selected: '已選',
  'Detecting...': '正在檢測...',
  'Extracting conversation content': '正在擷取對話內容',
  User: '使用者',
  System: '系統',
  'Conversation {0} is unavailable for preview': '對話 {0} 無法預覽',
  'Conversation is unavailable': '對話無法使用',
  'Download failed': '下載失敗',
  'View GitHub Repository': '查看 GitHub 儲存庫',
  'Select all conversations': '選取所有對話',
  'Select all': '全選',
  'Deselect all': '取消全選',
  'Conversation library': '對話列表',
  Schedule: '排程',
  On: '已啟用',
  Off: '已停用',
  'Export interval': '匯出間隔',
  'Runs every {0} minutes for enabled platforms. You can override an individual platform below.':
    '已啟用平台每 {0} 分鐘按滾動週期匯出一次；可在下方單獨覆寫某個平台。',
  'Scheduled export interval (minutes)': '排程匯出間隔（分鐘）',
  min: '分鐘',
  'Custom interval': '自訂間隔',
  'Interval (minutes)': '間隔（分鐘）',
  'Runs on a rolling interval from the last completed run. Very short intervals can trigger provider rate limits.':
    '將從上次完成執行開始按滾動間隔工作。過短的間隔可能觸發平台限流。',
  'Runs every {0} minutes, at or shortly after the interval is due.':
    '每 {0} 分鐘執行一次，在間隔到期時或稍後執行。',
  'Custom interval for {0}': '{0} 的自訂間隔',
  Collapse: '收起',
  Expand: '展開',
  Output: '輸出格式',
  'Saved to': '儲存位置',
  'Scheduled exports are Markdown only — the background worker cannot render PDF. PDF remains available from manual Current Chat and Bulk Export.':
    '排程匯出僅支援 Markdown：背景工作器無法渲染 PDF。PDF 仍可透過「目前聊天」和「批次匯出」手動產生。',
  'Runs while Chrome and the extension are alive. The worker checks every 15 minutes, so a set time means at or shortly after it — never to the exact second.':
    '僅在 Chrome 和擴充功能保持執行時工作。工作器每 15 分鐘檢查一次，因此會在設定時間或稍後執行，無法精確到秒。',
  'Runs while Chrome and the extension are alive. Changing the interval above applies that rolling schedule to every enabled platform; individual platform settings can override it. A set time means at or shortly after it — never to the exact second.':
    '僅在 Chrome 和擴充功能保持執行時工作。修改上方間隔會把該滾動週期套用到所有已啟用平台；下方可以單獨覆寫某個平台。設定時間只保證在該時間或稍後執行，無法精確到秒。',
  'Time (local)': '時間（本地）',
  Day: '星期',
  'Runs at or shortly after {0}, local time.': '將在本地時間 {0} 或稍後執行。',
  'No time set — runs on a rolling interval from the last run.':
    '未設定時間：將從上次執行開始按滾動間隔工作。',
  'Local time for {0}': '{0} 的本地時間',
  'Weekday for {0}': '{0} 的星期',
  'Next run: {0}': '下次執行：{0}',
  'Due on the next background check': '將在下次背景檢查時執行',
  'Calculating next run…': '正在計算下次執行時間…',
  'Checked {0}': '檢查於 {0}',
  'Not checked yet': '尚未檢查',
  'Status reflects the last background check; it does not keep your provider credentials.':
    '狀態反映最近一次背景檢查；擴充功能不會儲存平台憑據。'
} satisfies Partial<Record<MessageKey, string>>

/** Generated Markdown/PDF documents */
export const exportedDocument = {
  'Untitled Conversation': '未命名對話',
  Metadata: '中繼資料',
  Platform: '平台',
  Model: '模型',
  URL: 'URL',
  Messages: '訊息數',
  Created: '建立時間',
  Attachments: '附件',
  Artifacts: '工件',
  'AI-generated artifacts and research documents referenced in this conversation:':
    '本對話中引用的 AI 產生工件和研究文件：',
  Artifact: '工件',
  Type: '類型',
  Language: '語言',
  'MIME type': 'MIME 類型',
  Open: '開啟',
  Assistant: '助手',
  Image: '圖片',
  'Image unavailable': '圖片不可用',
  'Image attachment': '圖片附件',
  'image omitted': '圖片已省略',
  'external image content is not embedded': '未嵌入外部圖片內容',
  'image unavailable': '圖片不可用',
  Attachment: '附件',
  'Exported from {0} on {1}': '由 {0} 匯出於 {1}'
} satisfies Partial<Record<MessageKey, string>>

/** Selection export and fidelity warnings */
export const exportScope = {
  'Heuristic credential redaction only. Review names, private content and unrecognized secrets before sharing.':
    '僅啟發式隱藏常見憑證。分享前請檢查姓名、私人內容及未識別的金鑰。',
  'Export scope': '匯出範圍',
  'All messages': '全部訊息',
  'Select messages': '選取訊息',
  'Last answer': '最後一則回答',
  '{0} of {1} selected': '已選 {0} / {1}',
  'Select message {0}': '選取第 {0} 則訊息',
  'Partial export: only the selected messages are included. This is not a complete archive.':
    '部分匯出：僅包含所選訊息，並非完整封存。',
  'Partial export: {0} of {1} messages. This is not a complete conversation archive.':
    '部分匯出：共 {1} 則中的 {0} 則訊息，並非完整對話封存。',
  'Archive bundles are unavailable for partial exports; download uses Markdown.':
    '部分匯出不支援封存組合包，下載將使用 Markdown。',
  'No assistant answer is available to export.': '沒有可匯出的助理回答。',
  'Select at least one message to copy or download.': '請至少選取一則訊息進行複製或下載。',
  'Select at least one message to export': '請至少選取一則訊息匯出',
  'What this export includes': '本次匯出包含的內容',
  '{0} messages · {1} source references · {2} attachment labels · {3} artifact bodies':
    '{0} 則訊息 · {1} 則來源引用 · {2} 個附件標籤 · {3} 個 Artifact 內文',
  '{0} artifacts have no captured body. Only their available labels or links are included.':
    '{0} 個 Artifact 未能擷取到內文，僅包含現有標籤或連結。',
  '{0} images have no available URL. Their labels remain in the export.':
    '{0} 張圖片沒有可用連結，匯出中保留其標籤。',
  'External files are not downloaded. Remote images may expire. Interactive apps, Canvas documents and artifact versions are not guaranteed to be captured.':
    '不會下載外部檔案；遠端圖片可能會失效；不保證能擷取互動應用程式、Canvas 文件和 Artifact 歷史版本。',
  'The ZIP preserves captured inline artifact text. It does not replay interactive apps or include their server data.':
    'ZIP 僅保留已擷取的 Artifact 內嵌文字，無法重播互動應用程式，亦不含其伺服端資料。'
} satisfies Partial<Record<MessageKey, string>>

/** Export results, workspace handoff and preset copy */
export const exportFlow = {
  'Exported: {0}': '已匯出：{0}',
  'Open download folder': '開啟下載資料夾',
  'Could not open the download folder.': '無法開啟下載資料夾。',
  Cancelled: '已取消',
  'Recapture failed: {0}': '重新擷取失敗：{0}',
  'Showing the previous capture from {0}.': '正在顯示 {0} 的上次擷取內容。',
  'This workspace handoff belongs to a different tab. Defaults were restored; please reselect conversations.':
    '此工作區接力資料屬於其他分頁。已恢復預設設定，請重新選取對話。',
  'The workspace handoff expired or was already used. Defaults were restored; please reselect conversations.':
    '工作區接力資料已過期或已被使用。已恢復預設設定，請重新選取對話。',
  '{0} restored selection(s) are not in the refreshed list and were skipped.':
    '已恢復的選取中有 {0} 項不在重新整理後的清單中，已略過。',
  'Per-platform subfolders': '按平台子資料夾',
  'Browser default download folder': '瀏覽器預設下載資料夾',
  'Scope: {0} selected conversations · {1} · saved to {2}':
    '範圍：{0} 個所選對話 · {1} · 儲存至 {2}',
  'Workspace opened without your current selection: session storage is unavailable.':
    '開啟工作區時未保留目前所選內容：工作階段儲存不可用。',
  'Reading PDF': '閱讀版 PDF',
  'Editable Markdown': '可編輯 Markdown',
  'Archive ZIP': '封存 ZIP',
  'Your current selection could not be carried over: session storage is unavailable. The workspace was not opened.':
    '無法保留目前所選內容：工作階段儲存不可用，未開啟工作區。',
  'Open workspace without selection': '開啟不帶所選內容的工作區'
} satisfies Partial<Record<MessageKey, string>>

/** Page snapshot and local recovery */
export const snapshot = {
  'Page snapshot': '頁面快照',
  'Capture page snapshot': '擷取頁面快照',
  'Capturing…': '擷取中…',
  'Save Markdown': '儲存 Markdown',
  'Copy Markdown': '複製 Markdown',
  'Copying…': '複製中…',
  'Preview ↗': '預覽 ↗',
  'Export PDF ↗': '匯出 PDF ↗',
  Recapture: '重新擷取',
  'Local recovery': '本機復原',
  'Protection on': '保護已開啟',
  Paused: '已暫停',
  'Stop protection': '停止保護',
  'Open recovery page': '開啟復原頁面',
  'Capture failed. Please retry.': '擷取失敗，請重試。',
  'The page changed while capturing. Please retry.': '擷取期間頁面已變更，請重試。',
  'Saved {0}': '已儲存 {0}',
  'This chat could not be verified as complete, so a page snapshot was saved instead: {0}. It contains what the page has loaded.':
    '無法確認這段對話是否完整，已改為儲存頁面快照：{0}。內容為頁面已載入的部分。',
  'A page snapshot could not be saved either: {0}': '頁面快照也未能儲存：{0}',
  'Copy failed': '複製失敗',
  'You can still save what this page shows with “Capture page snapshot” below.':
    '你仍然可以用下方的「擷取頁面快照」儲存目前頁面顯示的內容。',
  'Copied Markdown!': '已複製 Markdown！',
  'Still generating': '仍在生成',
  'Generation stopped': '生成已停止',
  'Generation status unknown': '生成狀態不明',
  'Captured: {0}': '擷取時間：{0}',
  'Last saved: {0}': '上次儲存：{0}',
  'Save failed': '儲存失敗',
  'Save failed: {0}': '儲存失敗：{0}',
  'Preparing preview…': '正在準備預覽…',
  'Working…': '處理中…',
  'Download Markdown': '下載 Markdown',
  'Download PDF': '下載 PDF',
  'Cancel download': '取消下載',
  'Delete temporary snapshot': '刪除暫存快照',
  'Download cancelled': '下載已取消',
  'Could not delete temporary snapshot': '無法刪除暫存快照',
  'Local recovery drafts': '本機復原草稿',
  'No recovery drafts available.': '沒有可用的復原草稿。',
  'Loading recovery drafts…': '正在載入復原草稿…',
  'Delete all drafts': '刪除所有草稿',
  'Delete permanently': '永久刪除',
  'Confirm deletion': '確認刪除',
  'Untitled conversation': '未命名對話',
  'Captured {0}': '擷取於 {0}',
  'Last saved {0}': '上次儲存於 {0}',
  'The answer was still generating at capture time.': '擷取時回答仍在生成。',
  'Generation status at capture time is unknown.': '擷取時的生成狀態不明。',
  'Snapshot output could not be prepared under the current settings.': '目前設定無法準備快照輸出。',
  'Page snapshot is unavailable for preview': '頁面快照無法預覽',
  'Recovery draft is missing or invalid': '復原草稿遺失或無效',
  Delete: '刪除',
  Cancel: '取消',
  'The source tab was closed before the capture finished. Please retry.':
    '擷取完成前來源分頁已關閉，請重試。',
  'Open a supported conversation tab to capture a snapshot.': '開啟支援的對話分頁以擷取快照。',
  'Download cancelled. Nothing was saved.': '下載已取消，未儲存檔案。',
  'Preview is unavailable right now.': '目前無法預覽。',
  'Protection could not be enabled. Please retry.': '無法啟用保護，請重試。',
  'Protection could not be stopped. Please retry.': '無法停止保護，請重試。',
  'Save the conversation content currently loaded and readable on this page. The full history is not verified.':
    '儲存目前頁面已載入且可讀取的對話內容。完整歷史紀錄未經驗證。',
  'Scope: content observed on this page (DOM only)': '範圍：此頁面上觀察到的內容（僅 DOM）',
  'The source tab was closed. This captured snapshot can still be exported.':
    '來源分頁已關閉。仍可匯出已擷取的快照。',
  'PDF opens in the preview page; keep that tab open until the download finishes.':
    'PDF 會在預覽頁開啟；下載完成前請保持該分頁開啟。',
  'Markdown and PDF only — no ZIP archives, raw provider data, or tool records. Output follows your current privacy settings.':
    '僅支援 Markdown 和 PDF；不含 ZIP、平台原始資料或工具紀錄。輸出遵循目前隱私設定。',
  'Local protection is on for this conversation.': '此對話的本機保護已開啟。',
  'Local protection is paused for this conversation.': '此對話的本機保護已暫停。',
  'Drafts can be viewed and cleared on the recovery page.': '可在復原頁面檢視和清除草稿。',
  'Enable local protection for this conversation': '為此對話啟用本機保護',
  'PDF export does not start automatically. Choose Download PDF below when you are ready.':
    'PDF 不會自動匯出。準備好後請選擇下方的「下載 PDF」。',
  'Copy and download are disabled. Adjust the output settings and reopen the preview to export this capture.':
    '複製和下載已停用。調整輸出設定並重新開啟預覽以匯出此次擷取。',
  'Saved checkpoints contain only observed page content, not complete verified history. They cannot restore a conversation to its provider.':
    '已儲存檢查點僅包含頁面上觀察到的內容，不是經過驗證的完整歷史紀錄；無法將對話復原至平台。',
  'Drafts stay only in this browser — retained for up to 7 days and limited to 4 MiB.':
    '草稿僅保存在此瀏覽器，最多保留 7 天，總量上限 4 MiB。',
  'Drafts stay only in this browser and are limited to 4 MiB in total.':
    '草稿僅保存在此瀏覽器，總量上限 4 MiB。',
  'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser, for 7 days unless you choose a longer time on the recovery page, up to 4 MiB in total. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.':
    '預設關閉，可自行開啟。開啟後，此對話的可見內容作為復原草稿僅保存在此瀏覽器，預設保留 7 天（可在復原頁面改長），總量上限 4 MiB。不上傳或同步；瀏覽器重新啟動後保護不會自動恢復。',
  'Enable expanded local storage': '啟用擴充本機儲存',
  'Use default storage limits': '使用預設儲存限額',
  'Expanded storage is on: no fixed draft byte limit. Browser and disk limits still apply; at most 20 drafts.':
    '擴充儲存已開啟：不設固定草稿位元組上限，仍受瀏覽器和磁碟限制，最多 20 筆草稿。',
  'Default storage: 1 MiB per draft, 4 MiB total, at most 20 drafts. Existing drafts are not evicted to make room.':
    '預設儲存：每筆 1 MiB、總量 4 MiB，最多 20 筆。不會為騰出空間刪除現有草稿。',
  'Expanded storage needs browser permission. It does not upload or sync drafts. Returning to default limits keeps existing drafts but may pause new saves.':
    '擴充儲存需要瀏覽器權限，不會上傳或同步草稿。恢復預設限額會保留現有草稿，但可能暫停後續儲存。',
  'Storage permission was not granted. Existing drafts were retained.':
    '未獲儲存授權，現有草稿已保留。',
  'Storage setting could not be saved. Please retry.': '儲存設定儲存失敗，請重試。',
  'Save Markdown directly': '直接儲存 Markdown',
  'Direct Markdown saving does not use the 1 MiB temporary preview cache.':
    '直接儲存 Markdown 不受 1 MiB 暫存預覽限制。',
  'Markdown saved.': 'Markdown 已儲存。',
  'Download failed or was cancelled. Please retry.': '下載失敗或已取消，請重試。',
  'Local recovery is off by default and stays only in this browser. Default limits are 7 days and 4 MiB total. Change retention or enable expanded storage on the recovery page. Nothing is uploaded or synced; protection does not resume after a browser restart.':
    '本機復原預設關閉，草稿僅儲存在此瀏覽器。預設保留 7 天、總量 4 MiB，可在復原頁面修改保留時間或啟用擴充儲存。不會上傳或同步；瀏覽器重新啟動後保護不會自行恢復。',
  'Keep drafts for': '草稿保留時間',
  '{0} days': '{0} 天',
  'Until I delete them': '直到我手動刪除',
  'Retention could not be saved. Please retry.': '保留時間未能儲存，請重試。',
  'Open fixed snapshot preview (copy / Markdown / PDF)':
    '開啟固定快照預覽（複製 / Markdown / PDF）',
  'Heuristic safe-share: {0} redactions; review for remaining sensitive information.':
    '啟發式安全分享：已遮蓋 {0} 處；請檢查是否仍有敏感資訊。',
  'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser — retained for up to 7 days and limited to 4 MiB. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.':
    '預設關閉，可自行開啟。開啟後，此對話的可見內容作為復原草稿僅保存在此瀏覽器，最多保留 7 天，總量上限 4 MiB。不上傳或同步；瀏覽器重新啟動後保護不會自動恢復。',
  "Stopping protection does not delete saved drafts. Deleting a draft also stops that draft's protection, and protection does not resume by itself.":
    '停止保護不會刪除已儲存的草稿。刪除草稿也會停止對應的保護，且不會自行恢復。',
  'Permanently delete all local recovery drafts? This cannot be undone. Any draft still under protection loses that protection and it does not resume by itself.':
    '永久刪除所有本機復原草稿？此操作無法復原。仍受保護的草稿也會停止保護且不會自動恢復。',
  'Permanently delete this local recovery draft? This cannot be undone. If this draft is still protected, protection stops and does not resume by itself.':
    '永久刪除此本機復原草稿？此操作無法復原。若仍受保護，保護會停止且不會自動恢復。',
  'Page snapshot · captured at {0}. Includes only conversation content loaded and readable on this page at capture time; complete history has not been verified. Unloaded messages and external attachment contents may be absent.':
    '頁面快照 · 擷取於 {0}。僅包含擷取時此頁面已載入且可讀取的對話內容；完整歷史紀錄未經驗證。未載入的訊息及外部附件內容可能缺失。',
  'External image content may be unavailable.': '外部圖片內容可能無法顯示。',
  'Recovery request failed. Please retry.': '復原要求失敗，請重試。',
  'Invalid recovery list': '復原清單無效',
  'Recovery list unavailable': '復原清單無法使用',
  'Recovery draft unavailable': '復原草稿無法使用',
  'Preview could not be opened': '無法開啟預覽',
  'The recovery drafts could not be deleted. Saved content was retained; please retry.':
    '無法刪除復原草稿；已保留儲存的內容，請重試。',
  'The recovery draft could not be deleted. Saved content was retained; please retry.':
    '無法刪除復原草稿；已保留儲存的內容，請重試。'
} satisfies Partial<Record<MessageKey, string>>

/** Quick start, onboarding and popup main flow */
export const onboarding = {
  'Download ZIP': '下載 ZIP',
  'Capture without downloading': '僅擷取，暫不下載',
  'Capture first to inspect or copy the page before saving. The main save button above captures and downloads in one step.':
    '先擷取，可在儲存前檢查或複製頁面。上方主按鈕會一次完成擷取及下載。',
  'Quick start': '快速上手',
  '1. Open your chat': '1. 開啟對話',
  'Open a conversation on a supported site, then click the extension icon again.':
    '在支援的網站開啟一個對話，然後再次點擊擴充功能圖示。',
  '2. Choose a file': '2. 選擇檔案格式',
  'PDF for reading or printing. Markdown for editing. ZIP for an archive with inline source files.':
    '閱讀或列印選 PDF，繼續編輯選 Markdown，含內嵌來源檔案的封存選 ZIP。',
  '3. Save and find it': '3. 儲存並找到檔案',
  'Files go to your browser download folder unless you choose another location in Settings.':
    '檔案會存到瀏覽器下載資料夾，除非你在「設定」中選擇了其他位置。',
  'Preview lets you select messages or save only the last answer.':
    '預覽中可以選取部分訊息，或只儲存最後一則回答。',
  'No exporter account. Chats are processed in your browser; preview copies and optional recovery drafts use extension storage. External images may load from their original sites.':
    '無需註冊帳號。對話在你的瀏覽器中處理；預覽副本和可選的復原草稿使用擴充功能儲存空間。外部圖片可能從原網站載入。',
  'Preview & select messages': '預覽並選取訊息',
  'PDF for reading or printing.': 'PDF 適合閱讀或列印。',
  'ZIP contains Markdown, a manifest and captured inline files. External files are not downloaded.':
    'ZIP 包含 Markdown、清單檔案和已擷取的內嵌檔案；不會下載外部檔案。',
  'Markdown for editing in a notes app.': 'Markdown 適合在筆記應用中編輯。',
  'Complete history could not be verified. This action saves only content loaded on this page as a labelled snapshot, not a complete archive.':
    '無法驗證完整歷史紀錄。此操作僅將頁面已載入的內容儲存為帶標註的快照，而非完整封存。',
  'Preview page snapshot PDF': '預覽頁面快照 PDF',
  'Save page snapshot Markdown': '儲存頁面快照 Markdown',
  'The snapshot filename includes its capture time and is not added to complete-archive history.':
    '快照檔名包含擷取時間，且不會計入完整封存紀錄。',
  'Saved to: {0}': '儲存位置：{0}',
  'Choose a location when saving': '儲存時選擇位置',
  'Change in Settings': '在設定中更改',
  'Share copy is on. Common credentials are hidden, but review private content before sharing.':
    '分享副本已開啟。常見憑證已隱藏，但分享前請檢查私人內容。',
  'Source structure is verified, not authenticity or all external resources.':
    '已驗證來源結構，不代表真實性或所有外部資源。'
} satisfies Partial<Record<MessageKey, string>>

/** Provider error messages */
export const providerErrors = {
  'No conversation open': '尚未開啟對話',
  'Open a conversation for current-chat export, or use Bulk Export to load account history.':
    '開啟一個對話即可匯出目前對話；也可以使用批次匯出載入帳號歷史。',
  '{0} could not verify the complete conversation. Reload the provider page and retry.':
    '無法驗證 {0} 對話的完整性，已停止匯出。請重新載入平台頁面後重試。',
  'Sign in to the provider, then refresh the conversation list.':
    '請先登入對應平台，再重新整理對話清單。',
  'History loading timed out. Showing only visible sidebar conversations; refresh to retry.':
    '歷史清單載入逾時。目前僅顯示側邊欄可見對話，不代表完整歷史；請重新整理再試。',
  'History could not be loaded. Reload the provider page and refresh the list.':
    '無法載入對話歷史。請重新載入平台頁面，再重新整理清單。',
  'Provider read timed out. Refresh to retry.': '平台讀取逾時，請重新整理再試。',
  'The operation failed. Reload the provider page and retry.':
    '操作失敗。請重新載入平台頁面後重試。'
} satisfies Partial<Record<MessageKey, string>>

/** Optional weekday and hour window for automatic scheduled exports */
export const scheduleWindow = {
  'Automatic export days & hours': '自動匯出的日期與時段',
  'Device local time zone: {0}': '裝置本地時區：{0}',
  'Limit to selected weekdays': '僅在選定的星期執行',
  'Weekdays (Mon–Fri)': '工作日（週一至週五）',
  'Weekdays means Monday–Friday; public holidays are not excluded.':
    '工作日指週一至週五，不自動排除國定假日。',
  'Limit to a daily time window': '僅在每天的指定時段執行',
  'Window start (inclusive)': '開始時間（包含）',
  'No weekdays selected — automatic exports are paused.': '未選擇任何星期，自動匯出已暫停。',
  'Choose valid, different start and end times — automatic exports are paused.':
    '請選擇有效且不同的開始與結束時間，自動匯出已暫停。',
  'An overnight window belongs to its starting weekday. After the window closes, no new provider requests start; downloads already started can finish. Run now bypasses these restrictions.':
    '跨午夜時段歸屬開始的那一天。時段結束後不再發起新的平台請求，已開始的下載可繼續完成。「立即執行」不受這些限制。',
  'Runs immediately, bypassing the next-due check and allowed days/hours':
    '立即執行，略過到期檢查以及日期與時段限制',
  'No automatic run: check weekdays, window and platform time.':
    '無可用自動執行時間，請檢查星期、時段和平台時間設定。',
  'Allowed window ended. New provider requests stopped and this run was not recorded as finished; completed files were kept and queued work stays eligible next time.':
    '允許執行的時段已結束。已停止發起新的平台請求，本次執行未記為完成；已完成的檔案已保留，排隊任務可在下次繼續。',
  'With days/hours restrictions, the browser checks once per minute. Platform export frequencies stay unchanged.':
    '啟用日期或時段限制後，瀏覽器每分鐘檢查一次。各平台的匯出頻率保持不變。',
  'Window end (inclusive minute)': '結束時間（包含整分鐘）',
  'Interval schedules follow window start + N × interval, not save time or last run. Only the latest due slot runs after a late wake. Explicit daily/weekly times take priority.':
    '間隔排班按「開始時間 + N × 間隔」執行，不從儲存時間或上次執行時間重新計時。喚醒較晚時只執行最近一個到期輪次。每天/每週明確設定的時刻優先。',
  'Rate limited. Resumes automatically after {0}.': '已被限流，將在 {0} 之後自動恢復。'
} satisfies Partial<Record<MessageKey, string>>

export const zhTW = {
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
  ...scheduleWindow
} satisfies Record<MessageKey, string>
