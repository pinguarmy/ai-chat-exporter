import type { MessageKey } from './en'

// Partial locale: keys without an entry here fall back to English (see ../index.ts).

/** Export options, diagnostics, share copy, ZIP package and bulk-selection rules */
export const exportOptions = {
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
  'Keep this popup open for PDF or Save As exports.':
    'Für PDF oder Speichern unter dieses Popup offen lassen.',
  'Open full export workspace': 'Export-Arbeitsbereich öffnen',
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
  'Includes Markdown, hashes and inline artifacts. External attachments are not downloaded.':
    'Enthält Markdown, Hashes und eingebettete Artefakte. Externe Anhänge werden nicht heruntergeladen.',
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
  'Open a conversation on a supported platform to export:':
    'Öffnen Sie eine Unterhaltung auf einer unterstützten Plattform zum Exportieren:',
  '{0} messages': '{0} Nachrichten',
  Unknown: 'Unbekannt',
  'Quick Export': 'Schnellexport',
  'Advanced Export Options': 'Erweiterte Exportoptionen',
  'Include Metadata': 'Metadaten einbeziehen',
  'Add date, title, and platform at the top of exports':
    'Datum, Titel und Plattform am Anfang des Exports hinzufügen',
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
  'Max Conversations Per Run': 'Maximale Gespräche je Lauf',
  'Close Tab After Export': 'Tab nach Export schließen',
  'Platform Schedule Details': 'Zeitplan je Plattform',
  Frequency: 'Häufigkeit',
  'Per-platform max': 'Maximum je Plattform',
  'Conversation concurrency': 'Gleichzeitige Gespräche',
  '{0} concurrent reads': '{0} gleichzeitige Lesevorgänge',
  'Platforms in Parallel': 'Parallele Plattformen',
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
  'Export interval': 'Exportintervall',
  'Runs every {0} minutes for enabled platforms. You can override an individual platform below.':
    'Läuft für aktivierte Plattformen alle {0} Minuten. Unten kann jede Plattform abweichen.',
  'Scheduled export interval (minutes)': 'Intervall für geplante Exporte (Minuten)',
  min: 'Min.',
  'Custom interval': 'Eigenes Intervall',
  'Interval (minutes)': 'Intervall (Minuten)',
  Collapse: 'Einklappen',
  Expand: 'Ausklappen',
  Output: 'Ausgabe',
  'Saved to': 'Gespeichert in',
  'Scheduled exports are Markdown only — the background worker cannot render PDF. PDF remains available from manual Current Chat and Bulk Export.':
    'Geplante Exporte sind nur Markdown: Der Hintergrunddienst kann keine PDFs rendern. PDFs bleiben über Aktueller Chat und Sammel-Export verfügbar.',
  'Runs while Chrome and the extension are alive. Changing the interval above applies that rolling schedule to every enabled platform; individual platform settings can override it. A set time means at or shortly after it — never to the exact second.':
    'Läuft, solange Chrome und die Erweiterung aktiv sind. Das Intervall oben gilt für alle aktivierten Plattformen; einzelne Plattformen können es überschreiben. Feste Zeiten werden kurz danach ausgeführt, nie sekundengenau.',
  'Time (local)': 'Uhrzeit (lokal)',
  Day: 'Tag'
} satisfies Partial<Record<MessageKey, string>>

/** Generated Markdown/PDF documents */
export const exportedDocument = {
  Language: 'Sprache',
  Platform: 'Plattform',
  'Image unavailable': 'Bild nicht verfügbar',
  'Image attachment': 'Bildanhang',
  'image omitted': 'Bild ausgelassen',
  'external image content is not embedded': 'externer Bildinhalt nicht eingebettet',
  'image unavailable': 'Bild nicht verfügbar'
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
  'Select at least one message to export': 'Mindestens eine Nachricht zum Exportieren auswählen',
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
  'Recapture failed: {0}': 'Erneute Aufnahme fehlgeschlagen: {0}',
  'Showing the previous capture from {0}.': 'Vorherige Aufnahme von {0} wird angezeigt.',
  'This workspace handoff belongs to a different tab. Defaults were restored; please reselect conversations.':
    'Diese Arbeitsbereichsübergabe gehört zu einem anderen Tab. Standardwerte wiederhergestellt; bitte Unterhaltungen neu auswählen.',
  'The workspace handoff expired or was already used. Defaults were restored; please reselect conversations.':
    'Die Arbeitsbereichsübergabe ist abgelaufen oder wurde bereits verwendet. Standardwerte wiederhergestellt; bitte Unterhaltungen neu auswählen.',
  '{0} restored selection(s) are not in the refreshed list and were skipped.':
    '{0} wiederhergestellte Auswahl(en) sind nicht in der aktualisierten Liste und wurden übersprungen.',
  'Per-platform subfolders': 'Plattform-Unterordner',
  'Browser default download folder': 'Standard-Downloadordner des Browsers',
  'Scope: {0} selected conversations · {1} · saved to {2}':
    'Umfang: {0} ausgewählte Unterhaltungen · {1} · gespeichert in {2}',
  'Workspace opened without your current selection: session storage is unavailable.':
    'Arbeitsbereich ohne aktuelle Auswahl geöffnet: Sitzungsspeicher nicht verfügbar.',
  'Reading PDF': 'Lese-PDF',
  'Editable Markdown': 'Bearbeitbares Markdown',
  'Archive ZIP': 'Archiv-ZIP',
  'Your current selection could not be carried over: session storage is unavailable. The workspace was not opened.':
    'Aktuelle Auswahl konnte nicht übernommen werden: Sitzungsspeicher nicht verfügbar. Arbeitsbereich wurde nicht geöffnet.',
  'Open workspace without selection': 'Arbeitsbereich ohne Auswahl öffnen'
} satisfies Partial<Record<MessageKey, string>>

/** Page snapshot and local recovery */
export const snapshot = {
  'Page snapshot': 'Seitenaufnahme',
  'Capture page snapshot': 'Seite aufnehmen',
  'Capturing…': 'Aufnahme läuft…',
  'Save Markdown': 'Markdown speichern',
  'Copy Markdown': 'Markdown kopieren',
  'Copying…': 'Wird kopiert…',
  'Preview ↗': 'Vorschau ↗',
  'Export PDF ↗': 'PDF exportieren ↗',
  Recapture: 'Erneut aufnehmen',
  'Local recovery': 'Lokale Wiederherstellung',
  'Protection on': 'Schutz aktiv',
  Paused: 'Pausiert',
  'Stop protection': 'Schutz beenden',
  'Open recovery page': 'Wiederherstellung öffnen',
  'Capture failed. Please retry.': 'Aufnahme fehlgeschlagen. Bitte erneut versuchen.',
  'The page changed while capturing. Please retry.':
    'Die Seite hat sich während der Aufnahme geändert. Bitte erneut versuchen.',
  'Saved {0}': '{0} gespeichert',
  'This chat could not be verified as complete, so a page snapshot was saved instead: {0}. It contains what the page has loaded.':
    'Dieser Chat konnte nicht als vollständig bestätigt werden, daher wurde stattdessen eine Seitenaufnahme gespeichert: {0}. Sie enthält, was die Seite geladen hat.',
  'A page snapshot could not be saved either: {0}':
    'Auch eine Seitenaufnahme konnte nicht gespeichert werden: {0}',
  'Copy failed': 'Kopieren fehlgeschlagen',
  'You can still save what this page shows with “Capture page snapshot” below.':
    'Mit „Seite aufnehmen“ unten kannst du trotzdem speichern, was diese Seite anzeigt.',
  'Copied Markdown!': 'Markdown kopiert!',
  'Still generating': 'Wird noch generiert',
  'Generation stopped': 'Generierung beendet',
  'Generation status unknown': 'Generierungsstatus unbekannt',
  'Captured: {0}': 'Aufgenommen: {0}',
  'Last saved: {0}': 'Zuletzt gespeichert: {0}',
  'Save failed': 'Speichern fehlgeschlagen',
  'Save failed: {0}': 'Speichern fehlgeschlagen: {0}',
  'Preparing preview…': 'Vorschau wird vorbereitet…',
  'Working…': 'Wird verarbeitet…',
  'Download Markdown': 'Markdown herunterladen',
  'Download PDF': 'PDF herunterladen',
  'Cancel download': 'Download abbrechen',
  'Delete temporary snapshot': 'Temporäre Aufnahme löschen',
  'Download cancelled': 'Download abgebrochen',
  'Could not delete temporary snapshot': 'Temporäre Aufnahme konnte nicht gelöscht werden',
  'Local recovery drafts': 'Lokale Wiederherstellungsentwürfe',
  'No recovery drafts available.': 'Keine Wiederherstellungsentwürfe vorhanden.',
  'Loading recovery drafts…': 'Wiederherstellungsentwürfe werden geladen…',
  'Delete all drafts': 'Alle Entwürfe löschen',
  'Delete permanently': 'Endgültig löschen',
  'Confirm deletion': 'Löschen bestätigen',
  'Untitled conversation': 'Unterhaltung ohne Titel',
  'Captured {0}': 'Aufgenommen {0}',
  'Last saved {0}': 'Zuletzt gespeichert {0}',
  'The answer was still generating at capture time.':
    'Die Antwort wurde zum Aufnahmezeitpunkt noch generiert.',
  'Generation status at capture time is unknown.':
    'Der Generierungsstatus zum Aufnahmezeitpunkt ist unbekannt.',
  'Snapshot output could not be prepared under the current settings.':
    'Die Aufnahme kann mit diesen Einstellungen nicht ausgegeben werden.',
  'Page snapshot is unavailable for preview': 'Seitenaufnahme kann nicht angezeigt werden',
  'Recovery draft is missing or invalid': 'Wiederherstellungsentwurf fehlt oder ist ungültig',
  Delete: 'Löschen',
  Cancel: 'Abbrechen',
  'The source tab was closed before the capture finished. Please retry.':
    'Der Quelltab wurde vor Abschluss der Aufnahme geschlossen. Bitte erneut versuchen.',
  'Open a supported conversation tab to capture a snapshot.':
    'Öffnen Sie einen unterstützten Unterhaltungstab für eine Aufnahme.',
  'Download cancelled. Nothing was saved.': 'Download abgebrochen. Es wurde nichts gespeichert.',
  'Preview is unavailable right now.': 'Vorschau ist derzeit nicht verfügbar.',
  'Protection could not be enabled. Please retry.':
    'Schutz konnte nicht aktiviert werden. Bitte erneut versuchen.',
  'Protection could not be stopped. Please retry.':
    'Schutz konnte nicht beendet werden. Bitte erneut versuchen.',
  'Save the conversation content currently loaded and readable on this page. The full history is not verified.':
    'Speichert nur den derzeit geladenen und lesbaren Gesprächsinhalt. Der gesamte Verlauf ist nicht geprüft.',
  'Scope: content observed on this page (DOM only)':
    'Umfang: auf dieser Seite sichtbarer Inhalt (nur DOM)',
  'The source tab was closed. This captured snapshot can still be exported.':
    'Der Quelltab wurde geschlossen. Die Aufnahme kann weiterhin exportiert werden.',
  'PDF opens in the preview page; keep that tab open until the download finishes.':
    'PDF öffnet sich in der Vorschau. Lassen Sie den Tab bis zum Ende des Downloads geöffnet.',
  'Markdown and PDF only — no ZIP archives, raw provider data, or tool records. Output follows your current privacy settings.':
    'Nur Markdown und PDF – keine ZIP-Archive, Anbieterrohdaten oder Werkzeugprotokolle. Es gelten Ihre Datenschutzeinstellungen.',
  'Local protection is on for this conversation.':
    'Lokaler Schutz für diese Unterhaltung ist aktiv.',
  'Local protection is paused for this conversation.':
    'Lokaler Schutz für diese Unterhaltung ist pausiert.',
  'Drafts can be viewed and cleared on the recovery page.':
    'Entwürfe können auf der Wiederherstellungsseite angesehen und gelöscht werden.',
  'Enable local protection for this conversation':
    'Lokalen Schutz für diese Unterhaltung aktivieren',
  'PDF export does not start automatically. Choose Download PDF below when you are ready.':
    'Der PDF-Export startet nicht automatisch. Wählen Sie unten „PDF herunterladen“.',
  'Copy and download are disabled. Adjust the output settings and reopen the preview to export this capture.':
    'Kopieren und Herunterladen sind deaktiviert. Passen Sie die Ausgabeeinstellungen an und öffnen Sie die Vorschau erneut.',
  'Saved checkpoints contain only observed page content, not complete verified history. They cannot restore a conversation to its provider.':
    'Gespeicherte Stände enthalten nur sichtbaren Seiteninhalt, keinen geprüften vollständigen Verlauf. Sie können Gespräche nicht beim Anbieter wiederherstellen.',
  'Drafts stay only in this browser — retained for up to 7 days and limited to 4 MiB.':
    'Entwürfe bleiben nur in diesem Browser, höchstens 7 Tage und insgesamt 4 MiB.',
  'Drafts stay only in this browser and are limited to 4 MiB in total.':
    'Entwürfe bleiben nur in diesem Browser, insgesamt höchstens 4 MiB.',
  'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser, for 7 days unless you choose a longer time on the recovery page, up to 4 MiB in total. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.':
    'Optional und standardmäßig aus. Bei Aktivierung bleibt der sichtbare Gesprächsinhalt als Entwurf nur in diesem Browser, 7 Tage lang, sofern du auf der Wiederherstellungsseite keine längere Dauer wählst, insgesamt höchstens 4 MiB. Keine Übertragung oder Synchronisierung; nach einem Browserneustart beginnt der Schutz nicht automatisch erneut.',
  'Enable expanded local storage': 'Erweiterten lokalen Speicher aktivieren',
  'Use default storage limits': 'Standardlimits verwenden',
  'Expanded storage is on: no fixed draft byte limit. Browser and disk limits still apply; at most 20 drafts.':
    'Erweiterter Speicher aktiv: kein festes Byte-Limit. Browser- und Festplattenlimits gelten; maximal 20 Entwürfe.',
  'Default storage: 1 MiB per draft, 4 MiB total, at most 20 drafts. Existing drafts are not evicted to make room.':
    'Standard: 1 MiB pro Entwurf, insgesamt 4 MiB, maximal 20 Entwürfe. Vorhandene Entwürfe werden nicht für neuen Platz gelöscht.',
  'Expanded storage needs browser permission. It does not upload or sync drafts. Returning to default limits keeps existing drafts but may pause new saves.':
    'Erweiterter Speicher benötigt Browserrechte. Keine Übertragung oder Synchronisierung. Standardlimits behalten Entwürfe, können aber neue Speicherungen pausieren.',
  'Storage permission was not granted. Existing drafts were retained.':
    'Speicherberechtigung nicht erteilt. Entwürfe bleiben erhalten.',
  'Storage setting could not be saved. Please retry.':
    'Speichereinstellung konnte nicht gespeichert werden. Bitte erneut versuchen.',
  'Save Markdown directly': 'Markdown direkt speichern',
  'Direct Markdown saving does not use the 1 MiB temporary preview cache.':
    'Direktes Markdown-Speichern verwendet nicht den temporären 1-MiB-Vorschaucache.',
  'Markdown saved.': 'Markdown gespeichert.',
  'Download failed or was cancelled. Please retry.':
    'Download fehlgeschlagen oder abgebrochen. Bitte erneut versuchen.',
  'Local recovery is off by default and stays only in this browser. Default limits are 7 days and 4 MiB total. Change retention or enable expanded storage on the recovery page. Nothing is uploaded or synced; protection does not resume after a browser restart.':
    'Lokale Wiederherstellung ist standardmäßig aus und bleibt nur in diesem Browser. Standard: 7 Tage, insgesamt 4 MiB. Auf der Wiederherstellungsseite Dauer ändern oder erweiterten Speicher aktivieren. Keine Übertragung oder Synchronisierung; nach Browserneustart startet der Schutz nicht erneut.',
  'Keep drafts for': 'Entwürfe behalten für',
  '{0} days': '{0} Tage',
  'Until I delete them': 'Bis ich sie lösche',
  'Retention could not be saved. Please retry.':
    'Die Aufbewahrungsdauer konnte nicht gespeichert werden. Bitte erneut versuchen.',
  'Open fixed snapshot preview (copy / Markdown / PDF)':
    'Feste Aufnahme öffnen (Kopieren / Markdown / PDF)',
  'Heuristic safe-share: {0} redactions; review for remaining sensitive information.':
    'Heuristische Freigabe: {0} Stellen maskiert; prüfen Sie verbleibende vertrauliche Daten.',
  'Optional and off by default. When enabled, the visible content of this conversation is kept as a recovery draft that stays only in this browser — retained for up to 7 days and limited to 4 MiB. Nothing is uploaded or synced, and protection does not restart by itself after the browser restarts.':
    'Optional und standardmäßig aus. Bei Aktivierung bleibt der sichtbare Gesprächsinhalt als Entwurf nur in diesem Browser, höchstens 7 Tage und insgesamt 4 MiB. Keine Übertragung oder Synchronisierung; nach einem Browserneustart beginnt der Schutz nicht automatisch erneut.',
  "Stopping protection does not delete saved drafts. Deleting a draft also stops that draft's protection, and protection does not resume by itself.":
    'Das Beenden des Schutzes löscht keine Entwürfe. Das Löschen eines Entwurfs beendet auch dessen Schutz; er startet nicht selbst erneut.',
  'Permanently delete all local recovery drafts? This cannot be undone. Any draft still under protection loses that protection and it does not resume by itself.':
    'Alle lokalen Entwürfe endgültig löschen? Dies kann nicht rückgängig gemacht werden. Aktiver Schutz endet und startet nicht automatisch erneut.',
  'Permanently delete this local recovery draft? This cannot be undone. If this draft is still protected, protection stops and does not resume by itself.':
    'Diesen lokalen Entwurf endgültig löschen? Dies kann nicht rückgängig gemacht werden. Sein Schutz endet und startet nicht automatisch erneut.',
  'Page snapshot · captured at {0}. Includes only conversation content loaded and readable on this page at capture time; complete history has not been verified. Unloaded messages and external attachment contents may be absent.':
    'Seitenaufnahme · {0}. Enthält nur beim Aufnehmen geladene und lesbare Gesprächsinhalte; der gesamte Verlauf wurde nicht geprüft. Ungeladene Nachrichten und externe Anhänge können fehlen.',
  'External image content may be unavailable.':
    'Externe Bildinhalte sind möglicherweise nicht verfügbar.',
  'Recovery request failed. Please retry.':
    'Wiederherstellungsanfrage fehlgeschlagen. Bitte erneut versuchen.',
  'Invalid recovery list': 'Ungültige Wiederherstellungsliste',
  'Recovery list unavailable': 'Wiederherstellungsliste nicht verfügbar',
  'Recovery draft unavailable': 'Wiederherstellungsentwurf nicht verfügbar',
  'Preview could not be opened': 'Vorschau konnte nicht geöffnet werden',
  'The recovery drafts could not be deleted. Saved content was retained; please retry.':
    'Entwürfe konnten nicht gelöscht werden. Gespeicherte Inhalte bleiben erhalten; bitte erneut versuchen.',
  'The recovery draft could not be deleted. Saved content was retained; please retry.':
    'Der Entwurf konnte nicht gelöscht werden. Gespeicherter Inhalt bleibt erhalten; bitte erneut versuchen.'
} satisfies Partial<Record<MessageKey, string>>

/** Quick start, onboarding and popup main flow */
export const onboarding = {
  'Download ZIP': 'ZIP herunterladen',
  'Capture without downloading': 'Aufnehmen, ohne herunterzuladen',
  'Capture first to inspect or copy the page before saving. The main save button above captures and downloads in one step.':
    'Zuerst aufnehmen, um die Seite vor dem Speichern zu prüfen oder zu kopieren. Die Hauptschaltfläche oben nimmt auf und lädt direkt herunter.',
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
  'Complete history could not be verified. This action saves only content loaded on this page as a labelled snapshot, not a complete archive.':
    'Der vollständige Verlauf konnte nicht bestätigt werden. Diese Aktion speichert nur den auf dieser Seite geladenen Inhalt als gekennzeichnete Aufnahme, nicht als vollständiges Archiv.',
  'Preview page snapshot PDF': 'Seitenaufnahme-PDF anzeigen',
  'Save page snapshot Markdown': 'Seitenaufnahme-Markdown speichern',
  'The snapshot filename includes its capture time and is not added to complete-archive history.':
    'Der Dateiname der Aufnahme enthält den Aufnahmezeitpunkt; sie wird nicht als vollständiges Archiv gezählt.',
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

/** Optional weekday and hour window for automatic scheduled exports */
export const scheduleWindow = {
  'Automatic export days & hours': 'Automatische Exporttage und -zeiten',
  'Device local time zone: {0}': 'Lokale Gerätezeitzone: {0}',
  'Limit to selected weekdays': 'Auf ausgewählte Wochentage begrenzen',
  'Weekdays (Mon–Fri)': 'Werktage (Mo–Fr)',
  'Weekdays means Monday–Friday; public holidays are not excluded.':
    'Werktage sind Montag bis Freitag; Feiertage werden nicht ausgeschlossen.',
  'Limit to a daily time window': 'Auf ein tägliches Zeitfenster begrenzen',
  'Window start (inclusive)': 'Beginn (einschließlich)',
  'No weekdays selected — automatic exports are paused.':
    'Keine Wochentage ausgewählt — automatische Exporte sind pausiert.',
  'Choose valid, different start and end times — automatic exports are paused.':
    'Gültige, unterschiedliche Start- und Endzeiten wählen — automatische Exporte sind pausiert.',
  'An overnight window belongs to its starting weekday. After the window closes, no new provider requests start; downloads already started can finish. Run now bypasses these restrictions.':
    'Ein Zeitfenster über Mitternacht gehört zum Starttag. Nach Ende des Fensters starten keine neuen Plattformanfragen; bereits gestartete Downloads werden abgeschlossen. „Jetzt ausführen“ umgeht diese Grenzen.',
  'Runs immediately, bypassing the next-due check and allowed days/hours':
    'Sofort ausführen, unabhängig von Fälligkeit und erlaubten Tagen/Zeiten',
  'No automatic run: check weekdays, window and platform time.':
    'Kein automatischer Lauf: Wochentage, Zeitfenster und Plattformzeit prüfen.',
  'Allowed window ended. New provider requests stopped and this run was not recorded as finished; completed files were kept and queued work stays eligible next time.':
    'Erlaubtes Zeitfenster beendet. Neue Plattformanfragen wurden gestoppt und dieser Lauf wurde nicht als abgeschlossen gespeichert; fertige Dateien bleiben erhalten, wartende Aufgaben sind beim nächsten Mal wieder verfügbar.',
  'With days/hours restrictions, the browser checks once per minute. Platform export frequencies stay unchanged.':
    'Bei Tages-/Zeitbeschränkungen prüft der Browser einmal pro Minute. Die Exportintervalle der Plattformen bleiben unverändert.',
  'Window end (inclusive minute)': 'Ende (ganze Minute eingeschlossen)',
  'Interval schedules follow window start + N × interval, not save time or last run. Only the latest due slot runs after a late wake. Explicit daily/weekly times take priority.':
    'Intervallpläne folgen Fensterbeginn + N × Intervall, nicht Speicherzeit oder letztem Lauf. Bei spätem Aufwachen läuft nur der letzte fällige Termin. Explizite tägliche/wöchentliche Uhrzeiten haben Vorrang.',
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
