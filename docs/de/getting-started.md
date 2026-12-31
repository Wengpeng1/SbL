# Erste Schritte

[← Dokumentation](README.md)

## Voraussetzungen

- Home Assistant **2026.1** oder neuer.
- Mindestens ein Präsenzmelder pro Raum (ein `binary_sensor` mit der Geräteklasse *occupancy*,
  *presence* oder *motion*, oder ein Zähl-Sensor wie die „Zielanzahl“ eines Radars).
- Lampen als `light.*`-Entities. SbL schaltet nur `light.*`-Entities.
- Für das Zeitfenster nach Sonne: Dein Standort muss in Home Assistant eingetragen sein (SbL nimmt
  Sonnenauf- und -untergang deines Standorts).
- Internet brauchst du nicht; das Panel bringt seine eigene Kopie von Lit mit.

## Installieren

### Marketplace

[![SbL im Marketplace deines Home Assistant öffnen.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Wengpeng1&repository=SbL&category=integration)

1. Klicke auf den Knopf oben oder öffne **Einstellungen → Marketplace** und suche nach **SbL**.
2. Wähle **Installieren**.
3. Home Assistant neu starten.

Der Marketplace ist seit Version 2026.11 in Home Assistant eingebaut. In älteren Versionen suchst du
stattdessen in [HACS](https://hacs.xyz) nach **SbL** und wählst **Herunterladen**.

### Von Hand

1. Lade das neueste Release unter [Releases](https://github.com/Wengpeng1/SbL/releases) herunter.
2. Kopiere den Ordner `custom_components/sbl` nach `config/custom_components/` deines
   Home Assistant.
3. Home Assistant neu starten.

> Nach jedem Update (Marketplace, HACS oder von Hand) Home Assistant neu starten. Die Dateien des Panels
> bekommen nur beim Start eine neue Adresse – ohne Neustart zeigt dein Browser weiter das alte
> Panel.

## Integration hinzufügen

1. **Einstellungen → Geräte & Dienste → Integration hinzufügen**, nach **SbL** suchen.
2. Bestätigen. Es gibt keine Fragen – SbL lässt sich nur einmal hinzufügen.
3. In der Seitenleiste erscheint **Sensor Based Lighting**. Das ist das SbL-Panel.

Beim ersten Start legt SbL an:

- `switch.sbl_enabled` – schaltet SbL für die ganze Wohnung an oder aus,
- `select.sbl_active_state` – ein Haus-Zustand, den du nutzen kannst, wenn du keine eigene Entity
  hast (siehe [Grundbegriffe → Haus-Zustände](concepts.md#haus-zustände)).

<!-- Screenshot: leere Karte nach dem ersten Start -->

## Die erste Zone in fünf Minuten

Zonen anlegen und bearbeiten dürfen nur Administratoren.

1. Öffne **Sensor Based Lighting** in der Seitenleiste.
2. Tipp unten rechts auf den runden **+**-Knopf (**Neue Zone**).
3. Reiter **Allgemein**: Wähle unter **Home-Assistant-Bereich** deinen Bereich. Der Name wird
   automatisch eingetragen.
4. Es erscheint die Karte **Aus dem Bereich übernehmen** mit allem, was SbL in dem Bereich gefunden
   hat: Lampen, Präsenzmelder, Lichtsensor und Feuchtesensor. Nimm die Häkchen weg, wo du etwas
   nicht willst, und tipp auf **Übernehmen**. Das trägt ein:
   - die Präsenzmelder,
   - den Lichtsensor mit **Schaltpunkt** 30 lx,
   - Grundszenen für alle Zustände: *Idle* 100 % warmweiß, *Awake* 40 % sanft, *Sleep* aus,
     *Not Home* und *Off* gesperrt, eigene Zustände „wie Idle“,
   - auf Wunsch eine Feuchte-Regel (Licht/Lüfter anlassen ab 70 %, aus unter 63 %, max. 2 h).
5. Prüf die Karte **Präsenz-Sensoren** – jeder Sensor zeigt seinen aktuellen Zustand.
6. Tipp auf **Speichern**. Die Zone erscheint als Karte auf der Karte.

Fertig: Geh in den Raum. Liegt die Uhrzeit im Zeitfenster (standardmäßig von 30 min vor
Sonnenuntergang bis 30 min nach Sonnenaufgang) oder meldet der Lichtsensor Dunkelheit, geht das
Licht an. Verlässt du den Raum, geht es nach der **Ausschaltverzögerung** (standardmäßig 60 s)
wieder aus.

Du willst sehen, warum etwas passiert? Tipp die Zone an und schau in den Reiter **Live** – siehe
[Panel und Karte](panel-and-map.md#reiter-live).

> Du testest tagsüber? Nimm in **Einstellungen → Zeit & Licht** das Häkchen bei
> **Zeitfenster beachten** weg. Dann schalten alle Zonen rund um die Uhr. Ein Hinweis **Zeit aus**
> oben in der Kopfzeile erinnert dich daran, es wieder einzuschalten.

## Die erste Szene

Eine Szene legt fest, welche Lampen an sind, wie hell und in welcher Farbe – für eine Zone und
einen Haus-Zustand. Es gibt zwei Wege.

### Im Panel (empfohlen)

1. Tipp die Zone auf der Karte an und öffne den Reiter **Szene**.
2. Wähle unter **Zustand wählen** den Zustand, z. B. *Idle*.
3. Tipp auf **„Idle“ bearbeiten**. Die Lampen des Raums leuchten jetzt wie die Szene.
4. Stell die Lampen ein: Lampen-Symbol antippen schaltet ein/aus, über den Pfeil klappst du
   Helligkeit, Weißton oder Farbe auf.
5. Tipp auf **Fertig – speichern**. Gespeichert wird genau so, wie die Lampen dann leuchten.

### Im Zonen-Editor

1. Öffne die Zone mit dem Stift (**Bearbeiten**) und wechsle in den Reiter **Szenen**.
2. Wähle oben den Zustand, füge mit **+ Licht hinzufügen** Lampen hinzu, stell Helligkeit und
   Farbe ein.
3. Tipp: Stell die Lichter in HA so ein, wie du sie haben willst, und drück
   **Wie jetzt übernehmen**. **Vorschau** schaltet die Lichter sofort so, wie hier eingestellt.
4. **Speichern**.

Mach das für jeden Zustand, den du nutzt. Ein Zustand ohne eigene Szene nimmt eine Ersatz-Szene
(siehe [Grundbegriffe → Szenen](concepts.md#szenen-und-ersatz-szenen)).

## Wie geht's weiter?

- Leg **Türen** zwischen den Räumen an, damit das Licht mitwandert:
  [Grundbegriffe → Türen und Tickets](concepts.md#türen-und-tickets).
- Lade einen Grundriss hoch: [Panel und Karte](panel-and-map.md#grundriss).
- Verbinde deine eigene Zustands-Entity: [Einstellungen → Allgemein](settings.md#allgemein).
