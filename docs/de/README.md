# SbL-Dokumentation (Deutsch)

SbL – **Sensor Based Lighting** – ist eine Custom-Integration für Home Assistant, die dein Licht
über Präsenzmelder schaltet, Raum für Raum. Sie bringt ein eigenes Panel mit Grundriss, einen
Zonen-Editor und eine Einstellungsseite mit. Alles wird in der Oberfläche eingerichtet, YAML
brauchst du nicht.

> English: [documentation in English](../en/README.md)

## Seiten

| Seite | Was du dort findest |
|---|---|
| [Erste Schritte](getting-started.md) | Installation (Marketplace, HACS oder von Hand), Integration hinzufügen, erste Zone in fünf Minuten, erste Szene |
| [Grundbegriffe](concepts.md) | Zonen, Unterzonen, Türen, Tickets, Vorbereiten, Übergabe, Haus-Zustände, Szenen, Profile, natürliches Licht, Ausklingen, Anlassen, Wecklicht, Lichtsensor und Zeitfenster, Personenzahl – und wie SbL entscheidet |
| [Zonen-Editor](zone-editor.md) | Jedes Feld im Zonen-Editor (Reiter **Allgemein**, **Verhalten**, **Nachbarn**, **Szenen**) |
| [Einstellungen optimieren](tuning.md) | Wo was steht, welcher Zonen-Typ und welche Funktionen, Zeiten, Zeitfenster und Lichtsensor, Tickets – wie man eine Zone nachstellt |
| [Einstellungen](settings.md) | Jeder Reiter der Einstellungen (**Allgemein**, **Zeit & Licht**, **Zustände**, **Profile**, **Karte & Standards**) |
| [Panel und Karte](panel-and-map.md) | Grundriss, Lampen platzieren, Radar einmessen, das Zonen-Panel (**Live**, **Szene**, **Einstellen**, **Verlauf**), Lampensteuerung |
| [Entities und Dienste](entities-and-services.md) | Entities von SbL, Dienste, Ereignisse, Beispiel-Automationen |
| [FAQ und Fehlersuche](faq.md) | Licht geht nicht an, geht zu früh aus, Panel nach dem Update alt, … |

## Kurz gesagt

1. Eine **Zone** ist ein Raum (oder ein Teil eines Raums oder eine Tür). Sie hat Präsenzmelder und
   pro **Haus-Zustand** (z. B. *Idle*, *Sleep*) eine **Szene**.
2. Meldet ein Sensor Präsenz, prüft SbL ein paar Bedingungen (Zeitfenster, Lichtsensor, gesperrter
   Zustand, Ticket) und schaltet die Szene des aktuellen Haus-Zustands ein.
3. Ist der Raum leer, wartet SbL die Ausschaltverzögerung ab und schaltet das Licht wieder aus.
4. Türen (Zonen vom Typ **Tür**) geben den Nachbarräumen ein **Ticket** und können sie
   schon gedimmt vorschalten – so wandert das Licht mit dir durch die Wohnung.

## Wo SbL seine Daten ablegt

Alle Zonen, Zustände und Einstellungen liegen als JSON-Dateien in `<config>/.storage/sbl/` (eine
Datei pro Zone plus `zones.json`, `states.json`, `settings.json` und das Grundriss-Bild). Nimm
diesen Ordner in deine Sicherung auf.

## Version

Diese Doku beschreibt SbL 0.2.x, mit Funktionen pro Zone (siehe `manifest.json`). **Fett** gedruckte Bezeichnungen sind
genau die Texte der deutschen Oberfläche (`frontend/i18n/de.json`).
