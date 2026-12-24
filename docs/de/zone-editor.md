# Zonen-Editor

[← Dokumentation](README.md)

Den Editor öffnest du mit dem runden **+**-Knopf auf der Karte (**Neue Zone**), mit dem Stift im
Zonen-Panel (**Bearbeiten**) oder mit ✎ auf einer Zonen-Karte, während **Karten verschieben** aktiv
ist. Den Editor können nur Administratoren benutzen.

Er hat vier Reiter: **Allgemein**, **Verhalten**, **Nachbarn** und **Szenen**. Ein Punkt (•) hinter
dem Titel heißt: ungespeicherte Änderungen. Gespeichert wird erst mit **Speichern**; **Abbrechen**
fragt nach, bevor Änderungen verworfen werden. Wird eine Zone gelöscht, gehen ihre Lichter aus.

Die Standardwerte unten stammen aus `const.py` (`default_zone` und `DEFAULT_SETTINGS["defaults"]`)
und aus `frontend/pages/page-zone-editor.js`. Die Zeiten einer neuen Zone kommen aus
**Einstellungen → Karte & Standards → Standardwerte für neue Zonen**.


## Reiter Allgemein

### Grunddaten

| Feld | Was es tut | Standard / typisch |
|---|---|---|
| **Home-Assistant-Bereich** | Nur bei Räumen. Die Lampen des Raums kommen aus genau diesem Bereich. Bereiche, die schon ein anderer Raum nutzt, sind markiert („schon Raum …“). Hast du nie einen gewählt, rät SbL den Bereich über den Namen („Bisher über den Namen erkannt. Mit dem Speichern wird der Bereich fest eingetragen.“). | – |
| **Name** | Name auf der Karte, im Panel und im Gerätenamen (`SbL <Name>`). Beim ersten Speichern entsteht daraus die Zonen-id. | Pflicht |
| **Symbol (mdi:…)** | Material-Design-Symbol der Zonen-Karte. | `mdi:texture-box`; Türen `mdi:door`; Unterzonen `mdi:sofa-single-outline` |
| **Raum** / **Tür** / **Unterzone** | Zonentyp, siehe [Grundbegriffe → Zonen](concepts.md#zonen). | Raum |
| **Gehört zu Raum** | Nur bei Unterzonen: der Raum, in dem sie liegt. | – |

### Aus dem Bereich übernehmen

Erscheint bei einem **neuen Raum**, sobald du einen Bereich gewählt hast. Die Karte listet Lampen,
Präsenzmelder, Lichtsensor und Feuchtesensor des Bereichs; hak an, was du willst, und tipp auf
**Übernehmen**:

| Gefunden | Was **Übernehmen** einträgt |
|---|---|
| Lampen | Grundszenen: *Idle* 100 % warmweiß (3000 K), *Awake* 40 % (2700 K, 8 s Übergang), *Sleep* aus, *Not Home*/*Off* gesperrt, eigene Zustände „wie Idle“ (Ersatz *Idle*). Lampen, die nur an/aus können, werden einfach eingeschaltet. |
| Präsenz | Die angehakten Sensoren unter **Präsenz-Sensoren**. Bevorzugt werden Belegungs-/Präsenzmelder; gibt es keine, Bewegungsmelder oder Radar-Zähler („Zielanzahl“/„target“). |
| Lichtsensor | Lichtsensor des Raums, **Schaltpunkt** 30 lx. |
| Luftfeuchtigkeit (optional, standardmäßig ohne Häkchen) | Anlass-Regel: Licht/Lüfter anlassen ab 70 %, aus unter 63 %, max. 2 h. Gehalten werden Schalter (Name enthält „Schalter“/„switch“), sonst alle Lampen. |

Danach ist alles einzeln änderbar; angelegt wird die Zone erst mit **Speichern**.

### Unterzone einrichten (neue Unterzonen)

| Feld | Was es tut |
|---|---|
| **Sensor** | Präsenzmelder der Unterzone. Sensoren aus dem Bereich des Raums stehen oben. |
| **Lampen aus …, die die Unterzone schaltet** | Hak die Lampen des Raums an, die die Unterzone steuern soll. Angehakte Lampen bekommen in jedem Zustand die aktuelle Szene des Raums als Startwert (im Reiter **Szenen** änderbar). Alle anderen Lampen schaltet weiter der Raum. |

### Tür einrichten (neue Türen)

| Feld | Was es tut | Standard |
|---|---|---|
| **Welche Räume verbindet die Tür?** | Die Nachbarn, die ein Ticket bekommen (dasselbe wie Reiter **Nachbarn**). Meist verbindet eine Tür zwei Räume. | – |
| **Sensor** | Präsenzmelder der Tür. Sensoren aus den gewählten Räumen stehen oben. | – |
| **Ticket-Dauer** | So lange dürfen die Nachbarn nach dem Betreten einschalten. | 20 s bei neuen Türen |
| **Vorbereiten auf** | Helligkeit zum Vorschalten der Nachbarn; 0 = aus. | 30 % bei neuen Türen |

> Wählst du bei einer neuen Zone den Typ **Tür**, setzt der Editor Ticket-Dauer 20 s und
> Vorbereiten 30 % – unabhängig von den Standardwerten in den Einstellungen.

### Präsenz-Sensoren

| Feld | Was es tut | Standard |
|---|---|---|
| **+ Sensor hinzufügen (Name oder Entity suchen)** | Fügt einen Sensor hinzu. Angeboten werden Präsenz-/Belegungs-/Bewegungsmelder und Zähl-Sensoren. | – |
| **belegt ab** … **(zählt Personen)** | Nur bei Zahlen-Sensoren: Ab diesem Wert ist die Zone belegt. Der Wert zählt zugleich als Personenzahl. | 1 |

Mehrere Sensoren: belegt, sobald einer meldet. Für zählende Radar-Sensoren schalte am Radar die
Mehrfachziel-Verfolgung ein.

### Haus-Zustand

| Feld | Was es tut | Standard |
|---|---|---|
| **Eigene Zustands-Entity (leer = global: …)** | Eine eigene Zustands-Entity nur für diese Zone (`input_text`, `input_select`, `select`). Nur nötig, wenn diese Zone einen eigenen Zustand hat, z. B. ein Kinderzimmer, das schon schläft. | leer = global |

### Funktionen

Schalte nur ein, was diese Zone braucht. Eine ausgeschaltete Funktion blendet ihre Felder aus und
wirkt nicht; eingeschaltete Funktionen bekommen ihre Einstellungen im Reiter **Verhalten**
(Nachbarn: eigener Reiter) und stehen vorne im Tab **Einstellen** des Zonen-Panels – jeweils mit
**?** für die Erklärung.

![Funktionen im Zonen-Editor](../screenshot-zone.png)

| Funktion | Was sie tut |
|---|---|
| **Licht wandert mit** | Lampen in deiner Nähe leuchten voll, entfernte werden gedimmt. |
| **Ausklingen** | Wird der Raum leer, erst gedimmt, dann nach der Ausschaltverzögerung aus. |
| **Dimm-Knopf** | Ein Drehknopf dimmt alle Lichter im Raum gemeinsam. |
| **Anlassen bei Luftfeuchtigkeit** | Lüfter oder Lampe bleibt an, solange es feucht ist. |
| **Wecklicht** | Sonnenaufgang vor dem Wecken. |
| **Lichtsensor** | Auch außerhalb des Zeitfensters an, wenn es im Raum dunkel ist. |
| **Ticket** | Schaltet nur ein, wenn vorher eine Tür betreten wurde – gegen Fehlschaltungen. |
| **Eigene Ausschaltzeiten (Schlafen, Raumwechsel)** | Ohne: Es gilt immer die normale Ausschaltverzögerung. |
| **Nachbarn** | Beim Betreten bekommen Nachbarräume ein Ticket und gehen gedimmt vor. Bei Türen immer an. |
| **Eigener Haus-Zustand** | Diese Zone folgt einer eigenen Zustands-Entity (z. B. Kinderzimmer schläft schon). |
| **Eigenes Licht** | Nur bei Türen: Die Tür hat eigene Lampen (z. B. Flurlicht). Dann gibt es Szenen, Zeitfenster und Lichtsensor. Ausschalten entfernt die Lampen aus den Szenen der Tür (nach Rückfrage). |

Unterzonen haben keine eigenen Funktionen: Sie übernehmen Zeitfenster, Funktionen und
Haus-Zustand vom Raum. Zonen aus älteren Versionen werden automatisch übernommen – was schon
benutzt wurde, ist eingeschaltet, am Verhalten ändert sich nichts.

Tipps zum Nachstellen: [Einstellungen optimieren](tuning.md).

## Reiter Verhalten

### Zeiten

| Feld | Was es tut | Standard |
|---|---|---|
| **Einschaltverzögerung** | So lange muss Präsenz anliegen, bevor das Licht angeht. 0 = sofort; gegen Fehlauslöser höher. | 0 s |
| **Ausschaltverzögerung** | So lange bleibt das Licht nach dem letzten Präsenz-Signal an. | 60 s |
| **… im Schlafmodus** | Ausschaltzeit im Zustand `sleep` (länger, damit nachts nichts ausgeht). | 300 s |
| **… bei Übergabe** | Ausschaltzeit, wenn ein Nachbarraum über eine Tür einschaltet. | 10 s |

Die **Nachlaufzeit in diesem Zustand** einer Szene und der **Nachlauf (min)** eines Zustands
(Einstellungen → Zustände) gehen diesen Werten vor – siehe
[So entscheidet SbL](concepts.md#so-entscheidet-sbl).

### Zeitfenster

Bei Türen ohne eigene Lampen ausgeblendet.

| Auswahl | Was es tut | Standard |
|---|---|---|
| **Globales Zeitfenster** | Der Raum schaltet im globalen Zeitfenster (Einstellungen → **Zeit & Licht**), außerhalb nur, wenn sein Lichtsensor Dunkelheit meldet. | gewählt |
| **Immer schalten** | Der Raum schaltet rund um die Uhr (z. B. ohne Fenster). Zeitfenster und Lichtsensor gelten hier nicht. | – |

### Lichtsensor (dieser Raum)

Sichtbar, wenn **Globales Zeitfenster** gewählt ist.

| Feld | Was es tut | Standard |
|---|---|---|
| **Auch außerhalb des Zeitfensters einschalten, wenn es hier dunkel ist** | Schaltet den Lichtsensor ein. | aus |
| **Lichtsensor** | Ein Helligkeitssensor (`lx`). Nutzt der Raum den Sensor eines anderen Raums mit (eingestellt unter Einstellungen → Zeit & Licht), steht hier „Nutzt den Lichtsensor von …“. | – |
| **Schaltpunkt** | Unter diesem Wert (lx) geht der Raum auch außerhalb des Zeitfensters an. | 30 lx |

Meldet der Sensor nichts, gilt nur das Zeitfenster. Ist das Licht an, wird nicht mehr geprüft.

### Anlassen bei hoher Luftfeuchtigkeit

Nur bei Räumen.

| Feld | Was es tut | Standard |
|---|---|---|
| **Gewählte Lampen/Schalter anlassen, solange der Sensor über der Schwelle liegt (z. B. Lüfter am Lichtschalter)** | Schaltet die Anlass-Regel ein. | aus |
| **Sensor (Luftfeuchte)** | Der Sensor, auf den SbL schaut. | – |
| **Anlassen ab über** | Über diesem Wert beginnt das Anlassen. | 70 % |
| **Wieder aus unter** | Unter diesem Wert endet es. | 63 % |
| **Höchstens** | Höchstdauer. | 120 min |
| **Diese bleiben an:** | Lampen, die anbleiben. Die Liste zeigt die Lampen des Raums und der Szenen. | – |

> Die Liste kann auch `switch.*`-Entities anbieten. SbL selbst schaltet nur `light.*`-Entities;
> aus dem Code geht nicht klar hervor, ob ein Schalter in dieser Liste je gehalten wird – nimm hier
> besser Lampen.

### Natürliches Licht

Nur bei Räumen.

| Feld | Was es tut | Standard |
|---|---|---|
| **Licht wandert mit** | Lampen nahe dem belegten Platz (Unterzone oder Tür) leuchten wie in der Szene, entferntere werden gedimmt. Braucht Unterzonen oder Türen innerhalb der Raumkarte und Lampen-Positionen auf der Karte. | an |
| **Entfernte Lampen** | Anteil der Szenen-Helligkeit für die entferntesten Lampen. 100 % = nicht dimmen. | 30 % |
| **Reichweite** | Bis zu dieser Entfernung auf der Karte (px) wird nach und nach gedimmt. | 450 px (100–1200) |
| **Mitwandern in diesen Zuständen** | Ohne Häkchen gilt in diesem Zustand die volle Szene im ganzen Raum (z. B. bei *Arbeiten*). Das Ausklingen beim Verlassen bleibt. | alle angehakt |
| **Ausklingen beim Verlassen** | Wird der Raum leer, dimmt das Licht sanft herunter und geht erst nach der Ausschaltverzögerung aus. | an |
| **Helligkeit beim Ausklingen** | Anteil der Helligkeit beim Ausklingen. | 40 % (5–90) |

### Dimm-Knopf

Nur bei Räumen.

| Feld | Was es tut | Standard |
|---|---|---|
| **Drehknopf dimmt alle Lichter im Raum** | Schaltet den Knopf ein. | aus |
| **Knopf (Aktions-Sensor oder Ereignis)** | `sensor.…_action` oder eine `event.*`-Entity. „Jetzt: …“ zeigt den letzten Wert. | – |
| **Schritt pro Rastung** | Änderung pro Dreh-Schritt. | 10 % (2–25) |
| **Merkzeit** | So lange nach dem Ausschalten geht der Raum wieder gedimmt an. | 30 min (0–120) |

### Wecklicht

Nur bei Räumen.

| Feld | Was es tut | Standard |
|---|---|---|
| **Wecklicht an (Sonnenaufgang)** | Schaltet das Wecklicht ein. | aus |
| **Start** | Beginn des Sonnenaufgangs. | 04:30 |
| **Volle Helligkeit um** | Ende des Sonnenaufgangs; „Dauer: … min“ wird angezeigt. | 05:00 |
| **Tage** | Wochentage, an denen es läuft. | Mo–Fr |
| **Lampen und Versatz** | Lampen anhaken; **startet nach** … min lässt eine Lampe später starten. | keine |
| **Endfarbe** | Farbe am Ende; Vorlagen **Warmweiß**, **Weich**, **Neutral**, **Tageslicht**. | Warmweiß |
| **Endhelligkeit** | Helligkeit am Ende. | 100 % (10–100) |
| **Nur wecken bei Haus-Zustand** | Nur starten, wenn der Haus-Zustand dieser ist; **egal** = immer. | `sleep` |
| **Halten ohne Zustandswechsel** | So lange hält das Licht nach dem Ende, wenn sich der Haus-Zustand nicht ändert. | 120 min (10–240) |
| **Nicht wecken, wenn …** | Kalender, `input_boolean`- oder `binary_sensor`-Entities (über **Kalender oder Schalter hinzufügen …**). Ist eine an (Zustand `on`, `true` oder `home`), gibt es an dem Tag kein Wecklicht. | – |
| **Stichwort** | Nur bei Kalendern: nur Termine zählen, die dieses Wort enthalten (im Titel oder in der Beschreibung); leer = jeder Termin. | leer |

### Ticket

| Feld | Was es tut | Standard |
|---|---|---|
| **Nur mit Ticket einschalten** | Die Zone schaltet nur ein, wenn vorher eine Tür betreten wurde oder der Ticket-Geber ausgelöst hat. | aus |
| **Zusätzlicher Ticket-Geber (optional)** | Eine Entity (meist ein Tür- oder Präsenzmelder). Wechselt sie auf `on`, bekommt die Zone ein Ticket. | – |
| **Ticket-Dauer (Geber)** | Ticket-Länge von diesem Geber (auch Standard für `sbl.grant_ticket`). | 30 s |

## Reiter Nachbarn

Titel: **Wer bekommt ein Ticket, wenn „…“ betreten wird?**

| Feld | Was es tut | Standard |
|---|---|---|
| Häkchen bei den Zonen | Die Zonen, die ein Ticket (und das Vorbereiten) bekommen, wenn diese Zone belegt wird. | keine |
| **Ticket-Dauer** | So lange dürfen die Nachbarn nach dem Betreten einschalten. | 30 s (Türen: 20 s) |
| **Vorbereiten auf** | Nachbarn mit dieser Helligkeit vorschalten; **aus** bei 0 %. | 15 % (Türen: 30 %) |

Die Karte **Diese Zone bekommt Tickets von** zeigt alle Zonen, die diese Zone als Nachbarn haben.

## Reiter Szenen

Bei Türen ohne eigene Lampen ausgeblendet. Oben gibt es pro Zustand einen Knopf; gesperrte Zustände
zeigen ⛔, andere die Anzahl der Lampen.

| Feld | Was es tut | Standard |
|---|---|---|
| **In diesem Zustand nicht einschalten** | Gesperrt: Die Zone schaltet nicht ein. Ist sie beim Wechsel in diesen Zustand an, geht das Licht aus. | *Not Home*, *Off*: an |
| **Übergangszeit** | Überblendzeit beim Einschalten der Szene. | *Idle* 1 s, *Sleep* 2 s, sonst 0–1 s |
| **Nachlaufzeit in diesem Zustand** | So lange bleibt das Licht an, wenn der Raum in diesem Zustand leer ist; leer/0 = Ausschaltzeit des Raums (bei *sleep*: **… im Schlafmodus**). | leer |
| **Ohne eigene Lichter: Szene von** | Hat diese Szene keine aktiven Lampen, nimmt SbL die Lampen des gewählten Zustands. | – |

### Lichter in „…“

Jede Lampenzeile:

| Element | Was es tut |
|---|---|
| Häkchen (**aktiv**) | Ohne Häkchen: Die Lampe gehört zur Szene, ist aber aus (praktisch bei Unterzonen). |
| **Helligkeit … %** | 1–100 %. |
| **Farbe lassen** / **Weißton** / **Farbe** | Aktuelle Farbe der Lampe lassen, Weißton in Kelvin (im Bereich der Lampe) oder eine RGB-Farbe. Nur, was die Lampe kann. |
| Löschen | Nimmt die Lampe aus der Szene. |

**Lampen aus anderen Räumen** zeigt Lampen dieser Szene, die eigentlich zu einem anderen Raum
gehören.

| Knopf | Was er tut |
|---|---|
| **+ Licht hinzufügen** | Fügt eine `light.*`-Entity hinzu (mit aktueller Helligkeit/Farbe, wenn sie an ist, sonst 80 %). |
| **Wie jetzt übernehmen** | Übernimmt den aktuellen Zustand aller Lampen dieser Szene aus Home Assistant. |
| **Vorschau** | Schaltet die Lampen sofort so, wie hier eingestellt (ohne zu speichern). |

Profil-Versionen von Szenen bearbeitest du nicht hier, sondern im Panel im Reiter **Szene** – siehe
[Panel und Karte](panel-and-map.md#reiter-szene).
