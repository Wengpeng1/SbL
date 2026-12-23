# FAQ und Fehlersuche

[← Dokumentation](README.md)

**Erster Schritt bei jedem Problem:** Tipp die Zone auf der Karte an und öffne den Reiter **Live**.
Die oberste Zeile sagt, was die Zone gerade tut und warum; in den Zeilen darunter siehst du, welche
Prüfung rot ist. Der Reiter **Verlauf** zeigt, was zuletzt passiert ist.

## Das Licht geht nicht an

Schau dir den Grund im Reiter **Live** an:

| Grund | Was du tun kannst |
|---|---|
| **Außerhalb Zeitfenster (…)** | Laut Zeitfenster ist Tag. Mach es weiter (Einstellungen → **Zeit & Licht**), stell Räume ohne Fenster auf **immer schalten** oder gib dem Raum einen Lichtsensor, damit er bei Dunkelheit trotzdem angeht. |
| **Außerhalb Zeitfenster (…), hell genug (… lx ≥ … lx)** | Der Lichtsensor meldet Helligkeit. Setz den **Schaltpunkt** höher. |
| Lichtsensor: **kein Messwert – es gilt nur das Zeitfenster** | Der Lichtsensor ist nicht erreichbar. Außerhalb des Zeitfensters bleibt der Raum dunkel, bis er wieder meldet. |
| **Zustand „…“ ist gesperrt** | Der aktuelle Haus-Zustand ist für diese Zone gesperrt (standardmäßig *Not Home* und *Off*). Prüf den Haus-Zustand oben im Panel oder gib die Szene frei (Editor → **Szenen** → **In diesem Zustand nicht einschalten**). |
| **Keine Lichter für Zustand „…“ eingestellt** | Die Szene für diesen Zustand ist leer und keine Ersatz-Szene hat Lampen. Leg eine Szene an (Panel → **Szene**) oder eine Ersatz-Szene (Einstellungen → **Zustände** → **Ersatz-Szene**). |
| **Kein Ticket (erst durch die Tür oder den Ticket-Geber)** | Die Zone hat **Nur mit Ticket einschalten**. Geh durch eine Tür-Zone hinein, prüf die **Nachbarn** der Tür oder trag einen **Zusätzlicher Ticket-Geber (optional)** ein. |
| **Von Hand ausgeschaltet – wartet, bis die Zone leer ist** | Jemand hat die Lampen ausgeschaltet. Die Zone bleibt aus, bis sie für die Ausschaltverzögerung leer war. Abschalten kannst du das unter Einstellungen → Allgemein (**Von Hand ausgeschaltet → Zone pausiert, bis sie leer ist**), oder du drückst **Reset**. |
| **SbL global pausiert** / **Zone ausgeschaltet** | Der Schalter oben zeigt **pausiert**, oder **Automatik für diese Zone** ist aus (Panel → **Einstellen**). |
| **… ist aus – wartet auf den Raum** | Eine Unterzone ergänzt nur ihren Raum. Der Raum selbst muss erst leuchten. |
| **Belegt – Übergang gibt Ticket an die Nachbarn** | Das ist eine Tür ohne Lampen – alles richtig. |
| **Einschaltverzögerung … s** | Die Einschaltverzögerung läuft. Stell sie kürzer, wenn es dir zu langsam ist. |
| Zeile **Sensoren** zeigt **leer**, obwohl du da bist | Der Sensor erkennt dich nicht. Prüf ihn in Home Assistant. Bei Zähl-Sensoren prüf **belegt ab**. Nicht erreichbare Sensoren werden übergangen. |

Immer noch nichts? Drück im Reiter **Live** auf **Licht an**. Reagieren die Lampen dann nicht, liegt
es an der Lampe oder ihrer Integration, nicht an SbL.

## Das Licht geht aus, obwohl ich im Raum bin

- Bewegungsmelder sehen niemanden, der still sitzt. Nimm einen Präsenzmelder (mmWave), einen
  zweiten Sensor oder eine längere **Ausschaltverzögerung**.
- Im Zustand *Sleep* gilt **… im Schlafmodus**; bei anderen Zuständen prüf die
  **Nachlaufzeit in diesem Zustand** der Szene und den **Nachlauf (min)** des Zustands.
- Ein Nachbarraum ist über eine Tür angegangen und dein Raum ist für seinen Sensor „leer“ →
  die **Übergabe** verkürzt die Ausschaltzeit. Stell **… bei Übergabe** länger oder verbessere den
  Sensor.

## Das Licht geht an, obwohl niemand da ist

- Haustiere oder ein Radar, das durch die Wand misst: **Nur mit Ticket einschalten** einschalten und
  Türen anlegen.
- **Einschaltverzögerung** erhöhen, damit kurze Signale nicht zählen.
- Bei Zähl-Sensoren **belegt ab** auf 2 stellen, wenn oft ein falsches Ziel auftaucht.

## Von Hand eingeschaltete Lampen gehen aus, wenn der Raum leer wird

Das ist so gewollt: Geht ein Raum aus, schaltet SbL alle Lampen dieser Raumkarte aus, die an sind –
auch die von Hand eingeschalteten. Lampen, die eine andere leuchtende Zone gerade nutzt, bleiben an.

## Meine Farbe von Hand wird zurückgestellt

Änderungen in der Lampenansicht oder in Home Assistant gelten nur jetzt. Beim nächsten Schalten
folgt die Lampe wieder der Szene. Nimm **So in Szene „…“ (…) übernehmen** in der Lampenansicht oder
bearbeite die Szene im Reiter **Szene**.

## Das Panel sieht nach einem Update noch alt aus

Die Dateien des Panels bekommen nur beim Start von Home Assistant eine neue Adresse. Nach einem
SbL-Update:

1. Home Assistant neu starten (die Integration neu laden reicht nicht).
2. Die Seite im Browser neu laden. In der Companion-App nach unten ziehen zum Aktualisieren oder
   notfalls den Frontend-Cache der App leeren.

## Mein Haus-Zustand wird nicht erkannt

Der Wert der Zustands-Entity muss zu einer **id** oder einem **Namen** in **Einstellungen →
Zustände** passen (Groß/Klein egal). Sonst nimmt SbL die Ersatz-Szene. Unter Einstellungen →
Allgemein steht der aktuelle Wert neben **jetzt:** – mit **„…“ als State anlegen** legst du ihn an.

## Der Status-Knopf meldet einen Fehler

Mit **Entity direkt setzen** kann SbL nur `select`-, `input_select`- und `input_text`-Entities
setzen. Bei `select`/`input_select` muss eine Option zur id oder zum Namen des Zustands passen.
Sonst stell auf **Nur Ereignis senden** um und setz den Zustand in deiner eigenen Automation (siehe
[Entities und Dienste](entities-and-services.md#haus-zustand-über-den-status-knopf-setzen-ereignis-modus)).

## Das Wecklicht ist nicht gelaufen

Schau im Reiter **Live** unter **Wecklicht**, wann es das nächste Mal läuft, und im **Verlauf** nach
„Wecklicht heute nicht: …“. Häufige Gründe: Tag nicht angehakt, der Haus-Zustand war nicht der unter
**Nur wecken bei Haus-Zustand**, eine Entity unter **Nicht wecken, wenn …** war an, keine Lampen
gewählt, SbL oder die Zone war pausiert. Mit **Test (1 min)** probierst du es aus.

## Das natürliche Licht tut nichts

Es braucht Bezugspunkte: Unterzonen oder Türen, deren Karte innerhalb der Raumkarte liegt, und die
Lampen-Symbole im Raum platziert. Fehlen sie, zeigt der Reiter **Live** „Keine Unterzone oder Tür im
Raum – Mitwandern braucht Bezugspunkte.“ In Zuständen ohne Häkchen unter
**Mitwandern in diesen Zuständen** ist es aus.

## Der Dimm-Knopf reagiert nicht

Der Raum muss leuchten. Die Knopf-Entity muss eine der erkannten Aktionen melden (z. B.
`rotate_left`, `rotate_right`, `brightness_step_up`) – der Editor zeigt unter **Jetzt: …** den
letzten Wert. Siehe [Grundbegriffe → Dimm-Knopf](concepts.md#dimm-knopf).

## Das Profil schaltet nicht um

Der Zustand der Auslöser-Entity muss genau **wenn Zustand** entsprechen (Groß/Klein egal), z. B.
`home` bei einer Person. **Einstellungen → Profile** zeigt **aktiv**/**inaktiv** und den aktuellen
Wert.

## Wo finde ich die Zonen-id für Dienste?

Oben im Zonen-Panel unter dem Namen (z. B. *Raum · wohnzimmer*).

## Wo liegt meine Konfiguration? Wie sichere ich sie?

In `<config>/.storage/sbl/`. Sie ist Teil der normalen Home-Assistant-Sicherung.

## Kann ich SbL in YAML einrichten?

Nein. Alles wird im Panel eingerichtet.

## Wie füge ich eine Sprache hinzu?

Siehe [`frontend/i18n/README.md`](../../custom_components/sbl/frontend/i18n/README.md).

## Wo melde ich Fehler?

[GitHub-Issues](https://github.com/Wengpeng1/SbL/issues).
