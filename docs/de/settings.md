# Einstellungen

[← Dokumentation](README.md)

Die Einstellungen öffnest du über das Zahnrad oben im Panel (**Einstellungen**). Ändern dürfen nur
Administratoren; alle anderen sehen „Nur Administratoren können Einstellungen ändern.“ Änderungen
werden sofort gespeichert (eine kurze Meldung wie **Gespeichert** bestätigt das). Der zuletzt
geöffnete Reiter wird gemerkt. Ganz unten steht die SbL-Version.

Reiter: **Allgemein**, **Zeit & Licht**, **Zustände**, **Profile**, **Karte & Standards**.

<!-- Screenshot: Einstellungen, Reiter Allgemein -->

## Allgemein

### Haus-Zustand

| Feld | Was es tut | Standard |
|---|---|---|
| **Woher kommt der Zustand?** | Die Entity mit dem Haus-Zustand: `input_text`, `input_select` oder `select`. Ihre Werte werden den Zuständen zugeordnet (id oder Name). | `select.sbl_active_state` |
| **jetzt:** | Aktueller Wert der Entity. Ist er kein bekannter Zustand, legt der Knopf **„…“ als State anlegen** ihn an. | – |
| **Ersatz-Szene für unbekannte Zustände** | Ist ein Wert nicht angelegt oder hat ein Raum dafür keine Szene, nimmt SbL die Szene dieses Zustands. | `idle` |
| **Bei Zustandswechsel leuchtende Zonen umstellen (z. B. auf Schlaf-Licht)** | Wechselt der Haus-Zustand, stellen leuchtende Zonen sofort auf die neue Szene um. Aus: Leuchtende Zonen behalten ihre Szene, bis sie ausgehen (gehen aber trotzdem aus, wenn der neue Zustand gesperrt ist). | an |
| **Von Hand ausgeschaltet → Zone pausiert, bis sie leer ist** | Werden alle Lampen, die SbL eingeschaltet hat, von Hand ausgeschaltet, schaltet die Zone erst wieder ein, wenn sie für die Dauer der Ausschaltverzögerung leer war. | an |

### Status-Knopf (oben im Panel)

Der Haus-Zustand oben im Panel öffnet ein Menü mit allen Zuständen (außer *Off*). Diese Karte legt
fest, was beim Antippen passiert:

| Auswahl | Was es tut |
|---|---|
| **Entity direkt setzen** | SbL setzt die Zustands-Entity selbst (`select`, `input_select`: die Option, die zur id oder zum Namen passt; `input_text`: die id). Lässt sich die Entity nicht setzen, erscheint eine Warnung. |
| **Nur Ereignis senden** | SbL setzt den Zustand nicht selbst, sondern sendet das Ereignis `sbl_status_request` mit `status` (die id des Zustands) und `user` (Name des Benutzers). Deine eigene Automation setzt ihn dann auf dem gewohnten Weg – siehe [Entities und Dienste](entities-and-services.md#ereignisse). |

Standard: **Entity direkt setzen** bei neuen Installationen. Installationen, die von 0.2.0
aktualisiert wurden, bleiben bei **Nur Ereignis senden**, weil das vorher so war.

### Sprache

| Auswahl | Was es tut |
|---|---|
| **Automatisch (Sprache von Home Assistant)** | Sprache von Home Assistant nehmen. |
| *English*, *Deutsch*, … | Feste Sprache für das Panel und die Verlaufstexte. Die Seite lädt danach neu. |

Fehlt eine Sprache? Kopiere `en.json` im Ordner `custom_components/sbl/frontend/i18n`, übersetze
sie und schicke sie als Pull-Request ([Anleitung](../../custom_components/sbl/frontend/i18n/README.md)).

### Darstellung

**Automatisch**, **Hell** oder **Dunkel**. Gilt nur für das SbL-Panel und nur auf diesem Gerät
(Handy und PC können verschieden sein). Automatisch = wie Home Assistant.

## Zeit & Licht

### Zeitfenster

| Feld | Was es tut | Standard |
|---|---|---|
| **Zeitfenster beachten** | Aus: Alle Zonen schalten rund um die Uhr (zum Testen). Oben erscheint dann **Zeit aus**. | an |
| **Zeitfenster (alle Räume)** – **nach Sonne** / **feste Uhrzeit** | Der Knopf wechselt zwischen den beiden Arten. | nach Sonne |
| **Sonnenuntergang** … min | Versatz zum Sonnenuntergang. Minus = früher, Plus = später. Beispiel: −60 schaltet eine Stunde vorher frei. Bereich −600 … 600. Daneben steht die Uhrzeit, die sich ergibt. | −30 min |
| **Sonnenaufgang** … min | Versatz zum Sonnenaufgang. | +30 min |
| **von** / **bis** | Feste Uhrzeiten (Art **feste Uhrzeit**). Das Fenster darf über Mitternacht gehen. | 18:00 / 07:00 |

„Heute: Sonnenuntergang … · Sonnenaufgang …“ zeigt die Zeiten aus `sun.sun`.

### Räume

Eine Zeile pro Raum:

| Feld | Was es tut | Standard |
|---|---|---|
| **immer schalten** | Der Raum schaltet rund um die Uhr; Zeitfenster und Lichtsensor gelten nicht. Dasselbe wie **Immer schalten** im Zonen-Editor. | aus |
| **Lichtsensor** | **keiner (nur Zeitfenster)**, **eigener Sensor …** oder **von … mitbenutzen** (Sensor eines anderen Raums). | keiner |
| Sensorliste | Bei **eigener Sensor …**: den Helligkeitssensor wählen; der aktuelle Wert steht dabei. | – |
| **Schaltpunkt** … lx | Unter diesem Wert geht das Licht auch außerhalb des Zeitfensters an. | 30 lx |

Unterzonen stehen hier nicht: Sie folgen ihrem Raum („Unterzonen (…) folgen ihrem Raum – dessen
Zeitfenster und Lichtsensor gelten.“).

### Transferzonen (Türen)

Türen schalten kein eigenes Licht ein, sondern geben Tickets/Vorbereiten an ihre Räume. Hier lässt
sich nur **immer schalten** einstellen. Eine Tür ohne Lampen zeigt „Tür ohne Lampen – Vorbereiten
richtet sich nach dem Zeitfenster des Nachbarraums.“

## Zustände

<!-- Screenshot: Einstellungen, Reiter Zustände -->

Eine Zeile pro Zustand (Kartentitel **States**):

| Feld | Was es tut |
|---|---|
| Name | Der angezeigte Name (änderbar). Die id darunter (**id: …**) bleibt fest. Eingebaute Zustände sind mit **fest** markiert und lassen sich nicht löschen. |
| ↑ / ↓ | Reihenfolge der Zustände (in Menüs und im Zonen-Editor). |
| Löschen | Löscht einen eigenen Zustand (nach Rückfrage). |
| **Symbol** | `mdi:`-Symbol. |
| **Farbe** | Farbmarke des Zustands (oben im Zustands-Knopf und im Status-Menü); × entfernt sie. |
| **Ersatz-Szene** | Szene, die Räume ohne eigene Szene für diesen Zustand nehmen. **allgemein (…)** = der allgemeine Ersatz aus dem Reiter Allgemein. |
| **Nachlauf (min)** | Wie lange das Licht in diesem Zustand nach dem Verlassen anbleibt. Leer = **wie Raum**. Eine **Nachlaufzeit in diesem Zustand** in der Szene geht vor. |

Der Zustand *Off* hat keine Zusatzfelder.

**Zustand anlegen**: Namen in **Neuer Zustand, z. B. film** eintippen und **Anlegen** drücken. Die
id entsteht aus dem Namen (klein geschrieben, `_` statt Leerzeichen). Die id muss genau dem Wert
deiner Zustands-Entity entsprechen (Groß/Klein egal; der Name geht auch). Fest eingebaut: `idle`,
`awake`, `sleep`, `nothome`, `off`.

## Profile

Titel: **Profile (weitere Personen)**. Solange der Auslöser zutrifft (z. B. eine bestimmte Person
ist zuhause), gelten die Szenen dieses Profils. Gibt es für einen Raum und Zustand keine
Profil-Szene, gilt die normale.

| Feld | Was es tut | Standard |
|---|---|---|
| **Profil hinzufügen** | Fragt nach dem **Name des Profils** und legt es an. | – |
| Name | Änderbarer Name. | – |
| **aktiv** / **inaktiv** | Ob der Auslöser gerade zutrifft. | – |
| **Auslöser (Entity)** | Beliebige Entity; `person.*`-Entities werden vorgeschlagen. | – |
| **wenn Zustand** | Der Zustand des Auslösers, der das Profil aktiv macht (Groß/Klein egal). | `home` |
| **Profil löschen** | Löscht das Profil. Seine Szenen in den Räumen bleiben gespeichert, werden aber nicht mehr benutzt. | – |

Die Profil-Szenen selbst stellst du im Panel im Reiter **Szene** ein
([Panel und Karte](panel-and-map.md#reiter-szene)). Treffen mehrere Profile gleichzeitig zu,
gewinnt das erste in der Liste.

## Karte & Standards

### Grundriss

| Feld | Was es tut | Standard |
|---|---|---|
| **Bild hochladen** / **Ersetzen** | PNG, JPG oder WebP, max. 15 MB. Ein Pixel im Bild = ein Punkt auf der Karte. | – |
| **Entfernen** | Löscht das Grundriss-Bild. | – |
| **Grundriss auf der Karte zeigen** | Blendet das Bild ein oder aus. Ohne Grundriss werden die Räume mit Wänden gezeichnet und rasten beim Ziehen aneinander ein. | an |
| **Deckkraft … %** | Durchsichtigkeit des Bildes. | 60 % (10–100) |

Danach ziehst du auf der Karte mit **Karten verschieben** die Zonen auf die Räume – siehe
[Panel und Karte](panel-and-map.md#grundriss).

### Standardwerte für neue Zonen

Diese Werte werden beim Anlegen einer Zone übernommen. Spätere Änderungen wirken nicht auf
bestehende Zonen.

| Feld | Standard |
|---|---|
| **Einschaltverzögerung** | 0 s |
| **Ausschaltverzögerung** | 60 s |
| **… im Schlafmodus** | 300 s |
| **… bei Übergabe** | 10 s |
| **Ticket-Dauer** | 30 s |
| **Vorbereiten auf** | 15 % |
