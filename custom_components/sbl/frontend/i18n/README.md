# SbL translations / Übersetzungen

Every text of SbL lives in one file per language: `de.json`, `en.json`, …
The same files hold the dashboard texts and the messages of the engine (keys starting with `engine.`).

## Add a language

1. Copy `en.json` to `<code>.json` (e.g. `fr.json`, `nl.json`, `pt-BR.json`).
2. Set `"_meta.name"` to the language's own name (e.g. `"Français"`) and `"_meta.code"` to the code.
3. Translate the values. Keep the keys and the placeholders in curly braces (`{name}`, `{pct}`, …) exactly as they are.
4. Restart Home Assistant. The language appears in SbL → Settings → Language.
5. Send the file as a pull request.

A missing text falls back to English, so a partial translation works.

## Sprache ergänzen (Deutsch)

`en.json` kopieren, als `<code>.json` speichern, `_meta.name` setzen, die Texte übersetzen (Schlüssel und `{platzhalter}` unverändert lassen), Home Assistant neu starten. Fehlende Texte erscheinen auf Englisch.
