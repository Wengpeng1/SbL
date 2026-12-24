# Grundbegriffe

[← Dokumentation](README.md)

Diese Seite erklärt die Bausteine von SbL und wie sie zusammenspielen. Der letzte Abschnitt,
[So entscheidet SbL](#so-entscheidet-sbl), geht eine Entscheidung Schritt für Schritt durch.

## Kurz erklärt

| Begriff | In einem Satz |
|---|---|
| Zone | Ein Raum, ein Teil eines Raums (Unterzone) oder eine Tür, den SbL steuert. |
| Raum | Der normale Zonentyp: hat Sensoren, Lampen und Szenen. |
| Unterzone | Ein Platz im Raum (Couch, Tisch). Ändert nur einige Lampen ihres Raums, solange sie belegt ist. |
| Tür | Ein Türbereich (auch Durchgang oder Treppe). Wer ihn betritt, gibt den Nachbarzonen ein Ticket und kann sie gedimmt vorschalten. |
| Ticket | Kurze Erlaubnis für eine Zone, einzuschalten. Nur nötig bei **Nur mit Ticket einschalten**. |
| Vorbereiten | Nachbarräume gehen schon gedimmt an, sobald du eine Tür betrittst. |
| Übergabe | Schaltet ein Nachbarraum über eine Tür ein, geht der Raum, den du verlassen hast, schneller aus. |
| Haus-Zustand | Der Modus der Wohnung, z. B. *Idle*, *Sleep*, *Not Home*. Wählt die Szene. |
| Szene | Lampen, Helligkeit und Farbe einer Zone in einem Haus-Zustand. |
| Profil | Andere Szenen, solange ein Auslöser zutrifft (z. B. Besuch ist da). |
| Natürliches Licht | Lampen bei deinem Platz leuchten hell, entferntere werden gedimmt. |
| Ausklingen | Wird der Raum leer, dimmt das Licht erst herunter und geht später aus. |
| Anlassen | Gewählte Lampen bleiben an, solange ein Sensor (z. B. Luftfeuchte) über einer Schwelle liegt. |
| Wecklicht | Ein Sonnenaufgang am Morgen, bevor du aufwachst. |
| Lichtsensor / Schaltpunkt | Außerhalb des Zeitfensters geht ein Raum trotzdem an, wenn es dunkler als der Schaltpunkt ist. |
| Zeitfenster | Die Tageszeit, in der Räume einschalten (nach Sonne oder feste Uhrzeit). |
| Personenzahl | Anzahl Personen, die Zähl-Sensoren (z. B. Radar) melden. |

## Zonen

Jede Zone hat einen von drei Typen (Zonen-Editor → **Allgemein**):

- **Raum** – der Normalfall. Ein Raum kann mit einem Home-Assistant-Bereich verbunden sein; seine
  Lampen kommen dann genau aus diesem Bereich (**Home-Assistant-Bereich**).
- **Unterzone** – liegt in einem Raum (**Gehört zu Raum**). Siehe [Unterzonen](#unterzonen).
- **Tür** – ein Türbereich mit eigenem Präsenzmelder; mit der Funktion **Eigenes Licht** kann sie
  eigene Lampen haben. Siehe [Türen und Tickets](#türen-und-tickets).

Räume und Unterzonen bekommen ein eigenes Home-Assistant-Gerät mit Entities
([Entities und Dienste](entities-and-services.md)). Türen nicht.

Jede Zone hat eine **id**, die beim ersten Speichern aus dem Namen entsteht (klein geschrieben,
Umlaute ausgeschrieben, andere Zeichen werden zu `_`, z. B. *Wohnzimmer* → `wohnzimmer`,
*Küche* → `kueche`). Die id steht im Panel unter dem Zonennamen und wird bei den Diensten als
`zone_id` gebraucht. Wenn du die Zone später umbenennst, bleibt die id gleich.

### Präsenz und Personenzahl

Eine Zone kann mehrere Präsenzmelder haben. Sie ist **belegt, sobald einer meldet**.

- Ein/Aus-Sensoren (`binary_sensor`, `input_boolean`, `switch`, `light`, `fan` oder jede Entity
  mit Zustand `on`/`off`) gelten bei `on` als belegt.
- Zahlen-Sensoren (z. B. „Zielanzahl“ eines Radars) gelten als belegt, wenn der Wert mindestens
  **belegt ab** erreicht (Standard 1). Ihr Wert ist zugleich die Personenzahl.
- Sensoren mit `unavailable` oder `unknown` werden übergangen. Sind *alle* Sensoren einer Zone
  nicht erreichbar, behält SbL den letzten Wert – ein kurzer Funkaussetzer schaltet dein Licht
  nicht aus.

Die **Personenzahl** einer Zone ist der höchste Wert aller aktiven Sensoren (mindestens 1, wenn
belegt). Sie steht im Reiter **Live** und im Personen-Sensor der Zone. Sie dient nur zur Anzeige:
SbL schaltet das Licht nicht nach der Personenzahl.

## Haus-Zustände

Der Haus-Zustand entscheidet, welche Szene eine Zone nimmt. SbL liest ihn aus einer Entity:

- Standard ist `select.sbl_active_state` (von SbL angelegt; die Optionen sind die Namen deiner
  Zustände).
- Oder deine eigene Entity (**Einstellungen → Allgemein → Woher kommt der Zustand?**), z. B. ein
  `input_select`, `input_text` oder `select`, das deine Automationen setzen.
- Eine einzelne Zone kann eine eigene Entity haben (Zonen-Editor → **Allgemein → Haus-Zustand**),
  z. B. ein Kinderzimmer, das schon schläft.

Fest eingebaut sind `idle`, `awake`, `sleep`, `nothome` und `off`. Sie lassen sich nicht löschen.
Eigene Zustände (z. B. `film`, `arbeiten`, `party`) legst du in **Einstellungen → Zustände** an.

Der Wert der Entity wird mit der **id** oder dem **Namen** eines Zustands verglichen
(Groß/Klein egal). Ist die Entity `unknown`/`unavailable` oder leer, nimmt SbL die
**Ersatz-Szene für unbekannte Zustände** (Standard `idle`). Ein Wert, der nicht als Zustand
angelegt ist, wird trotzdem als id benutzt (klein geschrieben, Leerzeichen werden zu `_`) – dann
greift die Ersatz-Kette unten.

Der Zustand `sleep` hat eine Besonderheit: Eine Zone nimmt darin ihre Ausschaltzeit
**… im Schlafmodus** (länger, damit nachts nichts ausgeht).

## Szenen und Ersatz-Szenen

Eine Szene gehört zu einer Zone und einem Zustand und enthält:

- die Lampen mit Helligkeit und entweder Weißton (Kelvin) oder RGB-Farbe (oder „Farbe lassen“),
- eine **Übergangszeit** in Sekunden,
- optional eine **Nachlaufzeit in diesem Zustand** (Minuten),
- optional **In diesem Zustand nicht einschalten** (gesperrt),
- optional **Ohne eigene Lichter: Szene von** einem anderen Zustand.

Welche Szene gilt? SbL sucht in dieser Reihenfolge:

1. Ist ein [Profil](#profile) aktiv und hat die Zone eine Profil-Version dieser Szene, dann die.
2. Die eigene Szene der Zone für den Zustand.
3. Die **Ersatz-Szene** des Zustands (Einstellungen → Zustände), falls die Zone dafür eine Szene hat.
4. Die allgemeine **Ersatz-Szene für unbekannte Zustände** (Einstellungen → Allgemein).
5. Nichts → die Zone schaltet nicht ein („Keine Lichter für Zustand … eingestellt“).

Innerhalb der gewählten Szene gilt: Hat sie keine aktiven Lampen, aber **Ohne eigene Lichter:
Szene von** ist gesetzt, nimmt SbL die Lampen der anderen Szene.

**Gesperrte** Szenen (Standard bei *Not Home* und *Off*) schalten die Zone nie ein. Ist eine Zone
an, wenn der Haus-Zustand auf einen gesperrten wechselt, geht ihr Licht aus.

## Unterzonen

Eine Unterzone (zum Beispiel die Couch im Wohnzimmer) hat einen eigenen Sensor. Leuchtet der Raum
und ist die Unterzone belegt (nach ihrer Einschaltverzögerung), wird ihre Szene über die Szene des
Raums gelegt:

- sie ändert nur die Lampen, die sie selbst einstellt; alle anderen bleiben wie im Raum,
- eine Lampe, die in der Unterzonen-Szene ausgeschaltet (nicht aktiv) ist, geht aus,
- stellen zwei belegte Unterzonen dieselbe Lampe ein, gewinnt die hellere Einstellung.

Eine Unterzone schaltet nie selbst ein: Ist der Raum aus, wartet sie („… ist aus – wartet auf den
Raum“). Wird die Unterzone leer, kommt nach ihrer Ausschaltverzögerung wieder die Szene des Raums.
Unterzonen folgen Haus-Zustand, Zeitfenster und Lichtsensor ihres Raums.

Speicherst du Szenen einer Unterzone im Panel, wird nur gespeichert, was anders ist als in der
Szene des Raums.

## Türen und Tickets

Eine Tür ist ein Türbereich, Durchgang oder eine Treppe mit eigenem Präsenzmelder. Im Zonen-Editor, Reiter
**Nachbarn**, hakst du an, welche Zonen beim Betreten ein Ticket bekommen (meist verbindet eine Tür
zwei Räume).

Wenn jemand die Tür betritt:

1. Jeder Nachbar bekommt ein **Ticket** für die **Ticket-Dauer** (Sekunden).
2. Steht **Vorbereiten auf** über 0 %, geht jeder Nachbar, der aus und leer ist, gedimmt an: die
   Lampen seiner aktuellen Szene, aber höchstens mit dieser Helligkeit. Das passiert nur, wenn der
   Nachbar einschalten dürfte (Zeitfenster, Lichtsensor, Zustand nicht gesperrt, Lampen vorhanden).
3. Betritt niemand den vorbereiteten Raum, bevor das Ticket abläuft, geht er wieder aus
   („nicht betreten“).
4. Bestätigt der Sensor im Raum die Präsenz, geht die volle Szene an (bei einem vorbereiteten Raum
   wird die Einschaltverzögerung auf 0,3 s verkürzt).

Eine Tür ohne eigene Lampen gibt nur Tickets und das Vorbereiten weiter. Du kannst einer Tür aber
eigene Lampen geben (**Tür hat eigene Lampen**); dann verhält sie sich wie ein kleiner Raum.

Auch Räume können Nachbarn haben (Reiter **Nachbarn**): Wird ein Raum belegt, gibt er seinen
Nachbarn auf die gleiche Weise Tickets und bereitet sie vor.

### Ticket-Pflicht

Mit **Nur mit Ticket einschalten** schaltet eine Zone nur ein, wenn sie ein gültiges Ticket hat
(oder vorbereitet ist). Tickets kommen von:

- einer Tür (oder einem Raum), die diese Zone als Nachbarn hat,
- dem **Zusätzlicher Ticket-Geber (optional)** – eine beliebige Entity; wechselt sie auf `on`,
  bekommt die Zone ein Ticket für die **Ticket-Dauer (Geber)**,
- dem Dienst `sbl.grant_ticket` oder dem Test-Knopf **Ticket**.

Das verhindert Fehlschaltungen, z. B. durch Haustiere oder ein Radar, das durch die Wand misst. Ist
das Licht an, braucht die Zone kein Ticket mehr.

### Übergabe

Schaltet eine Zone ein, sucht SbL die Zonen, die über eine Tür mit ihr verbunden sind (Zonen, die
gemeinsam in den Nachbarn derselben Tür stehen, und die Tür selbst). Jede dieser Zonen, die
**leuchtet und leer ist**, bekommt einen kürzeren Ausschalt-Timer: ihre Zeit **… bei Übergabe**
(Standard 10 s). Das Licht wandert mit; der Raum, den du verlassen hast, wird schnell dunkel. Ist in
einem Raum noch jemand, bleibt dort das Licht an – zwei Personen in zwei Räumen stören sich nicht.

## Profile

Ein Profil (Einstellungen → **Profile**) hat einen **Auslöser (Entity)** und einen Zustand
(**wenn Zustand**, Standard `home`). Solange die Entity diesen Zustand hat (Groß/Klein egal), ist
das Profil aktiv und seine Szenen gelten. Beispiel: `person.guest` ist `home` → Szenen „mit Besuch“.

- Profil-Szenen sind pro Zone und Zustand freiwillig. Wo keine existiert, gilt die normale Szene.
- Profil-Szenen legst du im Panel an, Reiter **Szene**: oben im Umschalter das Profil wählen
  (**Normal** / deine Profile), dann die Szene bearbeiten und speichern.
- Treffen mehrere Profile zu, gewinnt das erste in der Liste.
- Beginnt oder endet ein Profil, stellen leuchtende Zonen sofort auf die passende Szene um.

## Natürliches Licht (Licht wandert mit)

In einem Raum mit **Licht wandert mit** (standardmäßig an) leuchten Lampen bei deinem Platz wie in
der Szene, weiter entfernte werden gedimmt. „Plätze“ sind die Unterzonen des Raums und die Türen,
deren Karte im Raum (oder an seiner Wand) auf der Karte liegt. Gemessen wird auf der Karte zwischen
Platz und Lampen-Symbol – die Lampen brauchen also eine Position auf der Karte.

- **Entfernte Lampen**: Anteil der Helligkeit ganz außen (Standard 30 %; 100 % = nicht dimmen).
- **Reichweite**: Entfernung in Kartenpunkten, über die nach und nach gedimmt wird (Standard 450 px).
- **Mitwandern in diesen Zuständen**: Nimm das Häkchen bei Zuständen weg, in denen immer die volle
  Szene gelten soll (z. B. *Arbeiten*).
- Ist kein Platz belegt, gilt die volle Szene. Eine Unterzone bleibt noch zwei Minuten nach dem
  Leerwerden der Bezugspunkt, damit ein kurzer Sensor-Aussetzer das Licht nicht verstellt.

## Ausklingen beim Verlassen

Mit **Ausklingen beim Verlassen** (standardmäßig an, 40 %) dimmt ein Raum, der leer wird, erst alle
Lampen auf diesen Anteil herunter und geht erst nach der Ausschaltverzögerung aus. Kommst du
rechtzeitig zurück, wird es wieder hell. Das gilt nur für Räume und nur, wenn die
Ausschaltverzögerung länger als 3 Sekunden ist.

## Anlassen bei hoher Luftfeuchtigkeit

Typischer Fall: Der Badlüfter hängt am Licht. Mit **Anlassen bei hoher Luftfeuchtigkeit** bleiben
die gewählten Lampen an, wenn der Raum ausgeht, während der Sensorwert über **Anlassen ab über**
liegt (Standard 70 %). Sie gehen aus, wenn der Wert unter **Wieder aus unter** fällt (Standard 63 %)
oder nach **Höchstens** Minuten (Standard 120). Nach der Höchstdauer beginnt das Anlassen erst
wieder, wenn der Wert einmal unter die Aus-Schwelle gefallen ist.

SbL schaltet dafür nie Lampen ein; von Hand ausgeschaltet bleibt aus. Ohne Messwert gibt es kein
Anlassen.

## Dimm-Knopf

Ein Drehknopf (ein Aktions-Sensor `sensor.…_action` oder eine `event.*`-Entity) dimmt alle Lampen
eines leuchtenden Raums gemeinsam, im Verhältnis der Szene. Die dunkelste Lampe geht zuerst aus und
kommt beim Hochdrehen wieder. Der Dimmwert gilt, bis der Haus-Zustand wechselt oder der Raum länger
als die **Merkzeit** leer ist. Erkannte Aktionen: `rotate_left`, `rotate_right`,
`brightness_step_up`/`_down`, `brightness_move_up`/`_down`, `dial_rotate_left_step`/`_slow`/`_fast`,
`dial_rotate_right_step`/`_slow`/`_fast`, `rotate_left_quick`, `rotate_right_quick`.

## Wecklicht

Ein Raum kann einen Sonnenaufgang fahren: Zwischen **Start** und **Volle Helligkeit um** werden die
gewählten Lampen von 1 % tiefrot über Orange bis zur **Endfarbe** mit **Endhelligkeit** hell. Jede
Lampe kann später starten (**startet nach** … min). Danach hält das Licht, bis der Haus-Zustand
wechselt (z. B. auf *Awake*) – dann übernimmt der Raum mit seiner Szene – oder bis
**Halten ohne Zustandswechsel** um ist.

Das Wecklicht läuft nur an den gewählten **Tage**n, nur wenn der Haus-Zustand zu
**Nur wecken bei Haus-Zustand** passt (Standard `sleep`, oder *egal*) und nicht, wenn eine Entity
unter **Nicht wecken, wenn …** an ist (Kalender: solange ein Termin läuft, auf Wunsch nur mit dem
**Stichwort**). SbL sendet das Ereignis `sbl_wake` (siehe
[Entities und Dienste](entities-and-services.md#ereignisse)). Schaltest du eine der Wecklicht-Lampen
von Hand aus, endet das Wecklicht.

SbL prüft den Zeitplan alle 20 Sekunden; der Start kann sich also um bis zu 20 s verzögern.

## Lichtsensor und Zeitfenster

Es gibt **ein** Zeitfenster für alle Räume (Einstellungen → **Zeit & Licht**): nach Sonne (von
Sonnenuntergang + Versatz bis Sonnenaufgang + Versatz; Standard −30 / +30 min) oder mit fester
Uhrzeit (Standard 18:00–07:00).

- Im Zeitfenster schaltet ein Raum immer.
- Außerhalb geht er trotzdem an, wenn sein Lichtsensor **unter** dem **Schaltpunkt** liegt
  (Standard 30 lx).
- Hat der Lichtsensor keinen Messwert (nicht erreichbar), gilt nur das Zeitfenster.
- Ist das Licht an, wird die Helligkeit nicht mehr geprüft (das Licht selbst würde den Raum ja hell
  machen).
- Ein Raum mit **Immer schalten** kümmert sich nicht um Zeitfenster und Lichtsensor (z. B. ein Bad
  ohne Fenster).
- Ohne Häkchen bei **Zeitfenster beachten** schalten alle Zonen rund um die Uhr (zum Testen).

Ein Raum kann den Lichtsensor eines anderen Raums mitbenutzen (Einstellungen → Zeit & Licht →
**Lichtsensor** → **von … mitbenutzen**); der Schaltpunkt bleibt sein eigener.

## Von Hand ausgeschaltet

Schaltet jemand eine Lampe aus, die SbL eingeschaltet hat (am Wandschalter, in einer App oder per
anderer Automation), während die Zone leuchtet, vergisst SbL diese Lampe. Wird die letzte
SbL-Lampe der Zone von Hand ausgeschaltet und ist
**Von Hand ausgeschaltet → Zone pausiert, bis sie leer ist** an (Standard), pausiert die Zone: Sie
schaltet erst wieder ein, wenn sie für die Dauer der Ausschaltverzögerung leer war.

Geht ein Raum aus, schaltet SbL die Lampen aus, die es selbst eingeschaltet hat, **und** alle
Lampen auf der Raumkarte, die an sind – auch die von Hand eingeschalteten. Lampen, die eine andere
leuchtende Zone gerade nutzt, bleiben an.

## So entscheidet SbL

Jedes Mal, wenn sich ein Sensor, der Haus-Zustand, ein Profil oder ein Timer ändert, bewertet SbL
die Zone neu:

1. **Sensoren lesen** → belegt oder leer, Personenzahl. Ein Test (**Präsenz an/aus**) ersetzt die
   Sensoren.
2. **Ist die Automatik an?** Ist SbL global pausiert (`switch.sbl_enabled`) oder die
   **Automatik für diese Zone** aus → nichts passiert (Phase *Pausiert* / *Deaktiviert*).
3. **Läuft ein Wecklicht?** Dann hält die Zone und wartet, bis es endet.
4. **Belegt:**
   - Licht schon an → bleibt an, der Ausschalt-Timer wird abgebrochen (ein ausklingender Raum wird
     wieder hell).
   - Von Hand ausgeschaltet und pausiert → bleibt aus (Phase *Von Hand aus*).
   - Tür ohne Lampen → gibt nur Tickets weiter.
   - Sonst laufen die **Prüfungen** in dieser Reihenfolge; die erste, die scheitert, wird als Grund
     angezeigt (Phase *Wartet*):
     1. Zeitfenster – außerhalb nur, wenn der Lichtsensor unter dem Schaltpunkt liegt,
     2. für den Zustand gibt es eine Szene und sie ist nicht gesperrt,
     3. die Szene hat Lampen,
     4. Ticket, falls Pflicht (eine vorbereitete Zone gilt als mit Ticket).
   - Alles bestanden → **Einschaltverzögerung** (0 = sofort) → die Szene geht an, angepasst durch
     natürliches Licht, belegte Unterzonen und den Dimm-Knopf → **Übergabe** an verbundene Räume.
5. **Leer:**
   - Licht an → **Ausschaltverzögerung** startet (und der Raum klingt aus, falls eingeschaltet). Die
     Ausschaltzeit wird so gewählt: **Nachlaufzeit in diesem Zustand** der Szene → **Nachlauf (min)**
     des Zustands in Einstellungen → Zustände → **… im Schlafmodus** (nur im Zustand *sleep*) →
     **Ausschaltverzögerung**.
   - Vorbereitet → wartet auf Präsenz, bis das Ticket abläuft.
   - Sonst → *Leer*.
6. **Wechselt der Haus-Zustand** und ist
   **Bei Zustandswechsel leuchtende Zonen umstellen (z. B. auf Schlaf-Licht)** an, stellen
   leuchtende Zonen auf die neue Szene um. Ist der neue Zustand gesperrt oder ohne Lampen, gehen
   leuchtende Zonen aus (das passiert auch, wenn die Option aus ist).

Wartende Zonen werden alle 20 Sekunden neu geprüft – ein Raum geht also an, sobald das Zeitfenster
aufgeht. Ein neuer Wert des Lichtsensors wird sofort geprüft.

### Phasen

| Phase (Oberfläche) | Bedeutung |
|---|---|
| **Leer** | Keine Präsenz, Licht aus (oder durch Anlassen gehalten). |
| **Wartet** | Belegt, aber eine Prüfung scheitert (Zeit, Helligkeit, gesperrter Zustand, keine Lampen, kein Ticket). |
| **Schaltet ein** | Einschaltverzögerung läuft. |
| **An** | Licht an (auch während eines Wecklichts). |
| **Schaltet aus** | Leer, Ausschaltverzögerung läuft. |
| **Vorbereitet** | Von einer Tür gedimmt vorgeschaltet, wartet auf Präsenz. |
| **Von Hand aus** | Nach manuellem Ausschalten pausiert, bis leer. |
| **Pausiert** | SbL ist global pausiert. |
| **Deaktiviert** | Automatik für diese Zone ist aus (oder Unterzone ohne Raum). |
