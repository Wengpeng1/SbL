# Panel und Karte

[← Dokumentation](README.md)

Das SbL-Panel (**Sensor Based Lighting** in der Seitenleiste) zeigt alle Zonen auf einer Karte.
Tipp eine Zone an, dann öffnet sich rechts ihr Panel (am Handy: ein Fenster von unten, das du
größer oder kleiner ziehen kannst – Antippen des Griffs springt zur nächsten Größe).

Wer das Panel öffnen kann, sieht den Live-Zustand und kann Lampen schalten. Zonen bearbeiten,
Einstellungen und die Test-Knöpfe sind nur für Administratoren.

<!-- Screenshot: Karte mit geöffnetem Zonen-Panel -->

## Kopfzeile

| Element | Was es tut |
|---|---|
| Haus-Zustand | Zeigt den aktuellen Haus-Zustand (mit Farbmarke). Antippen öffnet die Auswahl: **Zustand setzen** setzt die Entity direkt, **Zustand anfordern (eigene Automation setzt ihn)** sendet ein Ereignis – siehe [Einstellungen → Status-Knopf](settings.md#status-knopf-oben-im-panel). |
| Profil | Erscheint, solange ein Profil aktiv ist (**Aktives Profil – es gelten dessen Szenen**). |
| **Zeit aus** | Erscheint, wenn die Zeitfenster global aus sind. Antippen öffnet die Einstellungen. |
| **aktiv** / **pausiert** | Schaltet SbL für die ganze Wohnung an/aus (`switch.sbl_enabled`). |
| Zahnrad / Grundriss-Symbol | **Einstellungen** / **Zur Karte**. |

## Die Karte

### Zonen-Karten

Räume und Unterzonen sind Karten, Türen kleine Tür-Symbole. Eine Karte zeigt den Namen, die Lampen
des Raums als Symbole (leuchtende Lampen in ihrer Farbe), die Präsenz und einen kurzen Status:

- einen Timer, z. B. **an in …**, **aus in …**, **bereit …** (vorbereitet), **Ticket …**,
- ist die Zone belegt, aber dunkel, einen kurzen Grund: **Tageszeit**, **zu hell**, **kein Ticket**,
  **Zustand gesperrt**, **Raum aus**, **keine Lampen** oder **kein Licht**,
- ein Kolben-Symbol, solange ein Test läuft (**Test aktiv**).

Linien zwischen den Zonen zeigen die Nachbar-Verbindungen der Türen.

### Werkzeugleiste

| Knopf | Was er tut |
|---|---|
| **Karten verschieben** | Bearbeiten: Karte antippen zum Auswählen, ziehen zum Verschieben, Ecke ↘ für die Größe, ✎ öffnet den Editor. Lampen-Symbole lassen sich innerhalb der Karte verschieben. Nochmal drücken (✓) beendet das. |
| **Grundriss anpassen** | (im Bearbeiten-Modus) Grundriss-Bild verschieben, skalieren (−/+ oder Regler, 20–300 %), hochladen oder ersetzen, ein-/ausblenden und die Transparenz einstellen. |
| **Alles zeigen** | Zoomt so, dass alle Zonen zu sehen sind. |

Zoomen mit dem Mausrad oder zwei Fingern; ziehen auf freier Fläche verschiebt die Karte.

<!-- Screenshot: Karte im Bearbeiten-Modus -->

### Grundriss

1. Lade ein Bild in **Einstellungen → Karte & Standards → Grundriss** hoch (PNG, JPG oder WebP,
   max. 15 MB) oder direkt auf der Karte über **Grundriss anpassen → Bild hochladen**.
2. Tipp auf **Karten verschieben**, dann auf **Grundriss anpassen** und schieb/skalier das Bild, bis
   es passt.
3. Verlass den Grundriss-Modus und zieh jede Zonen-Karte auf ihren Raum; die Größe stellst du an
   der Ecke ein.

Ohne Bild baust du den Grundriss aus den Raumkarten: Sie werden mit Wänden gezeichnet und rasten
beim Ziehen aneinander ein, sodass Nachbarräume sich eine Wand teilen.

### Lampen platzieren

Jede Raumkarte zeigt die Lampen des Raums. Zieh die Lampen-Symbole im Modus **Karten verschieben**
dorthin, wo die Lampen wirklich hängen. Die Positionen braucht das
[natürliche Licht](concepts.md#natürliches-licht-licht-wandert-mit) (Abstand zwischen deinem Platz
und jeder Lampe). Die Art des Symbols (**Deckenlampe**, **Hängelampe**, **Ambientlicht**,
**LED-Streifen**, **Stehlampe**, **Wandlampe**, **Spot**, **Sonstige**) änderst du in der
Lampenansicht (**Art / Symbol auf der Karte**) oder im Reiter **Szene** (**Art / Symbol**).

Tippst du außerhalb des Bearbeiten-Modus auf eine Lampe, öffnet sich die
[Lampenansicht](#lampenansicht).

### Radar einmessen

Gehört ein Präsenzmelder eines Raums zu einem Radar-Gerät, das Ziel-Koordinaten liefert (Entities
wie `sensor.…_target_1_x` / `sensor.…_target_1_y` bzw. `…_ziel_1_x`, z. B. ein LD2450 über
ESPHome), zeigt SbL im Reiter **Live** einen Abschnitt **Radar** mit den erkannten Zielen und kann
die Personen als Punkte auf der Karte zeichnen. Die Erkennungszonen des Radars
(`number.…_zone_1_x1` … `_y2`) werden mitgezeichnet.

So legst du die Sicht des Radars richtig auf die Karte:

1. Reiter **Live** → **Radar auf der Karte einmessen** (oder **Radar auf der Karte einstellen**, wenn
   es schon eingemessen ist).
2. Achte darauf, dass nur eine Person im Raum ist. Die Leiste zeigt, was das Radar gerade sieht
   (**Radar sieht dich: … m seitlich · … m vorn**).
3. **Punkt 1**: Stell dich an eine Stelle im Raum (am besten eine Ecke), bleib stehen und tippe auf
   der Karte genau dort, wo du stehst.
4. Wiederhole das für weitere Punkte. Mindestens 3 sind nötig, genauer wird es mit 4–5 weit
   auseinander. Liegen die Punkte fast auf einer Linie, bittet SbL um eine Stelle weiter seitlich.
   **Letzten löschen** nimmt einen Punkt zurück.
5. **Übernehmen**. Ab 4 Punkten zeigt SbL die Abweichung (**Eingemessen mit … Punkten, Abweichung
   ca. … cm**).

Später kannst du **Punkte ergänzen** (die bisherigen bleiben), **Neu einmessen** oder mit
**Fertig** schließen.

## Zonen-Panel

Oben stehen Symbol, Name, Typ und die Zonen-id (für die Dienste), dazu **Bearbeiten** (Stift) und
**Schließen**. Reiter: **Live**, **Szene**, **Einstellen**, **Verlauf**.

### Reiter Live

Ganz oben: die Phase (siehe [Grundbegriffe → Phasen](concepts.md#phasen)) und der Grund in
Klartext, z. B. „Außerhalb Zeitfenster (21:10–07:30)“. Darunter eine Kette von Prüfungen – grün =
in Ordnung, rot = blockiert:

| Zeile | Zeigt |
|---|---|
| **Sensoren** | belegt/leer, Personenzahl, jeder Sensor mit Zustand. „Test: …“, wenn ein Test die Sensoren überschreibt. |
| **Automatik** | **an**, **SbL global pausiert** oder **Zone aus**. |
| **Zeitfenster** | Das aktuelle Fenster, **ganztags** (immer schalten) oder **Zeitfenster global aus**. |
| **Lichtsensor** | Wert und Schaltpunkt: dunkel / hell / **kein Messwert – es gilt nur das Zeitfenster**. |
| **Haus-Zustand** | Aktiver Zustand, die tatsächlich benutzte Szene (→ Szene …), **gesperrt**, **keine Lichter** oder bei Türen **gibt nur Tickets weiter**. Ein Hinweis zeigt Ersatz-Szenen („„film“ nicht eingestellt → idle“). |
| **Ticket** | **gültig, noch …** (mit Quelle), **fehlt (Pflicht)** oder **keins**. |
| **Verzögerung** | Laufende Ein-/Ausschaltverzögerung mit Restzeit, sonst **läuft nicht**. |
| **Licht** | **an – Szene „…“** mit den Lampen, die SbL geschaltet hat, **vorbereitet (gedimmt)**, **von Hand ausgeschaltet – Pause** oder **aus**. |
| **Mitwandern** | Natürliches Licht: an welchem Platz, **zuletzt …**, **klingt aus (Raum leer)**, **kein Platz belegt → volle Szene** und die vorhandenen Plätze/Türen. |
| **Dimm-Knopf** | **… % der Szene**, **gemerkt bis …**, Knopf **zurück auf Szene**. |
| **Wecklicht** | **nächstes Mal …**, **läuft · … % · voll um …**, **fertig – hält bis zum Zustandswechsel**; Knöpfe **Test (1 min)** und **Abbrechen**. |

Danach der Abschnitt **Radar** (falls vorhanden) und zwei Knöpfe:

- **Raum aus (n)** – schaltet die leuchtenden Lampen dieses Raums aus.
- **Alles aus (n)** – schaltet alle leuchtenden Lampen aller Zonen aus (mit Rückfrage).

**Testen** (Administratoren):

| Knopf | Was er tut |
|---|---|
| **Präsenz an** / **Präsenz aus** | Überschreibt die Sensoren – so kannst du Abläufe vom Sofa aus durchspielen. |
| **Sensoren** | Beendet das Überschreiben; die echten Sensoren zählen wieder. |
| **Ticket** | Gibt der Zone ein Ticket (Ticket-Dauer der Zone). |
| **Licht an** | Schaltet sofort die Szene des aktuellen Zustands ein (wie `sbl.activate_zone`). |
| **Reset** | Schaltet die Zone aus, löscht Timer, Ticket, Pause, Test-Präsenz und Test-Zustand. |

### Reiter Szene

<!-- Screenshot: Zonen-Panel, Reiter Szene -->

| Element | Was es tut |
|---|---|
| Profil-Umschalter | Nur wenn es Profile gibt: **Normal** oder ein Profil. Änderungen landen dann in der Version dieses Profils. „jetzt“ markiert das aktive. |
| **Zustand wählen** | Alle Zustände mit dem, was sie tun: **n an**, **gesperrt**, **keine Szene**, „→ …“ (nutzt eine andere Szene), **+n fremd** (Lampen aus anderen Räumen). „jetzt“ markiert die laufende Szene. |
| **„…“ bearbeiten** | Die Lampen leuchten jetzt wie die Szene. Stell sie ein, dann **Fertig – speichern** (oder **Abbrechen**). Gespeichert wird genau so, wie sie dann leuchten. Bei Unterzonen wird nur gespeichert, was anders ist als in der Szene des Raums. |
| **▶ vorführen** | Zeigt die Szene auf den Lampen, ohne zu bearbeiten. |
| **🧪 als Test-Zustand** | Die Zone schaltet ab jetzt mit diesem Zustand, wie im Alltag (Sensoren, Ticket, Zeiten). Max. 30 min; **Beenden** hört auf. |
| **Lampen dieser Szene:** | **eigene Einstellung** oder **wie „…“** (Lampen der Szene eines anderen Zustands nehmen). Beim Wechsel auf „wie …“ werden die eigenen Lampen-Einstellungen der Szene gelöscht (mit Rückfrage). |
| Profil-Hinweis | „Für „…“ gibt es eine eigene Version dieser Szene“ mit **Version löschen**, oder „Für „…“ gilt hier die normale Szene“. |
| Lampen-Karten | Symbol antippen schaltet die Lampe jetzt (nicht gespeichert). Karte aufklappen zeigt die Regler (beim Bearbeiten) und **Art / Symbol**. |
| **Lampen aus anderen Räumen** / **+ Lampe aus anderem Raum …** | Beim Bearbeiten Lampen aus anderen Bereichen in die Szene aufnehmen, z. B. eine Flurlampe. |

Ein gesperrter Zustand zeigt „„…“ ist gesperrt: Licht bleibt aus. Freigeben im Zonen-Editor unter
„Szenen“.“

### Reiter Einstellen

Schnelle Einstellungen der Zone; Änderungen gelten sofort. Alles Weitere (Sensoren, Szenen,
Nachbarn) steht im Editor.

| Feld | Entspricht im Editor |
|---|---|
| **Automatik für diese Zone** | Zone an/aus (auch die Schalter-Entity der Zone). |
| **Einschaltverzögerung** | **Einschaltverzögerung** |
| **Ausschaltverzögerung** | **Ausschaltverzögerung** |
| **Ausschalten im Schlafmodus** | **… im Schlafmodus** |
| **Ausschalten bei Übergabe** | **… bei Übergabe** |
| **Ticket-Dauer (Geber)** | **Ticket-Dauer (Geber)** – nur bei Ticket-Pflicht. |
| **Ticket für Nachbarn** | **Ticket-Dauer** im Reiter Nachbarn – nur, wenn die Zone Nachbarn hat. |
| **Vorbereiten auf** | **Vorbereiten auf** – nur, wenn die Zone Nachbarn hat. 0 = aus. |

### Reiter Verlauf

Das Protokoll der Zone seit dem letzten Neustart (bis zu 80 Einträge pro Zone, neueste oben):
Präsenz, Licht an/aus mit Szene und Lampenzahl, Gründe fürs Nicht-Einschalten, Tickets, Übergaben,
Tests, Wecklicht und Anlassen.

## Lampenansicht

Tipp eine Lampe auf der Karte an. Die Ansicht steuert genau diese Lampe:

| Element | Was es tut |
|---|---|
| Lampen-Knopf | Lampe ein/aus (**Antippen schaltet ein/aus**). |
| **Helligkeit** | 1–100 %. |
| **Weißton** | Von **warm** bis **kalt** (im Bereich der Lampe). |
| **Favoriten** | Farb- und Weißton-Favoriten (gelten für alle Lampen). **Aktuelle Farbe merken** fügt die aktuelle Farbe hinzu; über **bearbeiten** entfernst du Favoriten. |
| **Farbe** | Farbrad und **Farbe genau wählen**. |
| **Effekt** | Effekte der Lampe, falls sie welche hat. |
| **Art / Symbol auf der Karte** | Symbol auf der Karte (Administratoren). |
| **So in Szene „…“ (…) übernehmen** | Speichert das aktuelle Aussehen der Lampe in die laufende Szene dieser Zone – oder einer anderen Zone, die gerade belegt ist oder leuchtet (z. B. eine Lampe, die ins Schlafzimmer strahlt). Nicht möglich, wenn die laufende Szene gesperrt ist. Bei aktivem Profil landet es in dessen Version. |
| **In Szenen von** | Zonen, deren Szenen diese Lampe nutzen. |

Änderungen in der Lampenansicht gelten nur jetzt. SbL stellt die Lampe beim nächsten Schalten
wieder nach der Szene ein – außer du übernimmst sie in die Szene.
