# Entities und Dienste

[← Dokumentation](README.md)

## Entities

### Global

Das Gerät **SbL – Sensor Based Lighting** hat zwei Entities:

| Entity | Typ | Was sie tut |
|---|---|---|
| `switch.sbl_enabled` (**SbL Enabled**) | switch | Schaltet SbL für die ganze Wohnung an oder aus. Aus = alle Zonen *Pausiert*; SbL schaltet keine Lampen, die Lampen bleiben, wie sie sind. Entspricht dem Schalter **aktiv/pausiert** oben im Panel. |
| `select.sbl_active_state` (**SbL Active State**) | select | Ein Haus-Zustand, den du nutzen kannst, wenn du keine eigene Entity hast. Die Optionen sind die Namen deiner Zustände (ohne *Off*). Der letzte Wert wird nach einem Neustart wiederhergestellt. |

### Pro Zone

Jeder **Raum** und jede **Unterzone** bekommt ein Gerät **SbL &lt;Zonenname&gt;** mit diesen
Entities. Türen (Übergänge) bekommen kein Gerät und keine Entities.

Die Entity-Namen sind derzeit feste deutsche Wörter (unabhängig von der Spracheinstellung). Home
Assistant baut die Entity-ids aus Gerätename und Entity-Name; bei einer Zone *Küche* sehen sie
typischerweise so aus wie unten. Die echten ids findest du unter
**Einstellungen → Geräte & Dienste → Entities** (nach „SbL“ suchen).

| Entity-Name | Beispiel-Entity-id | Typ | Was sie ist |
|---|---|---|---|
| Automatik | `switch.sbl_kuche_automatik` | switch | **Automatik für diese Zone** an/aus. |
| Status | `sensor.sbl_kuche_status` | sensor (enum) | Phase der Zone, siehe unten. |
| Personen | `sensor.sbl_kuche_personen` | sensor | Anzahl Personen (0, wenn leer). |
| Einschaltverzögerung | `number.sbl_kuche_einschaltverzogerung` | number, s | **Einschaltverzögerung**, 0–60 s. |
| Ausschaltverzögerung | `number.sbl_kuche_ausschaltverzogerung` | number, s | **Ausschaltverzögerung**, 0–3600 s. |
| Ausschaltverzögerung Schlafen | `number.sbl_kuche_ausschaltverzogerung_schlafen` | number, s | **… im Schlafmodus**, 0–7200 s. |
| Ticket-Dauer | `number.sbl_kuche_ticket_dauer` | number, s | **Ticket-Dauer (Geber)**, 1–3600 s. |

Die Number-Entities ändern die Zonen-Einstellungen dauerhaft (dieselben Werte wie im Editor) – du
kannst sie in Automationen nutzen, z. B. für eine längere Ausschaltzeit beim Arbeiten.

#### Werte des Status-Sensors

| Wert | Phase in der Oberfläche |
|---|---|
| `leer` | **Leer** |
| `gesperrt` | **Wartet** (belegt, aber eine Prüfung scheitert) |
| `einschalten` | **Schaltet ein** |
| `an` | **An** |
| `ausschalten` | **Schaltet aus** |
| `vorbereitet` | **Vorbereitet** |
| `manuell` | **Von Hand aus** |
| `pausiert` | **Pausiert** |
| `deaktiviert` | **Deaktiviert** |

Attribute:

| Attribut | Bedeutung |
|---|---|
| `grund` | Grund in Klartext (wie im Reiter **Live**) |
| `belegt` | belegt (true/false) |
| `licht_an` | Licht an |
| `vorbereitet` | vorbereitet |
| `zustand` | id des aktiven Haus-Zustands |
| `szene` | id des Zustands, dessen Szene tatsächlich gilt (nach Ersatz-Regeln) |
| `ticket_gueltig` | Ticket gültig |
| `lichter` | Lampen, die SbL eingeschaltet hat |
| `anlassen` | Anlassen aktiv |
| `anlassen_wert` | aktueller Wert des Anlass-Sensors |
| `angelassen` | Lampen, die gerade wegen des Anlassens an bleiben |

## Dienste

Alle Dienste brauchen die Zonen-id (`zone_id`). Sie steht im Zonen-Panel oben unter dem Namen.
Eine unbekannte id führt zu einer Fehlermeldung.

### `sbl.activate_zone`

Schaltet das Licht der Zone sofort ein – die Szene des aktuellen oder eines angegebenen Zustands.
Zeitfenster, Lichtsensor und Ticket werden nicht geprüft. Danach verhält sich die Zone, als hätte
sie selbst eingeschaltet (ist sie leer, geht sie nach der Ausschaltverzögerung aus).

| Feld | Pflicht | Beschreibung |
|---|---|---|
| `zone_id` | ja | z. B. `wohnzimmer` |
| `state` | nein | Szene dieses Zustands statt der aktuellen nehmen, z. B. `film`. Ersatz-Regeln gelten. |

### `sbl.reset_zone`

Schaltet das Licht der Zone aus, löscht Timer und Ticket, beendet Pause nach manuellem Ausschalten,
Test-Präsenz und Test-Zustand und ein laufendes Wecklicht.

| Feld | Pflicht | Beschreibung |
|---|---|---|
| `zone_id` | ja | |

### `sbl.grant_ticket`

Erlaubt der Zone für eine Weile das Einschalten (für Zonen mit **Nur mit Ticket einschalten**).

| Feld | Pflicht | Beschreibung |
|---|---|---|
| `zone_id` | ja | |
| `seconds` | nein | 1–3600. Standard: **Ticket-Dauer (Geber)** der Zone. |

### `sbl.set_presence`

Erzwingt Präsenz zum Testen oder gibt sie an die Sensoren zurück.

| Feld | Pflicht | Beschreibung |
|---|---|---|
| `zone_id` | ja | |
| `presence` | ja | `on`, `off` oder `auto` (zurück zu den Sensoren) |

## Ereignisse

### `sbl_status_request`

Wird gesendet, wenn jemand im Status-Menü des Panels einen Zustand wählt und
**Einstellungen → Allgemein → Status-Knopf** auf **Nur Ereignis senden** steht.

| Daten | Bedeutung |
|---|---|
| `status` | id des gewählten Zustands, z. B. `sleep` |
| `user` | Name des Home-Assistant-Benutzers, der ihn gewählt hat |

### `sbl_wake`

Kommt vom Wecklicht.

| Daten | Bedeutung |
|---|---|
| `zone_id`, `zone` | id und Name des Raums |
| `phase` | `started` – Sonnenaufgang beginnt; `done` – volle Helligkeit erreicht; `handover` – der Raum hat übernommen (Zustandswechsel oder Haltezeit um); `aborted` – abgebrochen (von Hand, Lampe ausgeschaltet, Reset oder Test-Ende) |

## Beispiel-Automationen

### Haus-Zustand über den Status-Knopf setzen (Ereignis-Modus)

```yaml
automation:
  - alias: "SbL – Status-Knopf setzt Haus-Zustand"
    triggers:
      - trigger: event
        event_type: sbl_status_request
    actions:
      - action: input_select.select_option
        target:
          entity_id: input_select.house_state
        data:
          option: "{{ trigger.event.data.status }}"
```

Die Optionen von `input_select.house_state` müssen die in SbL angelegten Zustands-ids (oder
-Namen) sein.

### Schlafenszeit: auf Sleep umschalten

```yaml
automation:
  - alias: "Schlafenszeit"
    triggers:
      - trigger: time
        at: "23:00:00"
    actions:
      - action: select.select_option
        target:
          entity_id: select.sbl_active_state
        data:
          option: "Sleep"   # Option = Name des Zustands
```

### Szene einschalten, wenn der Fernseher startet

```yaml
automation:
  - alias: "Filmlicht"
    triggers:
      - trigger: state
        entity_id: media_player.living_room_tv
        to: "playing"
    actions:
      - action: sbl.activate_zone
        data:
          zone_id: wohnzimmer
          state: film
```

### Ticket vom Türkontakt

```yaml
automation:
  - alias: "Bad-Ticket, wenn die Tür aufgeht"
    triggers:
      - trigger: state
        entity_id: binary_sensor.bathroom_door
        to: "on"
    actions:
      - action: sbl.grant_ticket
        data:
          zone_id: bad
          seconds: 45
```

(Das geht auch ohne Automation: Zonen-Editor → **Ticket** → **Zusätzlicher Ticket-Geber (optional)**.)

### Längere Ausschaltzeit im Homeoffice

```yaml
automation:
  - alias: "Büro: lange Ausschaltzeit beim Arbeiten"
    triggers:
      - trigger: state
        entity_id: input_boolean.working_from_home
    actions:
      - action: number.set_value
        target:
          entity_id: number.sbl_buro_ausschaltverzogerung
        data:
          value: "{{ 900 if trigger.to_state.state == 'on' else 60 }}"
```

### Radio nach dem Wecklicht

```yaml
automation:
  - alias: "Radio, wenn der Sonnenaufgang fertig ist"
    triggers:
      - trigger: event
        event_type: sbl_wake
        event_data:
          zone_id: schlafzimmer
          phase: done
    actions:
      - action: media_player.media_play
        target:
          entity_id: media_player.bedroom_speaker
```

### SbL pausieren, wenn niemand zuhause ist

```yaml
automation:
  - alias: "SbL aus bei Abwesenheit"
    triggers:
      - trigger: state
        entity_id: person.resident
    actions:
      - if:
          - condition: state
            entity_id: person.resident
            state: "home"
        then:
          - action: switch.turn_on
            target:
              entity_id: switch.sbl_enabled
        else:
          - action: switch.turn_off
            target:
              entity_id: switch.sbl_enabled
```

Pausieren lässt die Lampen, wie sie sind. Meist ist ein Haus-Zustand *Not Home* mit gesperrten
Szenen der bessere Weg, weil er leuchtende Zonen auch ausschaltet.
