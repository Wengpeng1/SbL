# Settings

[← Documentation](README.md)

Open the settings with the gear icon in the panel header (**Settings**). Only administrators can
change settings; other users see "Only administrators can change settings." Changes are saved
immediately (a short message such as **Saved** confirms it). The last opened tab is remembered.
The SbL version is shown at the bottom.

Tabs: **General**, **Time & light**, **States**, **Profiles**, **Map & defaults**.

<!-- screenshot: settings, tab General -->

## General

### House state

| Field | What it does | Default |
|---|---|---|
| **Where does the state come from?** | The entity that holds the house state: `input_text`, `input_select` or `select`. Its values are matched to the states (id or name). | `select.sbl_active_state` |
| **now:** | Current value of the entity. If the value is not a known state, a button **Add “…” as state** creates it. | – |
| **Fallback scene for unknown states** | If a value is not defined, or a room has no scene for it, SbL uses the scene of this state. | `idle` |
| **On state change, update zones that are on (e.g. to sleep light)** | When the house state changes, lit zones switch to the new scene right away. Off: lit zones keep their scene until they turn off (but they still turn off if the new state is blocked). | on |
| **Turned off by hand → zone pauses until it is empty** | If all lamps SbL turned on are switched off by hand, the zone does not turn on again until it has been empty for the off delay. | on |

### Status button (top of the panel)

The house state chip in the panel header opens a menu with all states (except *Off*). This card
decides what happens when you pick one:

| Option | What it does |
|---|---|
| **Set entity directly** | SbL sets the state entity itself (`select`, `input_select`: the option matching the state's id or name; `input_text`: the id). If the entity cannot be set, a warning is shown. |
| **Send event only** | SbL does not set the state but fires the event `sbl_status_request` with `status` (the state id) and `user` (the name of the user). Your own automation sets the state the usual way – see [Entities and services](entities-and-services.md#events). |

Default: **Set entity directly** for new installations. Installations updated from 0.2.0 keep
**Send event only**, because that was the earlier behaviour.

### Language

| Option | What it does |
|---|---|
| **Automatic (Home Assistant language)** | Use the language of Home Assistant. |
| *English*, *Deutsch*, … | Fixed language for the panel and the log texts. The page reloads after the change. |

Missing your language? Copy `en.json` in `custom_components/sbl/frontend/i18n`, translate it and
send it as a pull request ([how](../../custom_components/sbl/frontend/i18n/README.md)).

### Appearance

**Automatic**, **Light** or **Dark**. Applies only to the SbL panel and only on this device (phone
and PC may differ). Automatic = like Home Assistant.

## Time & light

### Time window

| Field | What it does | Default |
|---|---|---|
| **Respect time windows** | Off: all zones switch around the clock (for testing). The header then shows a chip **Time off**. | on |
| **Time window (all rooms)** – **by sun** / **fixed time** | The button switches between the two modes. | by sun |
| **Sunset** … min | Offset to sunset. Minus = earlier, plus = later. Example: −60 enables one hour before sunset. Range −600 … 600. The resulting time is shown next to it. | −30 min |
| **Sunrise** … min | Offset to sunrise. | +30 min |
| **from** / **to** | Fixed times (mode **fixed time**). The window may run over midnight. | 18:00 / 07:00 |

"Today: sunset … · sunrise …" shows the times from `sun.sun`.

### Rooms

One row per room:

| Field | What it does | Default |
|---|---|---|
| **always switch** | The room switches around the clock; time window and light sensor do not apply. Same as **Always switch** in the zone editor. | off |
| **Light sensor** | **none (time window only)**, **own sensor …** or **share from …** (another room's sensor). | none |
| sensor list | With **own sensor …**: choose the illuminance sensor; the current value is shown. | – |
| **Switch point** … lx | Below this value the light also turns on outside the time window. | 30 lx |

Sub-zones are not listed: they follow their room ("Sub-zones (…) follow their room – its time
window and light sensor apply.").

### Transfer zones (doors)

Doors do not turn on their own light; they hand tickets and preparing to their rooms. Here only
**always switch** can be set. A door without lamps shows "Door without lamps – preparing follows
the time window of the neighbouring room."

## States

<!-- screenshot: settings, tab States -->

One row per state:

| Field | What it does |
|---|---|
| Name | The display name (editable). The id below it (**id: …**) is fixed. Built-in states are marked **fixed** and cannot be deleted. |
| ↑ / ↓ | Order of the states (in menus and in the zone editor). |
| Delete | Deletes a custom state (after confirmation). |
| **Icon** | `mdi:` icon. |
| **Colour** | Colour mark for the state (shown in the header chip and the status menu); × removes it. |
| **Fallback scene** | Scene used by rooms without their own scene for this state. **general (…)** = the general fallback from tab General. |
| **Off delay (min)** | How long the light stays on in this state after leaving. Empty = **like room**. A scene's own **Off delay in this state** wins. |

The state *Off* has no extra fields.

**Add a state**: type a name in **New state, e.g. movie** and press **Add**. The id is created from
the name (lower case, `_` instead of spaces). The id must match the value of your state entity
(case-insensitive; the name works too). Built in: `idle`, `awake`, `sleep`, `nothome`, `off`.

## Profiles

Title: **Profiles (other people)**. While the trigger applies (e.g. a certain person is home), this
profile's scenes are used. If a room has no profile scene for a state, the normal one applies.

| Field | What it does | Default |
|---|---|---|
| **Add profile** | Asks for a **Profile name** and creates the profile. | – |
| Name | Editable name. | – |
| **active** / **inactive** | Whether the trigger applies right now. | – |
| **Trigger (entity)** | Any entity; `person.*` entities are suggested. | – |
| **when state** | The state of the trigger that activates the profile (case-insensitive). | `home` |
| **Delete profile** | Deletes the profile. Its scenes in the rooms stay stored but are no longer used. | – |

The profile scenes themselves are set in the panel, tab **Scene** ([Panel and map](panel-and-map.md#scene-tab)).
If several profiles apply at the same time, the first in the list wins.

## Map & defaults

### Floor plan

| Field | What it does | Default |
|---|---|---|
| **Upload image** / **Replace** | PNG, JPG or WebP, max. 15 MB. One pixel in the image = one point on the map. | – |
| **Remove** | Deletes the floor plan image. | – |
| **Show floor plan on the map** | Shows or hides the image. Without a floor plan, rooms are drawn with walls and snap together while dragging. | on |
| **Opacity … %** | Transparency of the image. | 60 % (10–100) |

Afterwards use **Move cards** on the map to drag the zones onto the rooms – see
[Panel and map](panel-and-map.md#floor-plan).

### Defaults for new zones

These values are copied into a zone when it is created. Changing them does not change existing
zones.

| Field | Default |
|---|---|
| **Turn-on delay** | 0 s |
| **Turn-off delay** | 60 s |
| **… in sleep mode** | 300 s |
| **… on handoff** | 10 s |
| **Ticket duration** | 30 s |
| **Prepare at** | 15 % |
