import type { MessageKey } from './en'

// Partial locale: keys without an entry here fall back to English (see ../index.ts).

/** Export options, diagnostics, share copy, ZIP package and bulk-selection rules */
export const exportOptions = {
  'Keep this popup open until the export finishes.':
    'Lassen Sie dieses Popup geöffnet, bis der Export abgeschlossen ist.',
  'Interactive HTML': 'Interaktives HTML',
  'Thinking process': 'Denkprozess',
  'Search and tools': 'Suche und Tools',
  'Searched: {0}': 'Gesucht: {0}',
  'Web search': 'Websuche',
  '{0} results': '{0} Ergebnisse',
  'Opened page': 'Geöffnete Seite',
  Tool: 'Tool',
  'Include thinking process': 'Denkprozess einschließen',
  'Adds the thinking the provider shows for each answer. HTML files keep it folded.':
    'Fügt das Denken hinzu, das der Anbieter zu jeder Antwort anzeigt. In HTML-Dateien ist es eingeklappt.',
  'Include search details': 'Suchdetails einschließen',
  'Adds what the assistant searched for, the pages it found or opened, and the code it ran.':
    'Fügt hinzu, wonach der Assistent gesucht hat, welche Seiten er gefunden oder geöffnet und welchen Code er ausgeführt hat.',
  HTML: 'HTML',
  'HTML (.html)': 'HTML (.html)',
  'Export as HTML': 'Als HTML exportieren',
  'Download HTML': 'HTML herunterladen',
  'Web page with working charts and buttons':
    'Webseite mit funktionierenden Diagrammen und Schaltflächen',
  'HTML for reading in a browser, with working charts, buttons and canvases.':
    'HTML zum Lesen im Browser, mit funktionierenden Diagrammen, Schaltflächen und Canvas-Inhalten.',
  Contents: 'Inhalt',
  Copied: 'Kopiert',
  'Source code': 'Quellcode',
  Interactive: 'Interaktiv',
  'Open full size': 'In voller Größe öffnen',
  Close: 'Schließen',
  Print: 'Drucken',
  'Switch theme': 'Design wechseln',
  'Back to top': 'Nach oben',
  'Saved offline copy. Sending or loading more data is not possible here.':
    'Offline-Kopie. Hier können keine Daten gesendet oder nachgeladen werden.',
  'Save what this page shows': 'Angezeigten Seiteninhalt speichern',
  'Saved as an unverified copy: only what the page has loaded, possibly incomplete, and not added to export history.':
    'Wird als unbestätigte Kopie gespeichert: nur der geladene Seiteninhalt, möglicherweise unvollständig, und nicht im Exportverlauf vermerkt.',
  'This chat could not be verified as complete.':
    'Dieser Chat konnte nicht als vollständig bestätigt werden.',
  'Save unverified copy': 'Unbestätigte Kopie speichern',
  'Nothing readable was found on this page.':
    'Auf dieser Seite wurde kein lesbarer Inhalt gefunden.',
  'Unverified copy: contains only what the page had loaded. The provider could not confirm that this conversation is complete.':
    'Unbestätigte Kopie: enthält nur den zu diesem Zeitpunkt geladenen Seiteninhalt. Der Anbieter konnte nicht bestätigen, dass diese Unterhaltung vollständig ist.',
  'Export diagnostics': 'Exportdiagnose',
  unresolved_references: 'Nicht aufgelöste Quellen',
  duplicate_message_ids: 'Doppelte Nachrichten-IDs',
  tool_calls_without_observed_result: 'Werkzeugaufrufe ohne beobachtetes Ergebnis',
  'Failed: {0}': 'Fehlgeschlagen: {0}',
  Waiting: 'Wartet',
  '{0} is limiting requests. Resuming automatically in {1}. Completed files are kept.':
    '{0} begrenzt die Anfragen. Wird automatisch in {1} fortgesetzt. Fertige Dateien bleiben erhalten.',
  '{0} is limiting requests. Resume remaining to continue. Completed files are kept.':
    '{0} begrenzt die Anfragen. Mit „Verbleibende fortsetzen“ geht es weiter. Fertige Dateien bleiben erhalten.',
  'Conversation ID': 'Gesprächs-ID',
  'Resume remaining': 'Rest fortsetzen',
  Interrupted: 'Unterbrochen',
  Finished: 'Beendet',
  Running: 'Läuft',
  'Background export': 'Hintergrundexport',
  'Redacts common credentials. Review private content before sharing.':
    'Verdeckt gängige Passwörter, Schlüssel und Tokens vor dem Packen automatisch. Vor dem Teilen bitte nochmals manuell auf private Daten prüfen.',
  'Create share copy': 'Teilbare bereinigte Kopie erstellen',
  'Tool arguments and results may contain private data. Only provider-exposed events are available.':
    'Protokolliert die von der KI verwendeten Werkzeuge (z. B. Suche, Codeausführung). Hinweis: Werkzeugparameter und -ergebnisse können private Daten enthalten.',
  'Include tool trace': 'Werkzeugaufzeichnungen einbeziehen',
  'Include raw provider data': 'Rohdaten der Plattform einschließen',
  'Packs the original platform response (gzip) into the archive for long-term preservation or re-parsing. Larger file; stays only in your download.':
    'Packt die Originalantwort der Plattform (gzip) zur Langzeitarchivierung oder erneuten Analyse ins Archiv. Größere Datei; bleibt nur in deinem Download.',
  'Progress drafts merged': 'Zusammengeführte Fortschrittsentwürfe',
  'Includes Markdown, hashes, inline artifacts and downloadable ChatGPT images. Other external attachments are not downloaded.':
    'Enthält Markdown, Hashes, eingebettete Artefakte und herunterladbare ChatGPT-Bilder. Andere externe Anhänge werden nicht heruntergeladen.',
  'Download ZIP with manifest': 'ZIP-Paketdatei herunterladen',
  'Archive bundle': 'Paket-Download (ZIP)',
  'When enabled, downloads a .zip containing Markdown, a manifest of references, and checksums. When disabled, downloads a single .md file.':
    'Wenn aktiviert, wird eine .zip-Datei mit Markdown, Referenzmanifest und Prüfsummen heruntergeladen. Wenn deaktiviert, wird eine einzelne .md-Datei heruntergeladen.',
  'Changes here apply to this session. Save explicitly to change defaults.':
    'Änderungen gelten für diese Sitzung. Standardwerte nur durch Speichern ändern.',
  'Save as defaults': 'Als Standard speichern',
  'Reset to defaults': 'Standardwerte laden',
  'Selected {0} · Will export {1} · Skip {2}': 'Ausgewählt {0} · Export {1} · Übersprungen {2}',
  'Quick selection': 'Schnellauswahl',
  'Up to {0}': 'Bis zu {0}',
  'Skip archived': 'Archivierte überspringen',
  'Apply these rules to select conversations. Manual selections can exceed this limit.':
    'Regeln zum Auswählen anwenden. Manuelle Auswahl kann das Limit überschreiten.'
} satisfies Partial<Record<MessageKey, string>>

/** Popup */
export const popup = {
  '{0} is limiting requests. Resuming automatically in {1}':
    '{0} begrenzt gerade die Anfragen. Fortsetzung automatisch in {1}',
  '{0} is limiting requests. The export will resume automatically.':
    '{0} begrenzt gerade die Anfragen. Der Export wird automatisch fortgesetzt.',
  '{0} is still limiting requests. Export paused; use Retry failed after {1}.':
    '{0} begrenzt weiterhin die Anfragen. Export pausiert; „Fehlgeschlagene erneut versuchen“ nach {1} verwenden.',
  'The provider': 'Der Anbieter',
  'Several conversations failed in a row. Export paused; check the provider page, then use Retry failed.':
    'Mehrere Gespräche sind nacheinander fehlgeschlagen. Export pausiert; Anbieterseite prüfen und dann „Fehlgeschlagene wiederholen“ verwenden.',
  'AI Chat Exporter': 'KI-Chat-Exporter',
  'Open Settings': 'Einstellungen öffnen',
  'Toggle Theme': 'Darstellung wechseln',
  'Current Chat': 'Aktueller Chat',
  'Bulk Export': 'Sammel-Export',
  'No Chat Detected': 'Kein Chat erkannt',
  '{0} messages': '{0} Nachrichten',
  Unknown: 'Unbekannt',
  'Quick Export': 'Schnellexport',
  'Advanced Export Options': 'Erweiterte Exportoptionen',
  'Conversation Details': 'Gesprächsdetails',
  'Show platform, model, date, and a link to the original chat under the title':
    'Plattform, Modell, Datum und einen Link zum ursprünglichen Chat unter dem Titel anzeigen',
  'Add the number of messages to the details line':
    'Anzahl der Nachrichten in der Detailzeile anzeigen',
  'Technical Details': 'Technische Details',
  'Add transcript source, verification, and timestamp coverage for archiving':
    'Quelle, Verifizierung und Zeitstempelabdeckung für die Archivierung hinzufügen',
  'Open original chat': 'Ursprünglichen Chat öffnen',
  'Include Code Blocks': 'Codeblöcke einbeziehen',
  'Export code blocks in messages': 'Codeblöcke aus Nachrichten exportieren',
  'Include Images': 'Bilder einbeziehen',
  'Export images embedded in conversations': 'In Gespräche eingebettete Bilder exportieren',
  'Include Uploaded Files': 'Hochgeladene Dateien einbeziehen',
  'Preserve references to files you uploaded to chat':
    'Verweise auf Dateien beibehalten, die du im Chat hochgeladen hast',
  'Source References': 'Quellenverweise',
  'Control citation titles and private connector links':
    'Von der KI in Antworten zitierte Webseiten und Dateien. Steuert, wie viele Linkinformationen exportiert werden.',
  'Do not export references': 'Referenzen nicht exportieren',
  'Titles only (recommended)': 'Nur Titel (empfohlen)',
  'Public links': 'Öffentliche Links beibehalten',
  'All sanitized links': 'Alle bereinigten Links',
  'Verified source': 'Geprüfte Quelle',
  'Export Content': 'Exportinhalt',
  PDF: 'PDF',
  'PDF Appearance': 'PDF-Darstellung',
  'Use a centered, neutral reading layout': 'Ein zentriertes, schlichtes Leselayout verwenden',
  'Minimal centered (recommended)': 'Schlicht und zentriert (empfohlen)',
  'Classic conversation cards': 'Klassische Gesprächskarten',
  'Searchable Text': 'Durchsuchbarer Text',
  'Add a searchable and copyable text layer to PDF pages':
    'PDF-Seiten um eine durchsuchbare und kopierbare Textebene ergänzen',
  'Assistant Label': 'Assistentenname',
  'Use provider or model name when available':
    'Falls verfügbar, Plattform- oder Modellnamen verwenden',
  'Message Timestamps': 'Nachrichtenzeitstempel',
  'Show input and answer times when available':
    'Zeitpunkte von Eingaben und Antworten anzeigen, sofern verfügbar',
  'Auto (provider/model)': 'Automatisch (Plattform/Modell)',
  Structure: 'Struktur',
  'Export Artifacts': 'Artefakte exportieren',
  'Isolate code artifacts and documents': 'Codeartefakte und Dokumente separat ausgeben',
  Refresh: 'Aktualisieren',
  'conversations found': 'Unterhaltungen gefunden',
  selected: 'ausgewählt',
  'Search by title...': 'Nach Titel suchen...',
  'Clear search': 'Suche löschen',
  'Select all visible': 'Alle sichtbaren auswählen',
  'Deselect visible': 'Sichtbare Auswahl aufheben',
  'Select all visible conversations': 'Alle sichtbaren Unterhaltungen auswählen'
} satisfies Partial<Record<MessageKey, string>>

/** Format selector and buttons */
export const formatSelector = {
  'PDF Document': 'PDF-Dokument',
  Download: 'Herunterladen',
  Export: 'Exportieren',
  Copy: 'Kopieren',
  'Export as PDF': 'Als PDF exportieren',
  'Export as Markdown': 'Als Markdown exportieren',
  'Export as ZIP archive': 'Als ZIP-Archiv exportieren',
  'Will download: {0} ({1})': 'Wird heruntergeladen: {0} ({1})',
  'Pure Markdown document': 'Reines Markdown-Dokument',
  'Markdown + references + tool records bundle':
    'Markdown + Referenzen + Werkzeugaufzeichnungen im Paket',
  'PDF document': 'PDF-Dokument',
  'Exporting...': 'Wird exportiert...',
  'Export Successful': 'Export erfolgreich'
} satisfies Partial<Record<MessageKey, string>>

/** Options page */
export const options = {
  'Extension Settings': 'Erweiterungseinstellungen',
  'General & Appearance': 'Allgemein & Darstellung',
  'Default Format': 'Standardformat',
  'Primary format used for one-click exports': 'Standardformat für Exporte mit einem Klick',
  'UI Theme': 'Darstellung',
  'Select color theme for extension popup and options':
    'Farbschema für Erweiterung und Einstellungen wählen',
  'Light Mode': 'Heller Modus',
  'Dark Mode': 'Dunkler Modus',
  English: 'Englisch',
  简体中文: 'Chinesisch (vereinfacht)',
  繁體中文: 'Chinesisch (traditionell)',
  'Export Content Configuration': 'Exportinhalt',
  'Filename Pattern': 'Dateinamensmuster',
  Filename: 'Dateiname',
  'Preview: {0}': 'Vorschau: {0}',
  'Edit Pattern': 'Muster bearbeiten',
  Variables: 'Variablen',
  Reset: 'Zurücksetzen',
  'Edit filename pattern': 'Dateinamensmuster bearbeiten',
  'Close filename editor': 'Dateinamenseditor schließen',
  'Insert {0}': '{0} einfügen',
  Preview: 'Vorschau',
  'Download Folder Strategy': 'Download-Ordner',
  'Organize downloaded exports into subfolders': 'Exporte in Unterordnern organisieren',
  'Default Downloads Folder': 'Standard-Downloadordner',
  'Organize By Platform': 'Nach Plattform ordnen',
  'Use Custom Subfolder': 'Eigenen Unterordner verwenden',
  'Custom Subfolder Name': 'Name des Unterordners',
  'Exports will be placed inside: Downloads/[folder name]':
    'Exporte werden hier gespeichert: Downloads/[Ordnername]',
  'Where files can go': 'Mögliche Speicherorte',
  'Choose Downloads root, a platform subfolder, or your own Downloads subfolder. Browser extensions cannot write directly to an arbitrary absolute path.':
    'Wähle den Downloadordner, einen Plattform-Unterordner oder einen eigenen Unterordner darin. Browsererweiterungen können nicht direkt in beliebige absolute Pfade schreiben.',
  'Open Downloads Folder': 'Downloadordner öffnen',
  'Ask where to save interactive exports': 'Bei interaktiven Exporten Speicherort fragen',
  'Opens the browser Save As chooser so you can select any local folder. This prompts once per file and is not used by scheduled export.':
    'Öffnet den Speichern-unter-Dialog, um einen lokalen Ordner auszuwählen. Die Abfrage erscheint für jede Datei und gilt nicht für geplante Exporte.',
  'Write your own pattern or insert variables. {date} is the first day of this conversation; {end_date} is the export day.':
    'Eigenes Muster eingeben oder Variablen einfügen. {date} ist der erste Tag dieses Gesprächs; {end_date} ist der Exporttag.',
  '{last_message_datetime} uses device-local time with an offset (for example +0900 for JST). Missing times show unknown. This is the latest exported-message timestamp, not export time or a guarantee of the last content edit.':
    '{last_message_datetime} nutzt die lokale Gerätezeit mit Zeitzonenversatz (z. B. +0900 für JST). Fehlende Zeiten erscheinen als unknown. Dies ist der neueste Zeitstempel exportierter Nachrichten, weder Exportzeit noch eine Garantie für die letzte Inhaltsänderung.',
  'Last visible message date (local)': 'Datum der letzten sichtbaren Nachricht (lokal)',
  'Last visible message date & time (local, with offset)':
    'Datum und Uhrzeit der letzten sichtbaren Nachricht (lokal, mit Zeitzone)',
  'Conversation Date (start)': 'Gesprächsdatum (Beginn)',
  'Conversation Date & Time (start)': 'Gesprächsdatum und -uhrzeit (Beginn)',
  'Export Date (YYYY-MM-DD)': 'Exportdatum (YYYY-MM-DD)',
  'Conversation Date (start, alias)': 'Gesprächsdatum (Beginn, Alias)',
  'Conversation Date & Time (start, alias)': 'Gesprächsdatum und -uhrzeit (Beginn, Alias)',
  'Conversation Title': 'Gesprächstitel',
  'Number (for bulk)': 'Nummer (für Sammelexport)',
  'Message Count': 'Anzahl der Nachrichten',
  'Runs while the browser and the extension are running, at or shortly after each interval.':
    'Läuft, solange Browser und Erweiterung laufen, zum jeweiligen Intervall oder kurz danach.',
  'Runs immediately, ignoring the interval and any rate-limit pause.':
    'Startet sofort und ignoriert Intervall und Pausen wegen Ratenbegrenzung.',
  'Overwrite same-name scheduled files': 'Gleichnamige geplante Exporte überschreiben',
  'Replaces an existing file only when the full download path matches. Use {platform}-{full_id} for one stable file per chat. Old differently named files are not removed. Manual exports are unchanged.':
    'Ersetzt eine Datei nur bei identischem vollständigem Downloadpfad. {platform}-{full_id} ergibt einen stabilen Namen pro Chat. Anders benannte Altdateien bleiben erhalten. Manuelle Exporte bleiben unverändert.',
  'Conversation ID (full)': 'Vollständige Gesprächs-ID',
  'Scheduled Auto-Export': 'Geplanter automatischer Export',
  'Silently export new chats automatically from platforms when extension is running in background. Files are saved in Markdown.':
    'Exportiert neue Chats automatisch im Hintergrund. Dateien werden als Markdown gespeichert.',
  'Enable Scheduled Export': 'Geplanten Export aktivieren',
  'Enables automated background scans and continuous backup':
    'Aktiviert automatische Hintergrundprüfungen und fortlaufende Sicherungen',
  'Request Rate Limit Delay': 'Pause für Ratenlimits',
  Frequency: 'Häufigkeit',
  'Per-platform max': 'Maximum je Plattform',
  'Background Task Status': 'Status der Hintergrundaufgabe',
  'Trigger Run Now': 'Jetzt ausführen',
  'Clear Logs & History': 'Protokoll & Verlauf löschen',
  About: 'Über diese Erweiterung',
  'Settings saved successfully!': 'Einstellungen gespeichert!',
  'Settings could not be saved.': 'Einstellungen konnten nicht gespeichert werden.',
  'Settings could not be saved. Please retry.':
    'Einstellungen konnten nicht gespeichert werden. Bitte erneut versuchen.'
} satisfies Partial<Record<MessageKey, string>>

/** Preview page */
export const preview = {
  'Format:': 'Format:',
  Selected: 'ausgewählt',
  'View GitHub Repository': 'GitHub-Repository öffnen',
  'Select all conversations': 'Alle Unterhaltungen auswählen',
  'Select all': 'Alle auswählen',
  'Deselect all': 'Auswahl aufheben',
  'Conversation library': 'Unterhaltungsübersicht',
  Schedule: 'Zeitplan',
  On: 'An',
  Off: 'Aus',
  min: 'Min.',
  Collapse: 'Einklappen',
  Expand: 'Ausklappen',
  'Saved to': 'Gespeichert in',
  Day: 'Tag'
} satisfies Partial<Record<MessageKey, string>>

/** Generated Markdown/PDF documents */
export const exportedDocument = {
  Language: 'Sprache',
  Platform: 'Plattform',
  'Image unavailable': 'Bild nicht verfügbar',
  'Image attachment': 'Bildanhang',
  'image unavailable': 'Bild nicht verfügbar',
  'included in PDF and ZIP exports': 'in PDF- und ZIP-Exporten enthalten',
  'image could not be downloaded': 'Bild konnte nicht heruntergeladen werden'
} satisfies Partial<Record<MessageKey, string>>

/** Selection export and fidelity warnings */
export const exportScope = {
  'Heuristic credential redaction only. Review names, private content and unrecognized secrets before sharing.':
    'Nur heuristische Entfernung von Zugangsdaten. Prüfen Sie Namen, private Inhalte und nicht erkannte Geheimnisse vor dem Teilen.',
  'Export scope': 'Exportumfang',
  'All messages': 'Alle Nachrichten',
  'Select messages': 'Nachrichten auswählen',
  'Last answer': 'Letzte Antwort',
  '{0} of {1} selected': '{0} von {1} ausgewählt',
  'Select message {0}': 'Nachricht {0} auswählen',
  'Partial export: only the selected messages are included. This is not a complete archive.':
    'Teil-Export: Enthält nur die ausgewählten Nachrichten, kein vollständiges Archiv.',
  'Partial export: {0} of {1} messages. This is not a complete conversation archive.':
    'Teil-Export: {0} von {1} Nachrichten. Dies ist kein vollständiges Unterhaltungsarchiv.',
  'Archive bundles are unavailable for partial exports; download uses Markdown.':
    'Archiv-Pakete sind für Teil-Exporte nicht verfügbar; Download verwendet Markdown.',
  'No assistant answer is available to export.':
    'Keine Assistentenantwort zum Exportieren verfügbar.',
  'Select at least one message to copy or download.':
    'Mindestens eine Nachricht zum Kopieren oder Herunterladen auswählen.',
  'What this export includes': 'Was dieser Export enthält',
  '{0} messages · {1} source references · {2} attachment labels · {3} artifact bodies':
    '{0} Nachrichten · {1} Quellenverweise · {2} Anhang-Bezeichnungen · {3} Artifact-Inhalte',
  '{0} artifacts have no captured body. Only their available labels or links are included.':
    'Für {0} Artifacts wurde kein Inhalt erfasst. Nur vorhandene Bezeichnungen oder Links sind enthalten.',
  '{0} images have no available URL. Their labels remain in the export.':
    'Für {0} Bilder ist keine URL verfügbar. Ihre Bezeichnungen bleiben im Export.',
  'External files are not downloaded. Remote images may expire. Interactive apps, Canvas documents and artifact versions are not guaranteed to be captured.':
    'Externe Dateien werden nicht heruntergeladen. Remote-Bilder können ablaufen. Interaktive Apps, Canvas-Dokumente und Artifact-Versionen werden nicht garantiert erfasst.',
  'The ZIP preserves captured inline artifact text. It does not replay interactive apps or include their server data.':
    'Die ZIP-Datei behält erfassten Inline-Artifact-Text. Interaktive Apps werden nicht abgespielt und enthalten keine Serverdaten.'
} satisfies Partial<Record<MessageKey, string>>

/** Export results, workspace handoff and preset copy */
export const exportFlow = {
  'Exported: {0}': 'Exportiert: {0}',
  'Open download folder': 'Downloadordner öffnen',
  'Could not open the download folder.': 'Downloadordner konnte nicht geöffnet werden.',
  Cancelled: 'Abgebrochen',
  'Per-platform subfolders': 'Plattform-Unterordner',
  'Browser default download folder': 'Standard-Downloadordner des Browsers',
  'Scope: {0} selected conversations · {1} · saved to {2}':
    'Umfang: {0} ausgewählte Unterhaltungen · {1} · gespeichert in {2}',
  'Reading PDF': 'Lese-PDF',
  'Editable Markdown': 'Bearbeitbares Markdown',
  'Archive ZIP': 'Archiv-ZIP'
} satisfies Partial<Record<MessageKey, string>>

/** Preview and download actions */
export const snapshot = {
  'Copy Markdown': 'Markdown kopieren',
  'Copy failed': 'Kopieren fehlgeschlagen',
  'Download Markdown': 'Markdown herunterladen',
  'Download PDF': 'PDF herunterladen',
  'Cancel download': 'Download abbrechen',
  'Download cancelled': 'Download abgebrochen',
  Delete: 'Löschen',
  Cancel: 'Abbrechen',
  'Preview is unavailable right now.': 'Vorschau ist derzeit nicht verfügbar.'
} satisfies Partial<Record<MessageKey, string>>

/** Quick start, onboarding and popup main flow */
export const onboarding = {
  'Download ZIP': 'ZIP herunterladen',
  'Quick start': 'Schnellstart',
  '1. Open your chat': '1. Chat öffnen',
  'Open a conversation on a supported site, then click the extension icon again.':
    'Öffnen Sie eine Unterhaltung auf einer unterstützten Seite und klicken Sie erneut auf das Erweiterungssymbol.',
  '2. Choose a file': '2. Datei wählen',
  'PDF for reading or printing. Markdown for editing. ZIP for an archive with inline source files.':
    'PDF zum Lesen oder Drucken. Markdown zum Bearbeiten. ZIP für ein Archiv mit eingebetteten Quelldateien.',
  '3. Save and find it': '3. Speichern und finden',
  'Files go to your browser download folder unless you choose another location in Settings.':
    'Dateien landen im Download-Ordner des Browsers, sofern Sie in den Einstellungen keinen anderen Ort wählen.',
  'Preview lets you select messages or save only the last answer.':
    'In der Vorschau können Sie Nachrichten auswählen oder nur die letzte Antwort speichern.',
  'No exporter account. Chats are processed in your browser; preview copies and optional recovery drafts use extension storage. External images may load from their original sites.':
    'Kein Konto nötig. Chats werden in Ihrem Browser verarbeitet; Vorschau-Kopien und optionale Wiederherstellungsentwürfe nutzen den Erweiterungsspeicher. Externe Bilder können von ihren ursprünglichen Seiten geladen werden.',
  'Preview & select messages': 'Vorschau & Nachrichten auswählen',
  'PDF for reading or printing.': 'PDF zum Lesen oder Drucken.',
  'ZIP contains Markdown, a manifest and captured inline files. External files are not downloaded.':
    'ZIP enthält Markdown, ein Manifest und erfasste Inline-Dateien. Externe Dateien werden nicht heruntergeladen.',
  'Markdown for editing in a notes app.': 'Markdown zum Bearbeiten in einer Notiz-App.',
  'Saved to: {0}': 'Zielort: {0}',
  'Choose a location when saving': 'Speicherort beim Speichern wählen',
  'Change in Settings': 'In den Einstellungen ändern',
  'Share copy is on. Common credentials are hidden, but review private content before sharing.':
    'Freigabe-Kopie ist aktiv. Übliche Zugangsdaten werden verborgen, prüfen Sie private Inhalte aber vor dem Teilen.',
  'Source structure is verified, not authenticity or all external resources.':
    'Die Quellstruktur ist geprüft, nicht die Echtheit oder alle externen Ressourcen.'
} satisfies Partial<Record<MessageKey, string>>

/** Provider error messages */
export const providerErrors = {
  'No conversation open': 'Keine Unterhaltung geöffnet',
  'Open a conversation for current-chat export, or use Bulk Export to load account history.':
    'Öffne eine Unterhaltung zum Exportieren oder lade den Kontoverlauf mit dem Sammelexport.',
  '{0} could not verify the complete conversation. Reload the provider page and retry.':
    'Die Vollständigkeit der Unterhaltung bei {0} konnte nicht bestätigt werden. Lade die Plattformseite neu und versuche es erneut.',
  'Sign in to the provider, then refresh the conversation list.':
    'Melde dich bei der Plattform an und aktualisiere dann die Unterhaltungsliste.',
  'History loading timed out. Showing only visible sidebar conversations; refresh to retry.':
    'Zeitüberschreitung beim Laden des Verlaufs. Nur sichtbare Unterhaltungen der Seitenleiste werden angezeigt; aktualisiere zum Wiederholen.',
  'History could not be loaded. Reload the provider page and refresh the list.':
    'Der Verlauf konnte nicht geladen werden. Lade die Plattformseite neu und aktualisiere die Liste.',
  'Provider read timed out. Refresh to retry.':
    'Zeitüberschreitung beim Lesen der Plattform. Aktualisiere zum Wiederholen.',
  'The operation failed. Reload the provider page and retry.':
    'Der Vorgang ist fehlgeschlagen. Lade die Plattformseite neu und versuche es erneut.'
} satisfies Partial<Record<MessageKey, string>>

/** Scheduled export */
export const scheduleWindow = {
  'Rate limited. Resumes automatically after {0}.':
    'Ratenbegrenzt. Wird nach {0} automatisch fortgesetzt.'
} satisfies Partial<Record<MessageKey, string>>

export const de: Partial<Record<MessageKey, string>> = {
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
