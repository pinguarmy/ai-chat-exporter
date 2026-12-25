import type { MessageKey } from './en'

// Partial locale: keys without an entry here fall back to English (see ../index.ts).

/** Export options, diagnostics, share copy, ZIP package and bulk-selection rules */
export const exportOptions = {
  'Saves as {0}': '{0}(으)로 저장',
  'Some external files are only linked, and links can expire.':
    '일부 외부 파일은 링크만 저장되며, 링크는 만료될 수 있습니다.',
  'Keep this popup open until the export finishes.':
    '내보내기가 끝날 때까지 이 팝업을 열어 두세요.',
  'Interactive HTML': '대화형 HTML',
  'Thinking process': '사고 과정',
  'Search and tools': '검색 및 도구',
  'Searched: {0}': '검색: {0}',
  'Web search': '웹 검색',
  '{0} results': '결과 {0}개',
  'Opened page': '열어 본 페이지',
  Tool: '도구',
  'Include thinking process': '사고 과정 포함',
  'Adds the thinking the provider shows for each answer. HTML files keep it folded.':
    '각 답변에 대해 서비스가 표시하는 사고 내용을 추가합니다. HTML 파일에서는 접혀 있습니다.',
  'Include search details': '검색 과정 포함',
  'Adds what the assistant searched for, the pages it found or opened, and the code it ran.':
    'AI가 검색한 내용, 찾거나 연 페이지, 실행한 코드를 추가합니다.',
  HTML: 'HTML',
  'HTML (.html)': 'HTML (.html)',
  'Export as HTML': 'HTML로 내보내기',
  'Download HTML': 'HTML 다운로드',
  'Web page with working charts and buttons': '차트와 버튼이 작동하는 웹 페이지',
  Contents: '목차',
  Copied: '복사됨',
  'Source code': '소스 코드',
  Interactive: '인터랙티브',
  'Open full size': '전체 화면으로 열기',
  Close: '닫기',
  Print: '인쇄',
  'Switch theme': '테마 전환',
  'Back to top': '맨 위로',
  'Saved offline copy. Sending or loading more data is not possible here.':
    '오프라인 사본입니다. 여기서는 데이터를 보내거나 더 불러올 수 없습니다.',
  'Save what this page shows': '이 페이지에 표시된 내용 저장',
  'Saved as an unverified copy: only what the page has loaded, possibly incomplete, and not added to export history.':
    '검증되지 않은 사본으로 저장합니다: 페이지에 로드된 내용만 포함되어 불완전할 수 있으며 내보내기 기록에 추가되지 않습니다.',
  'This chat could not be verified as complete.': '이 채팅이 완전한지 확인할 수 없습니다.',
  'Save unverified copy': '검증되지 않은 사본 저장',
  'Nothing readable was found on this page.': '이 페이지에서 읽을 수 있는 내용을 찾지 못했습니다.',
  'Unverified copy: contains only what the page had loaded. The provider could not confirm that this conversation is complete.':
    '검증되지 않은 사본: 당시 페이지에 로드된 내용만 포함합니다. 제공자가 이 대화가 완전한지 확인하지 못했습니다.',
  'Export diagnostics': '내보내기 진단',
  unresolved_references: '해결되지 않은 참조',
  duplicate_message_ids: '중복 메시지 ID',
  tool_calls_without_observed_result: '결과가 확인되지 않은 도구 호출',
  'Failed: {0}': '실패: {0}',
  Waiting: '대기 중',
  '{0} is limiting requests. Resuming automatically in {1}. Completed files are kept.':
    '{0}에서 요청을 제한하고 있습니다. {1} 후 자동으로 다시 시작합니다. 완료된 파일은 유지됩니다.',
  '{0} is limiting requests. Resume remaining to continue. Completed files are kept.':
    '{0}에서 요청을 제한하고 있습니다. 나머지를 다시 시작하여 계속할 수 있습니다. 완료된 파일은 유지됩니다.',
  'Conversation ID': '대화 ID',
  'Resume remaining': '남은 항목 계속',
  Interrupted: '중단됨',
  Finished: '종료됨',
  Running: '실행 중',
  'Background export': '백그라운드 내보내기',
  'Redacts common credentials. Review private content before sharing.':
    '패키징 전 일반적인 비밀번호, API 키, 토큰을 자동으로 가립니다. 공유하기 전에 민감한 개인 정보를 수동으로 다시 확인하세요.',
  'Create share copy': '공유 가능한 마스킹 사본 생성',
  'Tool arguments and results may contain private data. Only provider-exposed events are available.':
    '대화 중 AI가 호출한 도구(검색, 코드 실행 등)를 기록합니다. 참고: 도구 인수 및 결과에 개인 정보가 포함될 수 있습니다.',
  'Include tool trace': '도구 기록 포함',
  'Include raw provider data': '플랫폼 원시 데이터 포함',
  'Packs the original platform response (gzip) into the archive for long-term preservation or re-parsing. Larger file; stays only in your download.':
    '플랫폼의 원본 응답을 gzip으로 압축해 아카이브에 포함하여 장기 보관하거나 다시 분석할 수 있습니다. 파일이 커지며 다운로드 위치에만 저장됩니다.',
  'Progress drafts merged': '병합된 진행 중 초안',
  'Archive bundle': '패키지 다운로드(ZIP)',
  'Save as defaults': '기본값으로 저장',
  'Reset to defaults': '기본값 복원',
  'Selected {0} · Will export {1} · Skip {2}': '선택 {0} · 내보낼 항목 {1} · 제외 {2}',
  'Quick selection': '빠른 선택',
  'Up to {0}': '최대 {0}개',
  'Skip archived': '보관된 대화 제외'
} satisfies Partial<Record<MessageKey, string>>

/** Popup */
export const popup = {
  'Skips chats that you already exported, unless they were active since. Turn this off to export them again.':
    '이미 내보낸 채팅은 건너뜁니다(이후 활동이 있었던 채팅 제외). 다시 내보내려면 끄세요.',
  '{0} is limiting requests. Resuming automatically in {1}':
    '{0}에서 요청을 제한하고 있습니다. {1} 후 자동으로 재개합니다',
  '{0} is limiting requests. The export will resume automatically.':
    '{0}에서 요청을 제한하고 있습니다. 내보내기가 자동으로 재개됩니다.',
  '{0} is still limiting requests. Export paused; use Retry failed after {1}.':
    "{0}에서 계속 요청을 제한하고 있습니다. 내보내기를 일시 중지했습니다. {1} 이후에 '실패 항목 다시 시도'를 사용하세요.",
  'The provider': '제공업체',
  'Several conversations failed in a row. Export paused; check the provider page, then use Retry failed.':
    '여러 대화가 연속으로 실패했습니다. 내보내기를 일시 중지했습니다. 제공업체 페이지를 확인한 뒤 “실패 항목 다시 시도”를 사용하세요.',
  'AI Chat Exporter': 'AI 채팅 내보내기',
  'Open Settings': '설정 열기',
  'Toggle Theme': '테마 전환',
  'Current Chat': '현재 채팅',
  'Bulk Export': '일괄 내보내기',
  'Open the AI Mode history panel, then refresh the list.':
    'AI 모드 기록 패널을 연 다음 목록을 새로고침하세요.',
  'AI Mode chats are read one after another inside this tab and saved as unverified copies. Keep this popup and the tab open until the export finishes.':
    'AI 모드 채팅은 이 탭 안에서 하나씩 읽혀 확인되지 않은 사본으로 저장됩니다. 내보내기가 끝날 때까지 이 팝업과 탭을 열어 두세요.',
  'These are the chats Google lists in your AI Mode history. Google does not say whether older ones exist.':
    'Google이 AI 모드 기록에 표시하는 채팅입니다. 더 오래된 채팅이 있는지는 Google이 알려 주지 않습니다.',
  'No Chat Detected': '채팅이 감지되지 않음',
  '{0} messages': '메시지 {0}개',
  Unknown: '알 수 없음',
  'Advanced Export Options': '고급 내보내기 옵션',
  'Conversation Details': '대화 세부 정보',
  'Show platform, model, date, and a link to the original chat under the title':
    '제목 아래에 플랫폼, 모델, 날짜, 원본 채팅 링크 표시',
  'Technical Details': '기술 세부 정보',
  'Add transcript source, verification, and timestamp coverage for archiving':
    '보관용으로 대화 출처, 검증 상태, 타임스탬프 범위 추가',
  'Open original chat': '원본 채팅 열기',
  'Include Code Blocks': '코드 블록 포함',
  'Include Images': '이미지 포함',
  'Include Uploaded Files': '업로드한 파일 포함',
  'Preserve references to files you uploaded to chat': '채팅에 업로드한 파일의 참조 유지',
  'Source References': '인용 출처',
  'Control citation titles and private connector links':
    'AI 답변에서 인용한 웹페이지 및 파일입니다. 내보낼 링크 정보 수준을 설정합니다.',
  'Do not export references': '인용 내보내지 않음',
  'Titles only': '제목만',
  'Public links (recommended)': '공개 링크 (권장)',
  'All sanitized links': '모든 링크 (마스킹됨)',
  'Verified source': '확인된 소스',
  'Export Content': '내보낼 콘텐츠',
  PDF: 'PDF',
  'PDF Appearance': 'PDF 모양',
  'Minimal centered (recommended)': '간결한 가운데 정렬 (권장)',
  'Classic conversation cards': '기존 대화 카드',
  'Searchable Text': '검색 가능한 텍스트',
  'Assistant Label': '어시스턴트 표시 이름',
  'Message Timestamps': '메시지 시간',
  'Auto (provider/model)': '자동 (플랫폼/모델)',
  'Export Artifacts': '산출물 내보내기',
  'Isolate code artifacts and documents': '코드 산출물과 문서를 별도로 출력',
  Refresh: '새로고침',
  'conversations found': '개의 대화',
  selected: '선택됨',
  'Search by title...': '제목으로 검색...',
  'Clear search': '검색 지우기',
  'Select all visible': '보이는 항목 모두 선택',
  'Deselect visible': '보이는 항목 선택 해제',
  'Select all visible conversations': '보이는 모든 대화 선택'
} satisfies Partial<Record<MessageKey, string>>

/** Format selector and buttons */
export const formatSelector = {
  'PDF Document': 'PDF 문서',
  Download: '다운로드',
  Export: '내보내기',
  Copy: '복사',
  'Export as PDF': 'PDF로 내보내기',
  'Export as Markdown': 'Markdown으로 내보내기',
  'Export as ZIP archive': 'ZIP 아카이브로 내보내기',
  'Exporting...': '내보내는 중...',
  'Export Successful': '내보내기 성공'
} satisfies Partial<Record<MessageKey, string>>

/** Options page */
export const options = {
  'Extension Settings': '확장 프로그램 설정',
  'General & Appearance': '일반 및 모양',
  'Default Format': '기본 형식',
  'UI Theme': 'UI 테마',
  'Light Mode': '라이트 모드',
  'Dark Mode': '다크 모드',
  English: '영어',
  简体中文: '중국어 간체',
  繁體中文: '중국어 번체',
  'Export Content Configuration': '내보내기 콘텐츠',
  'Filename Pattern': '파일 이름 패턴',
  Filename: '파일 이름',
  'Preview: {0}': '미리 보기: {0}',
  'Edit Pattern': '패턴 편집',
  Variables: '변수',
  Reset: '초기화',
  'Edit filename pattern': '파일 이름 패턴 편집',
  'Close filename editor': '파일 이름 편집기 닫기',
  'Insert {0}': '{0} 삽입',
  Preview: '미리 보기',
  'Download Folder Strategy': '다운로드 폴더',
  'Default Downloads Folder': '기본 다운로드 폴더',
  'Organize By Platform': '플랫폼별로 정리',
  'Use Custom Subfolder': '사용자 지정 하위 폴더 사용',
  'Custom Subfolder Name': '하위 폴더 이름',
  'Exports will be placed inside: Downloads/[folder name]': '저장 위치: Downloads/[폴더 이름]',
  'Where files can go': '저장 가능한 위치',
  'Choose Downloads root, a platform subfolder, or your own Downloads subfolder. Browser extensions cannot write directly to an arbitrary absolute path.':
    '다운로드 폴더의 최상위 위치, 플랫폼별 하위 폴더 또는 직접 지정한 하위 폴더를 선택하세요. 브라우저 확장 프로그램은 임의의 절대 경로에 직접 저장할 수 없습니다.',
  'Open Downloads Folder': '다운로드 폴더 열기',
  'Ask where to save interactive exports': '대화형 내보내기 시 저장 위치 묻기',
  'Opens the browser Save As chooser so you can select any local folder. This prompts once per file and is not used by scheduled export.':
    '브라우저의 다른 이름으로 저장 창에서 로컬 폴더를 선택합니다. 파일마다 확인하며 예약 내보내기에는 적용되지 않습니다.',
  'Write your own pattern or insert variables. {date} is the first day of this conversation; {end_date} is the export day.':
    '패턴을 직접 입력하거나 변수를 삽입하세요. {date}는 대화 시작일이고 {end_date}는 내보내는 날짜입니다.',
  '{last_message_datetime} uses device-local time with an offset (for example +0900 for JST). Missing times show unknown. This is the latest exported-message timestamp, not export time or a guarantee of the last content edit.':
    '{last_message_datetime}은 기기의 현지 시간과 시간대 오프셋(예: JST는 +0900)을 사용합니다. 시간이 없으면 unknown으로 표시합니다. 내보낸 메시지의 가장 최근 타임스탬프이며, 내보내기 시간이나 마지막 내용 수정 시간을 보장하지 않습니다.',
  'Last visible message date (local)': '마지막 표시 메시지 날짜(현지 시간)',
  'Last visible message date & time (local, with offset)':
    '마지막 표시 메시지 날짜 및 시간(현지 시간, 오프셋 포함)',
  'Conversation Date (start)': '대화 날짜(시작)',
  'Conversation Date & Time (start)': '대화 날짜 및 시간(시작)',
  'Export Date (YYYY-MM-DD)': '내보내기 날짜(YYYY-MM-DD)',
  'Conversation Date (start, alias)': '대화 날짜(시작, 별칭)',
  'Conversation Date & Time (start, alias)': '대화 날짜 및 시간(시작, 별칭)',
  'Conversation Title': '대화 제목',
  'Number (for bulk)': '번호(일괄 내보내기용)',
  'Message Count': '메시지 수',
  'Runs while the browser and the extension are running, at or shortly after each interval.':
    '브라우저와 확장 프로그램이 실행 중일 때만, 각 간격이 되었을 때 또는 그 직후에 실행됩니다.',
  'Runs immediately, ignoring the interval and any rate-limit pause.':
    '간격과 속도 제한 일시 중지를 무시하고 즉시 실행합니다.',
  'Overwrite same-name scheduled files': '같은 이름의 예약 내보내기 파일 덮어쓰기',
  'Replaces an existing file only when the full download path matches. Use {platform}-{full_id} for one stable file per chat. Old differently named files are not removed. Manual exports are unchanged.':
    '전체 다운로드 경로가 같을 때만 기존 파일을 덮어씁니다. {platform}-{full_id}로 대화별 고정 이름을 사용할 수 있습니다. 이름이 다른 기존 파일은 삭제하지 않으며 수동 내보내기는 변경하지 않습니다.',
  'Conversation ID (full)': '전체 대화 ID',
  'Scheduled Auto-Export': '예약 자동 내보내기',
  'Silently export new chats automatically from platforms when extension is running in background. Files are saved in Markdown.':
    '확장 프로그램이 백그라운드에서 실행되는 동안 새 채팅을 자동으로 Markdown으로 저장합니다.',
  'Enable Scheduled Export': '예약 내보내기 사용',
  'Enables automated background scans and continuous backup':
    '자동 백그라운드 검사와 지속적인 백업을 사용합니다',
  'Request Rate Limit Delay': '요청 제한 대기 시간',
  Frequency: '빈도',
  'Per-platform max': '플랫폼별 최대값',
  'Background Task Status': '백그라운드 작업 상태',
  'Trigger Run Now': '지금 실행',
  'Clear Logs & History': '로그 및 기록 지우기',
  About: '확장 프로그램 정보',
  'Settings saved successfully!': '설정을 저장했습니다!',
  'Settings could not be saved.': '설정을 저장하지 못했습니다.',
  'Settings could not be saved. Please retry.': '설정을 저장하지 못했습니다. 다시 시도하세요.'
} satisfies Partial<Record<MessageKey, string>>

/** Preview page */
export const preview = {
  'Format:': '형식:',
  Selected: '선택됨',
  'View GitHub Repository': 'GitHub 저장소 열기',
  'Select all conversations': '모든 대화 선택',
  'Select all': '모두 선택',
  'Deselect all': '모두 선택 해제',
  'Conversation library': '대화 목록',
  Schedule: '일정',
  On: '켜짐',
  Off: '꺼짐',
  min: '분',
  Collapse: '접기',
  Expand: '펼치기',
  'Saved to': '저장 위치',
  Day: '요일'
} satisfies Partial<Record<MessageKey, string>>

/** Generated Markdown/PDF documents */
export const exportedDocument = {
  Language: '언어',
  Platform: '플랫폼',
  'Image unavailable': '이미지를 사용할 수 없음',
  'Image attachment': '이미지 첨부',
  'image unavailable': '이미지를 사용할 수 없음',
  'included in PDF and ZIP exports': 'PDF 및 ZIP 내보내기에 포함됨',
  'image could not be downloaded': '이미지를 다운로드할 수 없음'
} satisfies Partial<Record<MessageKey, string>>

/** Selection export and fidelity warnings */
export const exportScope = {
  'Heuristic credential redaction only. Review names, private content and unrecognized secrets before sharing.':
    '일반적인 인증 정보만 추정하여 가립니다. 공유 전에 이름, 비공개 내용과 감지되지 않은 비밀 정보를 확인하세요.',
  'Export scope': '내보내기 범위',
  'All messages': '모든 메시지',
  'Select messages': '메시지 선택',
  'Last answer': '마지막 답변',
  '{0} of {1} selected': '{0}/{1}개 선택됨',
  'Select message {0}': '메시지 {0} 선택',
  'Partial export: only the selected messages are included. This is not a complete archive.':
    '부분 내보내기: 선택한 메시지만 포함되며 전체 아카이브가 아닙니다.',
  'Partial export: {0} of {1} messages. This is not a complete conversation archive.':
    '부분 내보내기: 전체 {1}개 중 {0}개 메시지. 완전한 대화 아카이브가 아닙니다.',
  'Archive bundles are unavailable for partial exports; download uses Markdown.':
    '부분 내보내기에는 아카이브 번들을 사용할 수 없으며 Markdown으로 다운로드됩니다.',
  'No assistant answer is available to export.': '내보낼 어시스턴트 답변이 없습니다.',
  'Select at least one message to copy or download.':
    '복사하거나 다운로드할 메시지를 하나 이상 선택하세요.',
  'What this export includes': '이 내보내기에 포함된 내용',
  '{0} messages · {1} source references · {2} attachment labels · {3} artifact bodies':
    '메시지 {0}개 · 출처 참조 {1}개 · 첨부 라벨 {2}개 · 아티팩트 본문 {3}개',
  '{0} artifacts have no captured body. Only their available labels or links are included.':
    '아티팩트 {0}개의 본문이 캡처되지 않았습니다. 사용 가능한 라벨 또는 링크만 포함됩니다.',
  '{0} images have no available URL. Their labels remain in the export.':
    '이미지 {0}개의 URL을 사용할 수 없습니다. 라벨은 내보내기에 유지됩니다.'
} satisfies Partial<Record<MessageKey, string>>

/** Export results, workspace handoff and preset copy */
export const exportFlow = {
  'Exported: {0}': '내보내기 완료: {0}',
  'Open download folder': '다운로드 폴더 열기',
  'Could not open the download folder.': '다운로드 폴더를 열 수 없습니다.',
  Cancelled: '취소됨',
  'Reading PDF': '열람용 PDF',
  'Editable Markdown': '편집 가능한 Markdown',
  'Archive ZIP': '아카이브 ZIP'
} satisfies Partial<Record<MessageKey, string>>

/** Preview and download actions */
export const snapshot = {
  'Copy Markdown': 'Markdown 복사',
  'Copy failed': '복사 실패',
  'Download Markdown': 'Markdown 다운로드',
  'Download PDF': 'PDF 다운로드',
  'Cancel download': '다운로드 취소',
  'Download cancelled': '다운로드가 취소되었습니다',
  Delete: '삭제',
  Cancel: '취소',
  'Preview is unavailable right now.': '지금 미리보기를 사용할 수 없습니다.'
} satisfies Partial<Record<MessageKey, string>>

/** Quick start, onboarding and popup main flow */
export const onboarding = {
  'Download ZIP': 'ZIP 다운로드',
  'Open a conversation on a supported site, then click the extension icon again.':
    '지원되는 사이트에서 대화를 연 다음 확장 프로그램 아이콘을 다시 클릭하세요.',
  'Preview & select messages': '미리보기 및 메시지 선택',
  'Saved to: {0}': '저장 위치: {0}',
  'Share copy is on. Common credentials are hidden, but review private content before sharing.':
    '공유 사본이 켜져 있습니다. 일반적인 인증 정보는 가려지지만 공유 전에 비공개 내용을 확인하세요.',
  'Source structure is verified, not authenticity or all external resources.':
    '소스 구조는 확인되었지만 진위나 모든 외부 리소스가 보장되지는 않습니다.'
} satisfies Partial<Record<MessageKey, string>>

/** Provider error messages */
export const providerErrors = {
  'No conversation open': '열린 대화가 없습니다',
  'Open a conversation for current-chat export, or use Bulk Export to load account history.':
    '현재 대화를 내보내려면 대화를 여세요. 일괄 내보내기로 계정 기록을 불러올 수도 있습니다.',
  '{0} could not verify the complete conversation. Reload the provider page and retry.':
    '{0} 대화의 완전성을 확인하지 못했습니다. 사이트를 새로고침한 후 다시 시도하세요.',
  'Sign in to the provider, then refresh the conversation list.':
    '해당 사이트에 로그인한 후 대화 목록을 새로고침하세요.',
  'History loading timed out. Showing only visible sidebar conversations; refresh to retry.':
    '기록 로딩 시간이 초과되었습니다. 사이드바에 보이는 대화만 표시되며 전체 기록이 아닙니다. 새로고침하세요.',
  'History could not be loaded. Reload the provider page and refresh the list.':
    '대화 기록을 불러오지 못했습니다. 사이트를 새로고침한 후 목록을 갱신하세요.',
  'Provider read timed out. Refresh to retry.':
    '사이트 읽기 시간이 초과되었습니다. 새로고침하세요.',
  'The operation failed. Reload the provider page and retry.':
    '작업에 실패했습니다. 사이트를 새로고침한 후 다시 시도하세요.'
} satisfies Partial<Record<MessageKey, string>>

/** Scheduled export */
export const scheduleWindow = {
  'Rate limited. Resumes automatically after {0}.':
    '요청 제한 중입니다. {0} 이후 자동으로 재개됩니다.'
} satisfies Partial<Record<MessageKey, string>>

export const ko: Partial<Record<MessageKey, string>> = {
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
}
