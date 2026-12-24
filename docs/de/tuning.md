# Einstellungen optimieren

SbL kommt mit wenigen Einstellungen aus. Diese Seite zeigt, wo was steht und wie du eine Zone
nachstellst, bis sie sich so verhält, wie du willst. [← Dokumentation](README.md) · [English](../en/tuning.md)

![Zonen-Panel, Tab Einstellen](../screenshot-tune.png)

## Wo stelle ich was ein?

| Was | Wo |
|---|---|
| Eine Zone schnell nachstellen (Verzögerungen, Zeiten) | Panel → Zone anklicken → Tab **Einstellen** |
| Funktionen an/aus, Sensoren, Szenen, Nachbarn | Zonen-Editor (Stift) → **Allgemein**, **Verhalten**, **Szenen**, **Nachbarn** |
| Zeitfenster, Lichtsensoren aller Räume | SbL-Einstellungen → **Zeit & Licht** |
| Haus-Zustände (Farbe, Ersatz, Nachlauf) | SbL-Einstellungen → **Zustände** |
| Profile (andere Szenen, solange ein Auslöser gilt) | SbL-Einstellungen → **Profile** |

Änderungen im Tab **Einstellen** gelten sofort. Jeder Wert dort hat ein **?** mit einer kurzen
Erklärung.

## 1. Den richtigen Zonen-Typ wählen

- **Raum** – ein Raum mit Licht. Der Normalfall.
- **Tür** – der Bereich zwischen zwei Räumen (auch Durchgang oder Treppe). Wer sie betritt, gibt
  den Nachbarräumen ein Ticket und lässt dort das Licht schon gedimmt vorschalten. Szenen,
  Zeitfenster und Lichtsensor hat eine Tür nur, wenn du **Eigenes Licht** einschaltest
  (z. B. Flurlicht).
- **Unterzone** – ein Teil eines Raums mit eigenem Sensor und eigener Szene (z. B. die
  Schreibtischecke). Sie übernimmt Zeitfenster, Funktionen und Haus-Zustand vom Raum; du stellst
  nur Sensoren, Zeiten und die Szene ein.

## 2. Nur die Funktionen einschalten, die die Zone braucht

Im Zonen-Editor unter **Allgemein → Funktionen**. Eine ausgeschaltete Funktion blendet ihre
Felder aus und wirkt nicht. Eingeschaltete Funktionen stehen vorne im Tab **Einstellen** der Zone.

| Funktion | Sinnvoll, wenn |
|---|---|
| Licht wandert mit | der Raum mehrere Lampen hat und die in deiner Nähe heller sein sollen |
| Ausklingen | das Licht erst dimmen soll, bevor es ausgeht |
| Dimm-Knopf | ein Drehknopf alle Lichter im Raum gemeinsam dimmen soll |
| Anlassen bei Luftfeuchtigkeit | Lüfter oder Lampe anbleiben sollen, solange es feucht ist (Bad) |
| Wecklicht | ein Sonnenaufgang vor dem Wecker kommen soll, an Kalendertagen ausgesetzt |
| Lichtsensor | der Raum auch außerhalb des Zeitfensters schalten soll, wenn es dunkel ist |
| Ticket | der Raum fälschlich angeht (Haustiere, Sensor misst durch die Wand) |
| Eigene Ausschaltzeiten | nachts oder beim Raumwechsel eine andere Ausschaltzeit gelten soll |
| Nachbarn | das Betreten die Nachbarräume vorbereiten soll |
| Eigener Haus-Zustand | der Raum einem eigenen Zustand folgt (z. B. Kinderzimmer schläft schon) |
| Eigenes Licht | nur bei Türen: die Tür hat eigene Lampen |

Bestehende Zonen verhalten sich nach dem Update wie vorher: Was schon benutzt wurde, ist
automatisch eingeschaltet.

## 3. Die Zeiten richtig einstellen

| Einstellung | Wirkung | Tipp |
|---|---|---|
| Einschaltverzögerung | wie lange Anwesenheit erkannt sein muss, bevor das Licht angeht | 0 für Räume, die man betritt; 1–2 s gegen kurze Fehlauslöser |
| Ausschaltverzögerung | wie lange das Licht nach dem letzten Signal anbleibt | erhöhen, wenn das Licht ausgeht, während du still sitzt |
| Ausschalten im Schlafmodus | Ausschaltzeit im Zustand *sleep* (Funktion *Eigene Ausschaltzeiten*) | länger als normal, damit nachts nichts ausgeht, wenn du still liegst |
| Ausschalten bei Übergabe | Ausschaltzeit, wenn du in einen Nachbarraum gehst und dort das Licht angeht | kurz; sie kann die Restzeit nur verkürzen, nie verlängern |

Ohne *Eigene Ausschaltzeiten* gilt überall die normale Ausschaltverzögerung.

## 4. Zeitfenster und Lichtsensor

Das Zeitfenster gilt für alle Räume (SbL-Einstellungen → **Zeit & Licht**), mit fester Uhrzeit
oder nach Sonne, mit Versatz (z. B. Sonnenuntergang −60 = eine Stunde früher).

Pro Raum wählst du:

- **immer schalten** – für Räume ohne Fenster (Bad, Abstellraum). Der Lichtsensor spielt keine
  Rolle.
- **Zeitfenster** – der Raum schaltet im Zeitfenster. Mit **Lichtsensor** schaltet er auch
  außerhalb, wenn der Wert unter dem **Schaltpunkt** liegt. Räume können sich einen Lichtsensor
  teilen.

Meldet der Lichtsensor nichts, gilt nur das Zeitfenster. Ist das Licht an, wird der Lichtsensor
nicht mehr geprüft – das eigene Licht schaltet den Raum also nicht wieder aus.

Türen ohne Lampen haben kein eigenes Zeitfenster; das Vorschalten folgt dem Zeitfenster des
Nachbarraums. Unterzonen folgen ihrem Raum.

**Zum Testen:** **Zeitfenster beachten** ausschalten – dann schalten alle Räume rund um die Uhr.
Danach wieder einschalten.

## 5. Türen, Tickets und Nachbarn

- Gib einem Raum ein **Ticket**, wenn er angeht, ohne dass jemand da ist. Dann schaltet er nur
  ein, wenn vorher eine Tür betreten wurde (oder der Ticket-Geber ausgelöst hat). Ist das Licht
  an, braucht er kein Ticket mehr.
- **Vorbereiten auf** legt fest, wie hell die Nachbarräume vorgeschaltet werden (0 = aus).
- **Ticket für Nachbarn** legt fest, wie lange die Nachbarn nach dem Betreten der Tür einschalten
  dürfen.

## 6. Herausfinden, warum eine Zone etwas getan hat

Der Tab **Verlauf** einer Zone zeigt jede Schaltung mit Grund (belegt, Ticket von der Tür,
außerhalb des Zeitfensters, …). Dort zuerst nachsehen, wenn ein Raum sich unerwartet verhält.
