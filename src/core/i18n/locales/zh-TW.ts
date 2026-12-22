import type { MessageKey } from './en'

// Complete locale: every English key has a translation (enforced by the type below).

/** Export options, diagnostics, share copy, ZIP package and bulk-selection rules */
export const exportOptions = {
  'Keep this popup open until the export finishes.': '匯出完成前請保持彈出視窗開啟。',
  'Interactive HTML': '互動式 HTML',
  'Thinking process': '思考過程',
  'Search and tools': '搜尋與工具',
  'Searched: {0}': '搜尋：{0}',
  'Web search': '網路搜尋',
  '{0} results': '{0} 筆結果',
  'Opened page': '開啟網頁',
  Tool: '工具',
  'Include thinking process': '包含思考過程',
  'Adds the thinking the provider shows for each answer. HTML files keep it folded.':
    '加入平台為每則回答顯示的思考內容。在 HTML 檔案中預設收合。',
  'Include search details': '包含搜尋過程',
  'Adds what the assistant searched for, the pages it found or opened, and the code it ran.':
    '加入 AI 搜尋了什麼、找到或開啟了哪些網頁，以及執行過的程式碼。',
  HTML: 'HTML',
  'HTML (.html)': 'HTML (.html)',
  'Export as HTML': '匯出為 HTML',
  'Download HTML': '下載 HTML',
  'Web page with working charts and buttons': '可離線開啟的網頁，圖表和按鈕仍可操作',
  'HTML for reading in a browser, with working charts, buttons and canvases.':
    'HTML 適合在瀏覽器中閱讀，圖表、按鈕和畫布仍可操作。',
  Contents: '目錄',
  Copied: '已複製',
  'Source code': '原始碼',
  Interactive: '可互動',
  'Open full size': '全螢幕開啟',
  Close: '關閉',
  Print: '列印',
  'Switch theme': '切換主題',
  'Back to top': '返回頂端',
  'Saved offline copy. Sending or loading more data is not possible here.':
    '離線副本，無法在此傳送或載入更多資料。',
  'Save what this page shows': '儲存此頁面顯示的內容',
  'Saved as an unverified copy: only what the page has loaded, possibly incomplete, and not added to export history.':
    '將儲存為未驗證副本：只包含頁面已載入的內容，可能不完整，且不計入匯出記錄。',
  'This chat could not be verified as complete.': '無法確認這段對話是否完整。',
  'Save unverified copy': '儲存未驗證副本',
  'Nothing readable was found on this page.': '此頁面上沒有可讀取的對話內容。',
  'Unverified copy: contains only what the page had loaded. The provider could not confirm that this conversation is complete.':
    '未驗證副本：只包含頁面當時已載入的內容。平台無法確認這段對話是完整的。',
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
  'Includes Markdown, hashes, inline artifacts and downloadable ChatGPT images. Other external attachments are not downloaded.':
    '包含 Markdown、雜湊、內嵌產物與可下載的 ChatGPT 圖片，不下載其他外部附件。',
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
    '點擊套用後依條件勾選。手動勾選可以超過此數量。'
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
  '{0} messages': '{0} 則訊息',
  Unknown: '未知',
  'Quick Export': '快速匯出',
  'Export failed': '匯出失敗',
  'Could not read this conversation.': '無法讀取此對話。',
  'No conversation to export': '沒有可匯出的對話',
  'Advanced Export Options': '進階匯出選項',
  'Conversation Details': '對話詳情',
  'Show platform, model, date, and a link to the original chat under the title':
    '在標題下顯示平台、模型、日期和原始對話連結',
  'Add the number of messages to the details line': '在詳情列中加入訊息數量',
  'Technical Details': '技術詳情',
  'Add transcript source, verification, and timestamp coverage for archiving':
    '加入對話來源、驗證狀態和時間戳覆蓋率，便於封存',
  'Open original chat': '開啟原始對話',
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
  'Runs while the browser and the extension are running, at or shortly after each interval.':
    '僅在瀏覽器和擴充功能執行時運作，於每個間隔到期時或稍後執行。',
  'Runs immediately, ignoring the interval and any rate-limit pause.':
    '立即執行，忽略間隔和限流暫停。',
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
  Frequency: '頻率',
  'Per-platform max': '單一平台上限',
  'Minimum interval between starting detail reads for each provider ({0}s)':
    '同一平台啟動下一次對話詳情讀取前的最小間隔（{0} 秒）',
  Hourly: '每小時',
  'Every 6 Hours': '每 6 小時',
  Daily: '每天',
  Weekly: '每週',
  'Enable schedule for {0}': '啟用 {0} 的排程',
  'Max limit for {0}': '{0} 的最大限制',
  'Background Task Status': '背景任務狀態',
  'Running Auto-Export...': '正在執行自動匯出...',
  'Last started:': '上次開始：',
  'Last finished:': '上次完成：',
  'Exported:': '已匯出：',
  'Failed:': '失敗：',
  'Sign-in required': '需要登入',
  'Ready — signed in': '已就緒 · 已登入',
  'Rate limited — retry later': '已限流 · 請稍後重試',
  'Check failed': '檢查失敗',
  'Download interrupted': '下載被中斷',
  'Error:': '錯誤：',
  'No background exports completed yet.': '尚未完成背景匯出。',
  'Trigger Run Now': '立即觸發執行',
  'Clear Logs & History': '清除日誌與歷史',
  'Stopped by user. Completed files were kept; queued conversations will be eligible next run.':
    '使用者已停止任務。已完成檔案會保留；未開始的對話會在下次執行時繼續可匯出。',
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
  'Format:': '格式：',
  Selected: '已選',
  'Detecting...': '正在檢測...',
  'Extracting conversation content': '正在擷取對話內容',
  User: '使用者',
  System: '系統',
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
  min: '分鐘',
  Collapse: '收起',
  Expand: '展開',
  'Saved to': '儲存位置',
  Day: '星期',
  'Next run: {0}': '下次執行：{0}',
  'Due on the next background check': '將在下次背景檢查時執行',
  'Not checked yet': '尚未檢查'
} satisfies Partial<Record<MessageKey, string>>

/** Generated Markdown/PDF documents */
export const exportedDocument = {
  'Untitled Conversation': '未命名對話',
  Platform: '平台',
  Model: '模型',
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
  'image unavailable': '圖片不可用',
  'included in PDF and ZIP exports': '已包含在 PDF 和 ZIP 匯出中',
  'image could not be downloaded': '圖片無法下載',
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
  'Per-platform subfolders': '按平台子資料夾',
  'Browser default download folder': '瀏覽器預設下載資料夾',
  'Scope: {0} selected conversations · {1} · saved to {2}':
    '範圍：{0} 個所選對話 · {1} · 儲存至 {2}',
  'Reading PDF': '閱讀版 PDF',
  'Editable Markdown': '可編輯 Markdown',
  'Archive ZIP': '封存 ZIP'
} satisfies Partial<Record<MessageKey, string>>

/** Preview and download actions */
export const snapshot = {
  'Copy Markdown': '複製 Markdown',
  'Copy failed': '複製失敗',
  'Download Markdown': '下載 Markdown',
  'Download PDF': '下載 PDF',
  'Cancel download': '取消下載',
  'Download cancelled': '下載已取消',
  Delete: '刪除',
  Cancel: '取消',
  'Preview is unavailable right now.': '目前無法預覽。'
} satisfies Partial<Record<MessageKey, string>>

/** Quick start, onboarding and popup main flow */
export const onboarding = {
  'Download ZIP': '下載 ZIP',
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

/** Scheduled export */
export const scheduleWindow = {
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
