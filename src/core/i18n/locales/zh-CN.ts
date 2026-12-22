import type { MessageKey } from './en'

// Complete locale: every English key has a translation (enforced by the type below).

/** Export options, diagnostics, share copy, ZIP package and bulk-selection rules */
export const exportOptions = {
  'Keep this popup open until the export finishes.': '导出完成前请保持弹窗打开。',
  'Interactive HTML': '交互式 HTML',
  'Thinking process': '思考过程',
  'Search and tools': '搜索与工具',
  'Searched: {0}': '搜索：{0}',
  'Web search': '联网搜索',
  '{0} results': '{0} 条结果',
  'Opened page': '打开网页',
  Tool: '工具',
  'Include thinking process': '包含思考过程',
  'Adds the thinking the provider shows for each answer. HTML files keep it folded.':
    '加入平台为每条回答显示的思考内容。在 HTML 文件中默认折叠。',
  'Include search details': '包含搜索过程',
  'Adds what the assistant searched for, the pages it found or opened, and the code it ran.':
    '加入 AI 搜索了什么、找到或打开了哪些网页，以及运行过的代码。',
  HTML: 'HTML',
  'HTML (.html)': 'HTML (.html)',
  'Export as HTML': '导出为 HTML',
  'Download HTML': '下载 HTML',
  'Web page with working charts and buttons': '可离线打开的网页，图表和按钮仍可操作',
  'HTML for reading in a browser, with working charts, buttons and canvases.':
    'HTML 适合在浏览器中阅读，图表、按钮和画布仍可操作。',
  Contents: '目录',
  Copied: '已复制',
  'Source code': '源代码',
  Interactive: '可交互',
  'Open full size': '全屏打开',
  Close: '关闭',
  Print: '打印',
  'Switch theme': '切换主题',
  'Back to top': '返回顶部',
  'Saved offline copy. Sending or loading more data is not possible here.':
    '离线副本，无法在此发送或加载更多数据。',
  'Save what this page shows': '保存此页面显示的内容',
  'Saved as an unverified copy: only what the page has loaded, possibly incomplete, and not added to export history.':
    '将保存为未验证副本：只包含页面已加载的内容，可能不完整，且不计入导出历史。',
  'This chat could not be verified as complete.': '无法确认这段对话是否完整。',
  'Save unverified copy': '保存未验证副本',
  'Nothing readable was found on this page.': '此页面上没有可读取的对话内容。',
  'Unverified copy: contains only what the page had loaded. The provider could not confirm that this conversation is complete.':
    '未验证副本：只包含页面当时已加载的内容。平台无法确认这段对话是完整的。',
  'Export diagnostics': '导出诊断',
  unresolved_references: '未解析的引用',
  duplicate_message_ids: '重复消息 ID',
  tool_calls_without_observed_result: '未观察到对应结果的工具调用',
  'Failed: {0}': '失败 {0}',
  Waiting: '等待中',
  '{0} is limiting requests. Resuming automatically in {1}. Completed files are kept.':
    '{0} 正在限制请求。将在 {1} 后自动继续。已完成的文件会保留。',
  '{0} is limiting requests. Resume remaining to continue. Completed files are kept.':
    '{0} 正在限制请求。可点击“继续剩余”继续。已完成的文件会保留。',
  'Conversation ID': '会话 ID',
  'Resume remaining': '继续剩余项',
  Interrupted: '已中断',
  Finished: '已结束',
  Running: '运行中',
  'Background export': '后台导出',
  'Redacts common credentials. Review private content before sharing.':
    '自动遮盖常见的密码、密钥和令牌后再打包。分享前请再人工检查一遍隐私内容。',
  'Create share copy': '生成可分享的脱敏副本',
  'Tool arguments and results may contain private data. Only provider-exposed events are available.':
    '记录 AI 在对话中调用的工具（如搜索、代码运行）。注意：工具参数和结果可能包含你的私人信息。',
  'Include tool trace': '包含工具记录',
  'Include raw provider data': '包含平台原始数据',
  'Packs the original platform response (gzip) into the archive for long-term preservation or re-parsing. Larger file; stays only in your download.':
    '把平台返回的原始数据一并打包（gzip 压缩），便于长期存档或日后重新解析。文件会更大，只保存在你的下载里。',
  'Progress drafts merged': '合并流式过程草稿',
  'Includes Markdown, hashes, inline artifacts and downloadable ChatGPT images. Other external attachments are not downloaded.':
    '包含 Markdown、哈希、内嵌制品和可下载的 ChatGPT 图片，不下载其他外部附件。',
  'Download ZIP with manifest': '下载 ZIP 打包文件',
  'Archive bundle': '打包下载（ZIP）',
  'When enabled, downloads a .zip containing Markdown, a manifest of references, and checksums. When disabled, downloads a single .md file.':
    '开启后下载的是 .zip 文件，里面含 Markdown 正文、引用清单和校验信息；不开启则直接下载单个 .md 文件。',
  'Changes here apply to this session. Save explicitly to change defaults.':
    '此处修改仅用于本次会话，保存后才会更改默认设置。',
  'Save as defaults': '保存为默认',
  'Reset to defaults': '恢复默认',
  'Selected {0} · Will export {1} · Skip {2}': '已选 {0} · 将导出 {1} · 跳过 {2}',
  'Quick selection': '快捷选择',
  'Up to {0}': '最多 {0} 条',
  'Skip archived': '跳过已归档',
  'Apply these rules to select conversations. Manual selections can exceed this limit.':
    '点击应用后按条件勾选。手动勾选可以超过此数量。'
} satisfies Partial<Record<MessageKey, string>>

/** Popup */
export const popup = {
  '{0} is limiting requests. Resuming automatically in {1}': '{0} 正在限制请求。{1} 后自动继续',
  '{0} is limiting requests. The export will resume automatically.':
    '{0} 正在限制请求。导出将自动继续。',
  '{0} is still limiting requests. Export paused; use Retry failed after {1}.':
    '{0} 仍在限制请求。导出已暂停；请在 {1} 之后使用“重试失败项”。',
  'The provider': '服务商',
  'AI Chat Exporter': 'AI 聊天导出器',
  '100% free · open source': '100% 免费 · 开源',
  'Open Settings': '打开设置',
  'Toggle Theme': '切换主题',
  'Current Chat': '当前聊天',
  'Bulk Export': '批量导出',
  'No Chat Detected': '未检测到聊天',
  '{0} messages': '{0} 条消息',
  Unknown: '未知',
  'Quick Export': '快速导出',
  'Export failed': '导出失败',
  'Could not read this conversation.': '无法读取此对话。',
  'No conversation to export': '没有可导出的对话',
  'Advanced Export Options': '高级导出选项',
  'Conversation Details': '对话详情',
  'Show platform, model, date, and a link to the original chat under the title':
    '在标题下显示平台、模型、日期和原始对话链接',
  'Add the number of messages to the details line': '在详情行中添加消息数量',
  'Technical Details': '技术详情',
  'Add transcript source, verification, and timestamp coverage for archiving':
    '添加对话来源、验证状态和时间戳覆盖率，便于存档',
  'Open original chat': '打开原始对话',
  'Include Code Blocks': '包含代码块',
  'Export code blocks in messages': '导出消息中的代码块',
  'Include Images': '包含图片',
  'Export images embedded in conversations': '导出对话中嵌入的图片',
  'Include Uploaded Files': '包含已上传文件',
  'Preserve references to files you uploaded to chat': '保留您上传到聊天中的文件引用',
  'Source References': '来源引用',
  'Control citation titles and private connector links':
    'AI 回答里引用的网页和文件，控制导出多少链接信息。',
  'Do not export references': '不导出引用',
  'Titles only (recommended)': '只保留标题（推荐）',
  'Public links': '公开链接也保留',
  'All sanitized links': '全部链接（已做脱敏）',
  Sources: '来源',
  'Transcript source': '对话来源',
  'Source verification': '来源验证',
  'Provider API': '服务商 API',
  'Rendered page': '页面渲染内容',
  'Provider API + rendered media': '服务商 API + 页面媒体',
  'Verified by provider structure': '已通过服务商结构验证',
  'Verified source': '已验证来源',
  'Not verified': '未验证',
  'Export verification failed': '导出验证失败',
  '{0} account history loaded.': '已加载 {0} 账号历史。',
  '{0} account history loaded ({1} pages).': '已加载 {0} 账号历史（{1} 页）。',
  '{0} returned a partial history. The count shown is not complete; refresh to retry.':
    '{0} 仅返回了部分历史。当前计数不完整，请刷新重试。',
  '{0} returned a partial history after {1} pages. The count shown is not complete; refresh to retry.':
    '{0} 在 {1} 页后仅返回了部分历史。当前计数不完整，请刷新重试。',
  '{0} full history could not be loaded. Showing only currently visible sidebar items; refresh to retry.':
    '无法加载 {0} 的完整历史；当前仅显示可见的侧边栏项目，请刷新重试。',
  'Export Content': '导出内容',
  PDF: 'PDF',
  'PDF Appearance': 'PDF 外观',
  'Use a centered, neutral reading layout': '使用居中、黑白灰的阅读版式',
  'Minimal centered (recommended)': '极简居中（推荐）',
  'Classic conversation cards': '传统对话卡片',
  'Searchable Text': '可搜索文字',
  'Add a searchable and copyable text layer to PDF pages': '为 PDF 页面添加可搜索、可复制的文字层',
  'Assistant Label': '助手名称',
  'Use provider or model name when available': '优先使用平台或模型名称',
  'Message Timestamps': '消息时间',
  'Show input and answer times when available': '有时间数据时显示提问和回答时间',
  'Auto (provider/model)': '自动（平台/模型）',
  Structure: '结构',
  'Export Artifacts': '导出工件',
  'Isolate code artifacts and documents': '隔离代码工件和文档',
  Refresh: '刷新',
  'Refresh conversation list': '刷新对话列表',
  'Loading conversations...': '正在加载对话...',
  'Loading full Gemini history…': '正在加载完整 Gemini 历史…',
  'Gemini account history loaded. You do not need to scroll the sidebar.':
    '已从 Gemini 账号加载完整历史，无需滚动侧边栏。',
  'Gemini returned a partial history. Refresh to retry; sidebar scrolling cannot complete it.':
    'Gemini 仅返回了部分历史。请刷新重试；滚动侧边栏无法补全它。',
  'Gemini full history could not be loaded. Showing only current sidebar items; refresh to retry.':
    '无法加载 Gemini 的完整历史；当前仅显示侧边栏项目，请刷新重试。',
  Started: '开始于',
  'Last active': '最近活动',
  'Date unavailable': '日期不可用',
  'No conversations found. Click Refresh to load.': '未找到对话。点击刷新以加载。',
  'conversations found': '个对话',
  'Fetching...': '获取中...',
  'Exporting:': '正在导出：',
  'Bulk export completed!': '批量导出完成！',
  'Bulk export completed with some failures.': '批量导出完成，但部分失败。',
  'Bulk export failed': '批量导出失败',
  'Several conversations failed in a row. Export paused; check the provider page, then use Retry failed.':
    '连续多个对话失败。导出已暂停；请检查服务商页面后点击“重试失败项”。',
  'No conversations selected': '未选择任何对话',
  selected: '已选择',
  'Stop Export': '停止导出',
  'Stopping…': '正在停止…',
  'Export stopped. Completed files were kept.': '已停止导出；已完成的文件会保留。',
  'Date & Quantity Selection': '日期与数量选择',
  'Select a date range and a maximum number of conversations in one step. The cap keeps each bulk run bounded; dates come from the provider when available.':
    '一步选择日期范围和最多对话数。这个上限让每次批量任务保持可控；日期以平台提供的数据为准。',
  'Select Matching': '选择符合条件的对话',
  From: '开始日期',
  To: '结束日期',
  'Max conversations': '最多对话数',
  'The start date must be on or before the end date.': '开始日期不能晚于结束日期。',
  'Already archived conversations are excluded from this quick selection.':
    '本次快捷选择会排除已归档的对话。',
  'Skip Already Archived': '跳过已归档对话',
  'Turn off to re-export up to Per-platform max chats on every run without clearing export history.':
    '关闭后，每次按「单个平台上限」重新导出对话，并保留导出历史。',
  'Use the recent export history to avoid duplicate bulk downloads. You can turn this off to intentionally export again.':
    '使用最近的导出历史避免批量重复下载。如需重新导出，可关闭此项。',
  'All selected conversations are already archived. Turn off duplicate protection to export them again.':
    '所选对话都已归档。关闭重复保护后可再次导出。',
  'Search by title...': '按标题搜索...',
  'Clear search': '清除搜索',
  'No matching conversations found.': '未找到匹配的对话。',
  '{0} of {1} shown · {2} selected': '显示 {0} / {1} · 已选 {2}',
  'Select all visible': '全选当前结果',
  'Deselect visible': '取消全选当前结果',
  'Select all visible conversations': '选择所有可见对话',
  'Export results': '导出结果',
  'Completed: {0} · Failed: {1}': '已完成：{0} · 失败：{1}',
  'Retry failed': '重试失败项',
  'Retry failed ({0})': '重试失败项 ({0})',
  'Failed items:': '失败项目：',
  'Rate limited': '已限流',
  'Network error': '网络错误',
  'Verification failed': '内容验证失败',
  'Export error': '导出失败',
  'Unknown error': '未知错误'
} satisfies Partial<Record<MessageKey, string>>

/** Format selector and buttons */
export const formatSelector = {
  'Markdown (.md)': 'Markdown (.md)',
  'PDF Document': 'PDF 文档',
  Download: '下载',
  Export: '导出',
  Copy: '复制',
  'Export as PDF': '导出为 PDF',
  'Export as Markdown': '导出为 Markdown',
  'Export as ZIP archive': '下载 ZIP 归档包',
  'Will download: {0} ({1})': '将下载：{0}（{1}）',
  'Pure Markdown document': '纯 Markdown 文档',
  'Markdown + references + tool records bundle': 'Markdown + 引用 + 工具记录打包',
  'PDF document': 'PDF 文档',
  'Exporting...': '正在导出...',
  'Export Successful': '导出成功'
} satisfies Partial<Record<MessageKey, string>>

/** Options page */
export const options = {
  'Extension Settings': '扩展设置',
  'General & Appearance': '常规与外观',
  'Default Format': '默认格式',
  'Primary format used for one-click exports': '用于一键导出的主要格式',
  'UI Theme': 'UI 主题',
  'Select color theme for extension popup and options': '选择扩展弹出窗口和设置的主题',
  'Light Mode': '浅色模式',
  'Dark Mode': '深色模式',
  English: 'English',
  简体中文: '简体中文',
  繁體中文: '繁體中文',
  'Export Content Configuration': '导出内容配置',
  'Filename Pattern': '文件名模式',
  Filename: '文件名',
  'Preview: {0}': '预览：{0}',
  'Edit Pattern': '编辑模板',
  Variables: '变量',
  Reset: '重置',
  'Edit filename pattern': '编辑文件名模板',
  'Close filename editor': '关闭文件名编辑器',
  'Insert {0}': '插入 {0}',
  Preview: '预览',
  'Download Folder Strategy': '下载文件夹策略',
  'Organize downloaded exports into subfolders': '将下载的导出文件整理到子文件夹中',
  'Default Downloads Folder': '默认下载文件夹',
  'Organize By Platform': '按平台整理',
  'Use Custom Subfolder': '使用自定义子文件夹',
  'Custom Subfolder Name': '自定义子文件夹名称',
  'Exports will be placed inside: Downloads/[folder name]':
    '导出文件将存放在：Downloads/[文件夹名称]',
  'Where files can go': '文件保存位置',
  'Choose Downloads root, a platform subfolder, or your own Downloads subfolder. Browser extensions cannot write directly to an arbitrary absolute path.':
    '可选择下载根目录、按平台子文件夹，或自定义 Downloads 子文件夹。浏览器扩展不能直接写入任意绝对路径。',
  'Open Downloads Folder': '打开下载文件夹',
  'Ask where to save interactive exports': '每次交互导出时询问保存位置',
  'Opens the browser Save As chooser so you can select any local folder. This prompts once per file and is not used by scheduled export.':
    '打开浏览器“另存为”窗口，以选择任意本地文件夹。每个文件都会询问一次；定时导出不会使用此方式。',
  'Write your own pattern or insert variables. {date} is the first day of this conversation; {end_date} is the export day.':
    '可自行编写模式或插入变量。{date} 是该对话第一条发生的日期；{end_date} 是导出当天。',
  '{last_message_datetime} uses device-local time with an offset (for example +0900 for JST). Missing times show unknown. This is the latest exported-message timestamp, not export time or a guarantee of the last content edit.':
    '{last_message_datetime} 使用设备本地时间并附时区偏移（如 JST 为 +0900）。缺失时显示 unknown。它是导出消息中最晚的时间戳，不是下载时间，也不保证反映最近一次内容编辑。',
  'Last visible message date (local)': '最后可见消息日期（本地）',
  'Last visible message date & time (local, with offset)': '最后可见消息日期与时间（本地，含时区）',
  'Conversation Date (start)': '对话日期（开始）',
  'Conversation Date & Time (start)': '对话日期与时间（开始）',
  'Export Date (YYYY-MM-DD)': '导出日期（YYYY-MM-DD）',
  'Conversation Date (start, alias)': '对话日期（开始，别名）',
  'Conversation Date & Time (start, alias)': '对话日期与时间（开始，别名）',
  'Conversation Title': '对话标题',
  'Number (for bulk)': '序号（批量导出用）',
  'Message Count': '消息数量',
  'Runs while the browser and the extension are running, at or shortly after each interval.':
    '仅在浏览器和扩展运行时执行，在每个间隔到期时或稍后运行。',
  'Runs immediately, ignoring the interval and any rate-limit pause.':
    '立即运行，忽略间隔和限流暂停。',
  'Overwrite same-name scheduled files': '覆盖同名定时导出文件',
  'Replaces an existing file only when the full download path matches. Use {platform}-{full_id} for one stable file per chat. Old differently named files are not removed. Manual exports are unchanged.':
    '仅当完整下载路径相同时覆盖已有文件。使用 {platform}-{full_id} 可为每个对话保持固定文件名。不会删除旧的不同名文件；手动导出不受影响。',
  'Conversation ID (full)': '完整对话 ID',
  'Scheduled Auto-Export': '定时自动导出',
  'Silently export new chats automatically from platforms when extension is running in background. Files are saved in Markdown.':
    '当扩展在后台运行时，自动从平台静默导出新聊天。文件将保存为 Markdown。',
  'Enable Scheduled Export': '启用定时导出',
  'Enables automated background scans and continuous backup': '启用自动后台扫描和持续备份',
  'Request Rate Limit Delay': '请求速率限制延迟',
  'Request delay range': '请求延迟范围',
  Frequency: '频率',
  'Per-platform max': '单个平台上限',
  'Minimum interval between starting detail reads for each provider ({0}s)':
    '同一平台启动下一次对话详情读取前的最小间隔（{0} 秒）',
  Hourly: '每小时',
  'Every 6 Hours': '每 6 小时',
  Daily: '每天',
  Weekly: '每周',
  'Enable schedule for {0}': '启用 {0} 的定时任务',
  'Max limit for {0}': '{0} 的最大限制',
  'Background Task Status': '后台任务状态',
  'Running Auto-Export...': '正在运行自动导出...',
  'Last started:': '上次开始：',
  'Last finished:': '上次完成：',
  'Exported:': '已导出：',
  'Failed:': '失败：',
  'Sign-in required': '需要登录',
  'Ready — signed in': '已就绪 · 已登录',
  'Rate limited — retry later': '已限流 · 请稍后重试',
  'Check failed': '检查失败',
  'Download interrupted': '下载被中断',
  'Error:': '错误：',
  'No background exports completed yet.': '尚未完成后台导出。',
  'Trigger Run Now': '立即触发运行',
  'Clear Logs & History': '清除日志与历史',
  'Stopped by user. Completed files were kept; queued conversations will be eligible next run.':
    '用户已停止任务。已完成文件会保留；未开始的对话会在下次运行时继续可导出。',
  About: '关于',
  'Settings saved successfully!': '设置保存成功！',
  'Settings could not be saved.': '无法保存设置。',
  'Settings could not be saved. Please retry.': '无法保存设置，请重试。'
} satisfies Partial<Record<MessageKey, string>>

/** Preview page */
export const preview = {
  Rendered: '渲染视图',
  Markdown: 'Markdown',
  'Loading preview...': '正在加载预览...',
  'No conversation to preview': '没有可预览的对话',
  'Failed to load conversation': '加载对话失败',
  'Copied!': '已复制！',
  'Format:': '格式：',
  Selected: '已选',
  'Detecting...': '正在检测...',
  'Extracting conversation content': '正在提取对话内容',
  User: '用户',
  System: '系统',
  'Conversation is unavailable': '对话不可用',
  'Download failed': '下载失败',
  'View GitHub Repository': '查看 GitHub 仓库',
  'Select all conversations': '选择所有对话',
  'Select all': '全选',
  'Deselect all': '取消全选',
  'Conversation library': '对话列表',
  Schedule: '定时',
  On: '已开启',
  Off: '已关闭',
  min: '分钟',
  Collapse: '收起',
  Expand: '展开',
  'Saved to': '保存位置',
  Day: '星期',
  'Next run: {0}': '下次运行：{0}',
  'Due on the next background check': '将在下一次后台检查时运行',
  'Not checked yet': '尚未检查'
} satisfies Partial<Record<MessageKey, string>>

/** Generated Markdown/PDF documents */
export const exportedDocument = {
  'Untitled Conversation': '未命名对话',
  Platform: '平台',
  Model: '模型',
  Messages: '消息数',
  Created: '创建时间',
  Attachments: '附件',
  Artifacts: '工件',
  'AI-generated artifacts and research documents referenced in this conversation:':
    '本对话中引用的 AI 生成工件和研究文档：',
  Artifact: '工件',
  Type: '类型',
  Language: '语言',
  'MIME type': 'MIME 类型',
  Open: '打开',
  Assistant: '助手',
  Image: '图片',
  'Image unavailable': '图片不可用',
  'Image attachment': '图片附件',
  'image unavailable': '图片不可用',
  'included in PDF and ZIP exports': '已包含在 PDF 和 ZIP 导出中',
  'image could not be downloaded': '图片无法下载',
  Attachment: '附件',
  'Exported from {0} on {1}': '由 {0} 导出于 {1}'
} satisfies Partial<Record<MessageKey, string>>

/** Selection export and fidelity warnings */
export const exportScope = {
  'Heuristic credential redaction only. Review names, private content and unrecognized secrets before sharing.':
    '仅启发式隐藏常见凭据。分享前请检查姓名、私人内容和未识别的密钥。',
  'Export scope': '导出范围',
  'All messages': '全部消息',
  'Select messages': '选择消息',
  'Last answer': '最后一条回答',
  '{0} of {1} selected': '已选 {0} / {1}',
  'Select message {0}': '选择第 {0} 条消息',
  'Partial export: only the selected messages are included. This is not a complete archive.':
    '部分导出：仅包含所选消息，并非完整归档。',
  'Partial export: {0} of {1} messages. This is not a complete conversation archive.':
    '部分导出：共 {1} 条中的 {0} 条消息，并非完整对话归档。',
  'Archive bundles are unavailable for partial exports; download uses Markdown.':
    '部分导出不支持打包归档，下载将使用 Markdown。',
  'No assistant answer is available to export.': '没有可导出的助手回答。',
  'Select at least one message to copy or download.': '请至少选择一条消息进行复制或下载。',
  'What this export includes': '本次导出包含的内容',
  '{0} messages · {1} source references · {2} attachment labels · {3} artifact bodies':
    '{0} 条消息 · {1} 条来源引用 · {2} 个附件标签 · {3} 个 Artifact 正文',
  '{0} artifacts have no captured body. Only their available labels or links are included.':
    '{0} 个 Artifact 未能捕获到正文，仅包含已有标签或链接。',
  '{0} images have no available URL. Their labels remain in the export.':
    '{0} 张图片没有可用链接，导出中保留其标签。',
  'External files are not downloaded. Remote images may expire. Interactive apps, Canvas documents and artifact versions are not guaranteed to be captured.':
    '不会下载外部文件；远程图片可能会失效；不保证能捕获交互应用、Canvas 文档和 Artifact 历史版本。',
  'The ZIP preserves captured inline artifact text. It does not replay interactive apps or include their server data.':
    'ZIP 仅保留已捕获的 Artifact 内嵌文本，无法重放交互应用，也不含其服务端数据。'
} satisfies Partial<Record<MessageKey, string>>

/** Export results, workspace handoff and preset copy */
export const exportFlow = {
  'Exported: {0}': '已导出：{0}',
  'Open download folder': '打开下载文件夹',
  'Could not open the download folder.': '无法打开下载文件夹。',
  Cancelled: '已取消',
  'Per-platform subfolders': '按平台子文件夹',
  'Browser default download folder': '浏览器默认下载文件夹',
  'Scope: {0} selected conversations · {1} · saved to {2}':
    '范围：{0} 个所选对话 · {1} · 保存至 {2}',
  'Reading PDF': '阅读版 PDF',
  'Editable Markdown': '可编辑 Markdown',
  'Archive ZIP': '归档 ZIP'
} satisfies Partial<Record<MessageKey, string>>

/** Preview and download actions */
export const snapshot = {
  'Copy Markdown': '复制 Markdown',
  'Copy failed': '复制失败',
  'Download Markdown': '下载 Markdown',
  'Download PDF': '下载 PDF',
  'Cancel download': '取消下载',
  'Download cancelled': '下载已取消',
  Delete: '删除',
  Cancel: '取消',
  'Preview is unavailable right now.': '目前无法预览。'
} satisfies Partial<Record<MessageKey, string>>

/** Quick start, onboarding and popup main flow */
export const onboarding = {
  'Download ZIP': '下载 ZIP',
  'Quick start': '快速上手',
  '1. Open your chat': '1. 打开对话',
  'Open a conversation on a supported site, then click the extension icon again.':
    '在受支持的网站打开一个对话，然后再次点击扩展图标。',
  '2. Choose a file': '2. 选择文件格式',
  'PDF for reading or printing. Markdown for editing. ZIP for an archive with inline source files.':
    '阅读和打印选 PDF，继续编辑选 Markdown，含内嵌源文件的归档选 ZIP。',
  '3. Save and find it': '3. 保存并找到文件',
  'Files go to your browser download folder unless you choose another location in Settings.':
    '文件保存到浏览器下载文件夹，除非你在“设置”中选择了其他位置。',
  'Preview lets you select messages or save only the last answer.':
    '预览中可以选择部分消息，或只保存最后一条回答。',
  'No exporter account. Chats are processed in your browser; preview copies and optional recovery drafts use extension storage. External images may load from their original sites.':
    '无需注册账号。对话在你的浏览器中处理；预览副本和可选的恢复草稿使用扩展存储。外部图片可能从原网站加载。',
  'Preview & select messages': '预览并选择消息',
  'PDF for reading or printing.': 'PDF 适合阅读或打印。',
  'ZIP contains Markdown, a manifest and captured inline files. External files are not downloaded.':
    'ZIP 包含 Markdown、清单文件和已捕获的内嵌文件；不会下载外部文件。',
  'Markdown for editing in a notes app.': 'Markdown 适合在笔记应用中编辑。',
  'Saved to: {0}': '保存位置：{0}',
  'Choose a location when saving': '保存时选择位置',
  'Change in Settings': '在设置中更改',
  'Share copy is on. Common credentials are hidden, but review private content before sharing.':
    '分享副本已开启。常见凭据已隐藏，但分享前请检查私人内容。',
  'Source structure is verified, not authenticity or all external resources.':
    '已验证来源结构，不代表真实性或全部外部资源。'
} satisfies Partial<Record<MessageKey, string>>

/** Provider error messages */
export const providerErrors = {
  'No conversation open': '尚未打开对话',
  'Open a conversation for current-chat export, or use Bulk Export to load account history.':
    '打开一个对话即可导出当前对话；也可以使用批量导出加载账号历史。',
  '{0} could not verify the complete conversation. Reload the provider page and retry.':
    '无法验证 {0} 对话的完整性，已停止导出。请重新加载平台页面后重试。',
  'Sign in to the provider, then refresh the conversation list.':
    '请先登录对应平台，再刷新对话列表。',
  'History loading timed out. Showing only visible sidebar conversations; refresh to retry.':
    '历史列表加载超时。当前仅显示侧边栏可见对话，不代表完整历史；请刷新重试。',
  'History could not be loaded. Reload the provider page and refresh the list.':
    '无法加载对话历史。请重新加载平台页面，再刷新列表。',
  'Provider read timed out. Refresh to retry.': '平台读取超时，请刷新重试。',
  'The operation failed. Reload the provider page and retry.':
    '操作失败。请重新加载平台页面后重试。'
} satisfies Partial<Record<MessageKey, string>>

/** Scheduled export */
export const scheduleWindow = {
  'Rate limited. Resumes automatically after {0}.': '已被限流，将在 {0} 之后自动恢复。'
} satisfies Partial<Record<MessageKey, string>>

export const zhCN = {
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
