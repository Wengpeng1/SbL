# Entities and services

[← Documentation](README.md)

## Entities

### Global

The device **SbL – Sensor Based Lighting** holds two entities:

| Entity | Type | What it does |
|---|---|---|
| `switch.sbl_enabled` (**SbL Enabled**) | switch | Turns SbL on or off for the whole home. Off = all zones are *Paused*; lights are not switched by SbL. Same as the **active/paused** toggle in the panel header. |
| `select.sbl_active_state` (**SbL Active State**) | select | A house state you can use if you have no entity of your own. Options are the names of your states (without *Off*). The last value is restored after a restart. |

### Per zone

Every **room** and **sub-zone** gets a device **SbL &lt;zone name&gt;** with these entities. Doors
(transitions) get no device and no entities.

The entity names are currently fixed German words (independent of the language setting). Home
Assistant builds the entity ids from the device name and the entity name, so for a zone *Kitchen*
they typically look like the examples below. Check the real ids under
**Settings → Devices & services → Entities** (search for "SbL").

| Entity name | Example entity id | Type | What it is |
|---|---|---|---|
| Automatik | `switch.sbl_kitchen_automatik` | switch | **Automation for this zone** on/off. |
| Status | `sensor.sbl_kitchen_status` | sensor (enum) | Phase of the zone, see below. |
| Personen | `sensor.sbl_kitchen_personen` | sensor | Number of people (0 when empty). |
| Einschaltverzögerung | `number.sbl_kitchen_einschaltverzogerung` | number, s | **On delay**, 0–60 s. |
| Ausschaltverzögerung | `number.sbl_kitchen_ausschaltverzogerung` | number, s | **Off delay**, 0–3600 s. |
| Ausschaltverzögerung Schlafen | `number.sbl_kitchen_ausschaltverzogerung_schlafen` | number, s | **… in sleep mode**, 0–7200 s. |
| Ticket-Dauer | `number.sbl_kitchen_ticket_dauer` | number, s | **Ticket duration (source)**, 1–3600 s. |

The number entities change the zone settings permanently (the same values as in the editor) – you
can use them in automations, e.g. a longer off delay while working.

#### Status sensor values

The state values are internal German words:

| Value | Phase in the UI |
|---|---|
| `leer` | **Empty** |
| `gesperrt` | **Waiting** (occupied, but a check fails) |
| `einschalten` | **Turning on** |
| `an` | **On** |
| `ausschalten` | **Turning off** |
| `vorbereitet` | **Prepared** |
| `manuell` | **Turned off by hand** |
| `pausiert` | **Paused** |
| `deaktiviert` | **Disabled** |

Attributes:

| Attribute | Meaning |
|---|---|
| `grund` | Reason in plain words (as in the **Live** tab) |
| `belegt` | occupied (true/false) |
| `licht_an` | light on |
| `vorbereitet` | prepared |
| `zustand` | active house state id |
| `szene` | state id of the scene actually used (after fallbacks) |
| `ticket_gueltig` | ticket valid |
| `lichter` | lamps SbL switched on |
| `anlassen` | hold active |
| `anlassen_wert` | current value of the hold sensor |
| `angelassen` | lamps currently kept on by the hold rule |

## Services

All services need the zone id (`zone_id`). It is shown in the zone panel header under the zone
name. An unknown id raises an error.

### `sbl.activate_zone`

Turns the zone's light on right away – the scene of the current state or of a given state. Time
window, light sensor and ticket are not checked. The zone then behaves as if it had turned on by
itself (it turns off after the off delay when empty).

| Field | Required | Description |
|---|---|---|
| `zone_id` | yes | e.g. `living_room` |
| `state` | no | Use the scene of this state instead of the current one, e.g. `movie`. Fallbacks apply. |

### `sbl.reset_zone`

Turns the zone's light off, clears timers and ticket, ends a manual pause, test presence and test
state, and ends a running wake-up light.

| Field | Required | Description |
|---|---|---|
| `zone_id` | yes | |

### `sbl.grant_ticket`

Allows the zone to switch on for a while (for zones with **Only turn on with a ticket**).

| Field | Required | Description |
|---|---|---|
| `zone_id` | yes | |
| `seconds` | no | 1–3600. Default: the zone's **Ticket duration (source)**. |

### `sbl.set_presence`

Forces presence for testing, or hands it back to the sensors.

| Field | Required | Description |
|---|---|---|
| `zone_id` | yes | |
| `presence` | yes | `on`, `off` or `auto` (back to the sensors) |

## Events

### `sbl_status_request`

Fired when somebody picks a state in the panel's status menu and **Settings → General → Status
button** is set to **Send event only**.

| Data | Meaning |
|---|---|
| `status` | Id of the chosen state, e.g. `sleep` |
| `user` | Name of the Home Assistant user who picked it |

### `sbl_wake`

Fired by the wake-up light.

| Data | Meaning |
|---|---|
| `zone_id`, `zone` | Id and name of the room |
| `phase` | `started` – sunrise begins; `done` – full brightness reached; `handover` – the room took over (state change or hold time over); `aborted` – cancelled (by hand, a lamp turned off, reset, or end of a test) |

## Example automations

### Set the house state from the status button (event mode)

```yaml
automation:
  - alias: "SbL – status button sets house state"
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

The options of `input_select.house_state` must be the state ids (or names) defined in SbL.

### Bedtime: switch to sleep

```yaml
automation:
  - alias: "Bedtime"
    triggers:
      - trigger: time
        at: "23:00:00"
    actions:
      - action: select.select_option
        target:
          entity_id: select.sbl_active_state
        data:
          option: "Sleep"   # option = state name
```

### Turn on a scene when the TV starts

```yaml
automation:
  - alias: "Movie light"
    triggers:
      - trigger: state
        entity_id: media_player.living_room_tv
        to: "playing"
    actions:
      - action: sbl.activate_zone
        data:
          zone_id: living_room
          state: movie
```

### Ticket from a door contact

```yaml
automation:
  - alias: "Bathroom ticket when the door opens"
    triggers:
      - trigger: state
        entity_id: binary_sensor.bathroom_door
        to: "on"
    actions:
      - action: sbl.grant_ticket
        data:
          zone_id: bathroom
          seconds: 45
```

(The same works without an automation: zone editor → **Ticket** → **Additional ticket source**.)

### Longer off delay while working from home

```yaml
automation:
  - alias: "Office: long off delay while working"
    triggers:
      - trigger: state
        entity_id: input_boolean.working_from_home
    actions:
      - action: number.set_value
        target:
          entity_id: number.sbl_office_ausschaltverzogerung
        data:
          value: "{{ 900 if trigger.to_state.state == 'on' else 60 }}"
```

### Radio after the wake-up light

```yaml
automation:
  - alias: "Radio when sunrise is done"
    triggers:
      - trigger: event
        event_type: sbl_wake
        event_data:
          zone_id: bedroom
          phase: done
    actions:
      - action: media_player.media_play
        target:
          entity_id: media_player.bedroom_speaker
```

### Pause SbL while nobody is home

```yaml
automation:
  - alias: "SbL off when away"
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

Pausing SbL leaves the lights as they are. Usually a house state *Not Home* with blocked scenes is
the better way, because it also turns off lit zones.
