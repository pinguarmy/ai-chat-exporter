import type { MessageKey } from './en'

// Complete locale: every English key has a translation (enforced by the type below).

/** Export options, diagnostics, share copy, ZIP package and bulk-selection rules */
export const exportOptions = {
  'ChatGPT history': 'ChatGPT 历史补导',
  'Preview reads one list page. Download uses the current limits and settings. Scheduling stays unchanged.':
    '预览只读取一页列表。下载沿用当前限额和导出设置，定时任务保持不变。',
  'Found {0} · Downloaded {1} · Skipped {2} · Failed {3} · Deferred {4}':
    '发现 {0} · 已下载 {1} · 跳过 {2} · 失败 {3} · 待处理 {4}',
  'This page may leave gaps. Review skipped entries and check for more pages.':
    '本页可能有遗漏。请检查跳过的记录和后续页面。',
  'List offset {0}': '列表起点 {0}',
  'Missing activity time for {0} entries.': '{0} 条记录缺少活动时间。',
  'Oldest pending activity {0} ({1} tracked)': '最早待处理时间为 {0}（共跟踪 {1} 条）',
  'The recent window may have gaps. Check the history pages.':
    '近期记录可能有遗漏，请检查历史列表。',
  'End of list reached. Changes during paging can leave gaps.':
    '已到列表末尾。翻页期间的变动仍可能造成遗漏。',
  'Cannot start a history check. Check the background task status.':
    '无法开始历史检查，请查看后台任务状态。',
  'Preview history page': '预览一页历史',
  'Download previewed batch': '下载已预览的批次',
  'Finish page': '结束本页',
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
  'Keep this page open for PDF or Save As exports. Use the full workspace for long runs.':
    'PDF 或另存为导出需要保持页面打开，长任务请使用完整工作页。',
  'Open full export workspace': '打开完整导出工作页',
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
  'Includes Markdown, hashes and inline artifacts. External attachments are not downloaded.':
    '包含 Markdown、哈希和内嵌制品，不下载外部附件。',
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
    '点击应用后按条件勾选。手动勾选可以超过此数量。',
  'Stage recently changed chats': '暂存最近有变动的对话',
  'Save verified versions as Markdown in AI Chat Exports/ChatGPT Recent.':
    '将已验证的版本以 Markdown 格式保存到 AI Chat Exports/ChatGPT Recent。',
  'Recent ChatGPT detail requests per run': 'ChatGPT 最近变更模式每次详情请求上限',
  'The total run limit and shared request delay also apply. A higher limit does not guarantee more downloads or continued access.':
    '每次运行的总上限和共享请求间隔仍适用。调高上限并不能保证下载更多对话或持续访问服务。',
  'Each scheduled check reads one page for today and yesterday in your local time. A weekly schedule can miss several days. Turning this off pauses the ChatGPT schedule.':
    '每次定时检查只读取一页，查找本地时间今天和昨天有活动的对话。每周检查可能漏掉几天的对话。关闭此模式会暂停 ChatGPT 定时导出。',
  'Stopped after {0} failed attempts in a row.': '连续 {0} 个对话无法保存，本次检查已停止。',
  'The first list page may not cover the full activity window.':
    '第一页列表可能未覆盖整个活动时间范围。',
  '{0} not attempted on this page, {1} with no known saved version, {2} already up to date.':
    '本页有 {0} 个对话未尝试导出、{1} 个没有已知的保存版本、{2} 个已是最新。',
  'ChatGPT checks are paused until {0} after a provider restriction.':
    'ChatGPT 限制了访问，定时检查已暂停至 {0}。'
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
  'Open a conversation on a supported platform to export:':
    '在受支持的平台上打开一个对话即可导出：',
  '{0} messages': '{0} 条消息',
  Unknown: '未知',
  'Live Preview ↗': '实时预览 ↗',
  'Quick Export': '快速导出',
  'Exported as Markdown!': '已导出为 Markdown！',
  'PDF exported successfully!': 'PDF 导出成功！',
  'Export failed': '导出失败',
  'Could not read this conversation.': '无法读取此对话。',
  'No conversation to export': '没有可导出的对话',
  'Advanced Export Options': '高级导出选项',
  'Include Metadata': '包含元数据',
  'Add date, title, and platform at the top of exports': '在导出文件顶部添加日期、标题和平台信息',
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
  'Visible messages': '可见消息数',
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
  '{0} history request failed: {1}': '{0} 历史请求失败：{1}',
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
  'Advanced options': '高级选项',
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
  'Gemini history request failed. Showing only current sidebar items.':
    'Gemini 历史请求失败，当前仅显示侧边栏项目。',
  'Gemini is rate limiting this history request. Showing only current sidebar items.':
    'Gemini 正在限制本次历史请求，当前仅显示侧边栏项目。',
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
  'Max Conversations Per Run': '每次运行最大对话数',
  'Max total conversations per run': '每次运行的最大对话总数',
  'Close Tab After Export': '导出后关闭标签页',
  'Automatically close tabs spawned for background fetching': '自动关闭为后台获取生成的标签页',
  'Platform Schedule Details': '平台定时详情',
  Frequency: '频率',
  'Per-platform max': '单个平台上限',
  'Most chats to attempt from this platform in one scheduled run.':
    '一次定时运行中，最多尝试导出该平台的多少个对话。',
  'Conversation concurrency': '单平台对话并发数',
  'Conversation concurrency for {0}': '{0} 的对话并发数',
  'Up to {0} detail reads may overlap for {1}. 1 is recommended; higher can finish sooner when requests are slow, but may trigger this provider’s rate limit.':
    '{1} 最多允许 {0} 个对话详情读取重叠进行。推荐从 1 开始；请求较慢时调高会更快，但也更可能触发该平台限流。',
  '{0} concurrent reads': '{0} 个并发读取',
  '1 — Recommended': '1 — 推荐',
  '1 — One platform at a time': '1 — 每次一个平台',
  '2 — Balanced (recommended)': '2 — 均衡（推荐）',
  '3 — Fastest (up to 3 platforms)': '3 — 最快（最多 3 个平台）',
  'Platforms in Parallel': '并行平台数',
  'How many different providers may run together (1–3). This is separate from each provider’s conversation concurrency.':
    '允许多少个不同平台同时运行（1–3）。这与每个平台的对话并发数独立设置。',
  'Minimum interval between starting detail reads for each provider ({0}s)':
    '同一平台启动下一次对话详情读取前的最小间隔（{0} 秒）',
  'Total limit across every enabled platform in this one run (1–200). It is a safety budget, not the number saved forever.':
    '这一次运行中所有已启用平台合计可处理的上限（1–200）。这是安全预算，不是永久保存数量。',
  Hourly: '每小时',
  'Every 6 Hours': '每 6 小时',
  Daily: '每天',
  Weekly: '每周',
  'Enable schedule for {0}': '启用 {0} 的定时任务',
  'Frequency for {0}': '{0} 的频率',
  'Max limit for {0}': '{0} 的最大限制',
  'Background Task Status': '后台任务状态',
  'Running Auto-Export...': '正在运行自动导出...',
  'Last started:': '上次开始：',
  'Last finished:': '上次完成：',
  'Exported:': '已导出：',
  'Failed:': '失败：',
  'Recovered by page fallback:': '页面兜底恢复：',
  'Sign-in required': '需要登录',
  'Ready — signed in': '已就绪 · 已登录',
  'Rate limited — retry later': '已限流 · 请稍后重试',
  'Check failed': '检查失败',
  'Provider rate limit reached': '已触发平台限流',
  'Conversation details unavailable': '对话详情不可用',
  'Conversation details incomplete': '对话详情不完整',
  'Page fallback unavailable': '页面兜底不可用',
  'Page fallback incomplete': '页面兜底内容不完整',
  'Export content could not be prepared': '导出内容无法准备',
  'Download request rejected': '下载请求被拒绝',
  'Download interrupted': '下载被中断',
  'Download did not complete in time': '下载未能及时完成',
  'Export history could not be saved': '导出历史无法保存',
  'Rate limited: {0}. New reads for these providers stopped; queued conversations remain eligible next run. Reduce conversation concurrency or increase the request delay before retrying.':
    '已触发限流：{0}。这些平台不会再启动新的读取；排队中的对话会保留到下次运行。重试前请降低对话并发数或增大请求延迟。',
  'Error:': '错误：',
  'No background exports completed yet.': '尚未完成后台导出。',
  'Trigger Run Now': '立即触发运行',
  'Clear Logs & History': '清除日志与历史',
  'Stopped by user. Completed files were kept; queued conversations will be eligible next run.':
    '用户已停止任务。已完成文件会保留；未开始的对话会在下次运行时继续可导出。',
  'Stop requested — finishing the current browser operation.':
    '已请求停止，正在结束当前浏览器操作。',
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
  'Downloaded!': '已下载！',
  'Format:': '格式：',
  Selected: '已选',
  'Detecting...': '正在检测...',
  'Extracting conversation content': '正在提取对话内容',
  User: '用户',
  System: '系统',
  'Conversation {0} is unavailable for preview': '对话 {0} 无法预览',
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
  'Export interval': '导出间隔',
  'Runs every {0} minutes for enabled platforms. You can override an individual platform below.':
    '已启用平台每 {0} 分钟按滚动周期导出一次；可在下方单独覆盖某个平台。',
  'Scheduled export interval (minutes)': '定时导出间隔（分钟）',
  min: '分钟',
  'Custom interval': '自定义间隔',
  'Interval (minutes)': '间隔（分钟）',
  'Runs on a rolling interval from the last completed run. Very short intervals can trigger provider rate limits.':
    '将从上次完成运行开始按滚动间隔执行。过短的间隔可能触发平台限流。',
  'Runs every {0} minutes, at or shortly after the interval is due.':
    '每 {0} 分钟执行一次，在间隔到期时或稍后执行。',
  'Custom interval for {0}': '{0} 的自定义间隔',
  Collapse: '收起',
  Expand: '展开',
  Output: '输出格式',
  'Saved to': '保存位置',
  'Scheduled exports are Markdown only — the background worker cannot render PDF. PDF remains available from manual Current Chat and Bulk Export.':
    '定时导出仅支持 Markdown：后台工作器无法渲染 PDF。PDF 仍可通过“当前聊天”和“批量导出”手动生成。',
  'Runs while Chrome and the extension are alive. The worker checks every 15 minutes, so a set time means at or shortly after it — never to the exact second.':
    '仅在 Chrome 和扩展保持运行时执行。工作器每 15 分钟检查一次，因此会在设定时间或稍后执行，无法精确到秒。',
  'Runs while Chrome and the extension are alive. Changing the interval above applies that rolling schedule to every enabled platform; individual platform settings can override it. A set time means at or shortly after it — never to the exact second.':
    '仅在 Chrome 和扩展保持运行时执行。修改上方间隔会把该滚动周期应用到所有已启用平台；下方可以单独覆盖某个平台。设定时间只保证在该时间或稍后执行，无法精确到秒。',
  'Time (local)': '时间（本地）',
  Day: '星期',
  'Runs at or shortly after {0}, local time.': '将在本地时间 {0} 或稍后执行。',
  'No time set — runs on a rolling interval from the last run.':
    '未设置时间：将从上次运行开始按滚动间隔执行。',
  'Local time for {0}': '{0} 的本地时间',
  'Weekday for {0}': '{0} 的星期',
  'Next run: {0}': '下次运行：{0}',
  'Due on the next background check': '将在下一次后台检查时运行',
  'Calculating next run…': '正在计算下次运行时间…',
  'Checked {0}': '检查于 {0}',
  'Not checked yet': '尚未检查',
  'Status reflects the last background check; it does not keep your provider credentials.':
    '状态反映最近一次后台检查；扩展不会保存平台凭据。'
} satisfies Partial<Record<MessageKey, string>>

/** Generated Markdown/PDF documents */
export const exportedDocument = {
  'Untitled Conversation': '未命名对话',
  Metadata: '元数据',
  Platform: '平台',
  Model: '模型',
  URL: 'URL',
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
  'image omitted': '图片已省略',
  'external image content is not embedded': '外部图片内容未嵌入',
  'image unavailable': '图片不可用',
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
  'Select at least one message to export': '请至少选择一条消息导出',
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
  'Recapture failed: {0}': '重新捕获失败：{0}',
  'Showing the previous capture from {0}.': '正在显示 {0} 的上一次捕获内容。',
  'This workspace handoff belongs to a different tab. Defaults were restored; please reselect conversations.':
    '此工作区同步数据属于其他标签页。已恢复默认设置，请重新选择对话。',
  'The workspace handoff expired or was already used. Defaults were restored; please reselect conversations.':
    '工作区同步数据已过期或已被使用。已恢复默认设置，请重新选择对话。',
  '{0} restored selection(s) are not in the refreshed list and were skipped.':
    '已恢复的选择中有 {0} 项不在刷新后的列表中，已跳过。',
  'Per-platform subfolders': '按平台子文件夹',
  'Browser default download folder': '浏览器默认下载文件夹',
  'Scope: {0} selected conversations · {1} · saved to {2}':
    '范围：{0} 个所选对话 · {1} · 保存至 {2}',
  'Workspace opened without your current selection: session storage is unavailable.':
    '打开工作区时未保留当前所选内容：会话存储不可用。',
  'Reading PDF': '阅读版 PDF',
  'Editable Markdown': '可编辑 Markdown',
  'Archive ZIP': '归档 ZIP',
  'Your current selection could not be carried over: session storage is unavailable. The workspace was not opened.':
    '无法保留当前所选内容：会话存储不可用，未打开工作区。',
  'Open workspace without selection': '打开不带所选内容的工作区'
} satisfies Partial<Record<MessageKey, string>>

/** Page snapshot and local recovery */
export const snapshot = {
  'Page snapshot': '页面快照',
  'Capture page snapshot': '捕获页面快照',
  'Capturing…': '捕获中…',
  'Save Markdown': '保存 Markdown',
  'Copy Markdown': '复制 Markdown',
  'Copying…': '复制中…',
  'Preview ↗': '预览 ↗',
  'Export PDF ↗': '导出 PDF ↗',
  Recapture: '重新捕获',
  'Local recovery': '本地恢复',
  'Protection on': '保护已开启',
  Paused: '已暂停',
  'Stop protection': '停止保护',
  'Open recovery page': '打开恢复页面',
  'Capture failed. Please retry.': '捕获失败，请重试。',
  'The page changed while capturing. Please retry.': '捕获期间页面已变化，请重试。',
  'Saved {0}': '已保存 {0}',
  'This chat could not be verified as complete, so a page snapshot was saved instead: {0}. It contains what the page has loaded.':
    '无法确认这段对话是否完整，已改为保存页面快照：{0}。内容为页面已加载的部分。',
  'A page snapshot could not be saved either: {0}': '页面快照也未能保存：{0}',
  'Copy failed': '复制失败',
  'You can still save what this page shows with “Capture page snapshot” below.':
    '你仍然可以用下方的“捕获页面快照”保存当前页面显示的内容。',
  'Copied Markdown!': '已复制 Markdown！',
  'Still generating': '仍在生成',
  'Generation stopped': '生成已停止',
  'Generation status unknown': '生成状态未知',
  'Captured: {0}': '捕获时间：{0}',
  'Last saved: {0}': '上次保存：{0}',
  'Save failed': '保存失败',
  'Save failed: {0}': '保存失败：{0}',
  'Preparing preview…': '正在准备预览…',
  'Working…': '处理中…',
  'Download Markdown': '下载 Markdown',
  'Download PDF': '下载 PDF',
  'Cancel download': '取消下载',
  'Delete temporary snapshot': '删除临时快照',
  'Download cancelled': '下载已取消',
  'Could not delete temporary snapshot': '无法删除临时快照',
  'Local recovery drafts': '本地恢复草稿',
  'No recovery drafts available.': '没有可用的恢复草稿。',
  'Loading recovery drafts…': '正在加载恢复草稿…',
  'Delete all drafts': '删除全部草稿',
  'Delete permanently': '永久删除',
  'Confirm deletion': '确认删除',
  'Untitled conversation': '未命名对话',
  'Captured {0}': '捕获于 {0}',
  'Last saved {0}': '上次保存于 {0}',
  'The answer was still generating at capture time.': '捕获时回答仍在生成。',
  'Generation status at capture time is unknown.': '捕获时的生成状态未知。',
  'Snapshot output could not be prepared under the current settings.': '当前设置无法准备快照输出。',
  'Page snapshot is unavailable for preview': '页面快照无法预览',
  'Recovery draft is missing or invalid': '恢复草稿丢失或无效',
  Delete: '删除',
  Cancel: '取消',
  'The source tab was closed before the capture finished. Please retry.':
    '捕获完成前源标签页已关闭，请重试。',
  'Open a supported conversation tab to capture a snapshot.': '打开受支持的对话标签页以捕获快照。',
  'Download cancelled. Nothing was saved.': '下载已取消，没有保存文件。',
  'Preview is unavailable right now.': '目前无法预览。',
  'Protection could not be enabled. Please retry.': '无法启用保护，请重试。',
  'Protection could not be stopped. Please retry.': '无法停止保护，请重试。',
  'Save the conversation content currently loaded and readable on this page. The full history is not verified.':
    '保存当前页面已加载且可读取的对话内容。完整历史记录未经验证。',
  'Scope: content observed on this page (DOM only)': '范围：此页面上观察到的内容（仅 DOM）',
  'The source tab was closed. This captured snapshot can still be exported.':
    '源标签页已关闭。仍可导出已捕获的快照。',
  'PDF opens in the preview page; keep that tab open until the download finishes.':
    'PDF 在预览页中打开；下载完成前请保持该标签页打开。',
  'Markdown and PDF only — no ZIP archives, raw provider data, or tool records. Output follows your current privacy settings.':
    '仅支持 Markdown 和 PDF；不含 ZIP、平台原始数据或工具记录。输出遵循当前隐私设置。',
  'Local protection is on for this conversation.': '此对话的本地保护已开启。',
  'Local protection is paused for this conversation.': '此对话的本地保护已暂停。',
  'Drafts can be viewed and cleared on the recovery page.': '可在恢复页面查看和清除草稿。',
  'Enable local protection for this conversation': '为此对话启用本地保护',
  'PDF export does not start automatically. Choose Download PDF below when you are ready.':
    'PDF 不会自动导出。准备好后请选择下方的“下载 PDF”。',
  'Copy and download are disabled. Adjust the output settings and reopen the preview to export this capture.':
    '复制和下载已禁用。调整输出设置并重新打开预览以导出此次捕获。',
  'Saved checkpoints contain only observed page content, not complete verified history. They cannot restore a conversation to its provider.':
    '已保存检查点仅包含页面上观察到的内容，不是经过验证的完整历史记录；无法将对话恢复到平台。',
  'Drafts stay only in this browser — retained for up to 7 days and limited to 4 MiB.':
    '草稿仅保存在此浏览器，最多保留 7 天，总量上限 4 MiB。',
  'Drafts stay only in this browser and are limited to 4 MiB in total.':
    '草稿仅保存在此浏览器，总量上限 4 MiB。',
  'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser, for 7 days unless you choose a longer time on the recovery page, up to 4 MiB in total. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.':
    '默认关闭，可自行开启。开启后，此对话的可见内容作为恢复草稿仅保存在此浏览器，默认保留 7 天（可在恢复页面改长），总量上限 4 MiB。不上传或同步；浏览器重启后保护不会自动恢复。',
  'Enable expanded local storage': '启用扩展本地存储',
  'Use default storage limits': '使用默认存储限额',
  'Expanded storage is on: no fixed draft byte limit. Browser and disk limits still apply; at most 20 drafts.':
    '扩展存储已开启：不设固定草稿字节上限，仍受浏览器和磁盘限制，最多 20 条草稿。',
  'Default storage: 1 MiB per draft, 4 MiB total, at most 20 drafts. Existing drafts are not evicted to make room.':
    '默认存储：每条 1 MiB、总量 4 MiB，最多 20 条。不会为腾出空间删除已有草稿。',
  'Expanded storage needs browser permission. It does not upload or sync drafts. Returning to default limits keeps existing drafts but may pause new saves.':
    '扩展存储需要浏览器权限，不会上传或同步草稿。恢复默认限额会保留已有草稿，但可能暂停后续保存。',
  'Storage permission was not granted. Existing drafts were retained.':
    '未获存储授权，已有草稿已保留。',
  'Storage setting could not be saved. Please retry.': '存储设置保存失败，请重试。',
  'Save Markdown directly': '直接保存 Markdown',
  'Direct Markdown saving does not use the 1 MiB temporary preview cache.':
    '直接保存 Markdown 不受 1 MiB 临时预览缓存限制。',
  'Markdown saved.': 'Markdown 已保存。',
  'Download failed or was cancelled. Please retry.': '下载失败或已取消，请重试。',
  'Local recovery is off by default and stays only in this browser. Default limits are 7 days and 4 MiB total. Change retention or enable expanded storage on the recovery page. Nothing is uploaded or synced; protection does not resume after a browser restart.':
    '本地恢复默认关闭，草稿仅保存在此浏览器。默认保留 7 天、总量 4 MiB，可在恢复页面修改保留时间或启用扩展存储。不上传或同步；浏览器重启后保护不会自行恢复。',
  'Keep drafts for': '草稿保留时间',
  '{0} days': '{0} 天',
  'Until I delete them': '直到我手动删除',
  'Retention could not be saved. Please retry.': '保留时间未能保存，请重试。',
  'Open fixed snapshot preview (copy / Markdown / PDF)':
    '打开固定快照预览（复制 / Markdown / PDF）',
  'Heuristic safe-share: {0} redactions; review for remaining sensitive information.':
    '启发式安全分享：已遮盖 {0} 处；请检查是否仍有敏感信息。',
  'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser — retained for up to 7 days and limited to 4 MiB. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.':
    '默认关闭，可自行开启。开启后，此对话的可见内容作为恢复草稿仅保存在此浏览器，最多保留 7 天，总量上限 4 MiB。不上传或同步；浏览器重启后保护不会自动恢复。',
  "Stopping protection does not delete saved drafts. Deleting a draft also stops that draft's protection, and protection does not resume by itself.":
    '停止保护不会删除已保存的草稿。删除草稿也会停止相应的保护，且不会自行恢复。',
  'Permanently delete all local recovery drafts? This cannot be undone. Any draft still under protection loses that protection and it does not resume by itself.':
    '永久删除所有本地恢复草稿？此操作无法撤销。仍受保护的草稿也会停止保护且不会自动恢复。',
  'Permanently delete this local recovery draft? This cannot be undone. If this draft is still protected, protection stops and does not resume by itself.':
    '永久删除此本地恢复草稿？此操作无法撤销。若仍受保护，保护会停止且不会自动恢复。',
  'Page snapshot · captured at {0}. Includes only conversation content loaded and readable on this page at capture time; complete history has not been verified. Unloaded messages and external attachment contents may be absent.':
    '页面快照 · 捕获于 {0}。仅包含捕获时此页面已加载且可读取的对话内容；完整历史记录未经验证。未加载的消息及外部附件内容可能缺失。',
  'External image content may be unavailable.': '外部图片内容可能无法显示。',
  'Recovery request failed. Please retry.': '恢复请求失败，请重试。',
  'Invalid recovery list': '恢复列表无效',
  'Recovery list unavailable': '恢复列表不可用',
  'Recovery draft unavailable': '恢复草稿不可用',
  'Preview could not be opened': '无法打开预览',
  'The recovery drafts could not be deleted. Saved content was retained; please retry.':
    '无法删除恢复草稿；已保留保存的内容，请重试。',
  'The recovery draft could not be deleted. Saved content was retained; please retry.':
    '无法删除恢复草稿；已保留保存的内容，请重试。'
} satisfies Partial<Record<MessageKey, string>>

/** Quick start, onboarding and popup main flow */
export const onboarding = {
  'Download ZIP': '下载 ZIP',
  'Capture without downloading': '只捕获，暂不下载',
  'Capture first to inspect or copy the page before saving. The main save button above captures and downloads in one step.':
    '先捕获，可在保存前检查或复制页面。上方主按钮会一步完成捕获和下载。',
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
  'Complete history could not be verified. This action saves only content loaded on this page as a labelled snapshot, not a complete archive.':
    '无法验证完整历史记录。此操作仅将页面已加载的内容保存为带标注的快照，而非完整归档。',
  'Preview page snapshot PDF': '预览页面快照 PDF',
  'Save page snapshot Markdown': '保存页面快照 Markdown',
  'The snapshot filename includes its capture time and is not added to complete-archive history.':
    '快照文件名包含捕获时间，且不会计入完整归档历史。',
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

/** Optional weekday and hour window for automatic scheduled exports */
export const scheduleWindow = {
  'Automatic export days & hours': '自动导出的日期与时段',
  'Device local time zone: {0}': '设备本地时区：{0}',
  'Limit to selected weekdays': '仅在选定的星期运行',
  'Weekdays (Mon–Fri)': '工作日（周一至周五）',
  'Weekdays means Monday–Friday; public holidays are not excluded.':
    '工作日指周一至周五，不自动排除法定节假日。',
  'Limit to a daily time window': '仅在每天的指定时段运行',
  'Window start (inclusive)': '开始时间（包含）',
  'No weekdays selected — automatic exports are paused.': '未选择任何星期，自动导出已暂停。',
  'Choose valid, different start and end times — automatic exports are paused.':
    '请选择有效且不同的开始与结束时间，自动导出已暂停。',
  'An overnight window belongs to its starting weekday. After the window closes, no new provider requests start; downloads already started can finish. Run now bypasses these restrictions.':
    '跨午夜时段归属开始的那一天。时段结束后不再发起新的平台请求，已开始的下载可继续完成。“立即执行”不受这些限制。',
  'Runs immediately, bypassing the next-due check and allowed days/hours':
    '立即执行，跳过到期检查以及日期与时段限制',
  'No automatic run: check weekdays, window and platform time.':
    '无可用自动运行时间，请检查星期、时段和平台时间设置。',
  'Allowed window ended. New provider requests stopped and this run was not recorded as finished; completed files were kept and queued work stays eligible next time.':
    '允许运行的时段已结束。已停止发起新的平台请求，本次运行未记为完成；已完成的文件已保留，排队任务可在下次继续。',
  'With days/hours restrictions, the browser checks once per minute. Platform export frequencies stay unchanged.':
    '启用日期或时段限制后，浏览器每分钟检查一次。各平台的导出频率保持不变。',
  'Window end (inclusive minute)': '结束时间（包含整分钟）',
  'Interval schedules follow window start + N × interval, not save time or last run. Only the latest due slot runs after a late wake. Explicit daily/weekly times take priority.':
    '间隔排班按“开始时间 + N × 间隔”运行，不从保存时间或上次运行时间重新计时。唤醒较晚时只运行最近一个到期轮次。每天/每周明确设置的时刻优先。',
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
