# Concepts

[← Documentation](README.md)

This page explains the building blocks of SbL and how they work together. The last section,
[How SbL decides](#how-sbl-decides), walks through one decision step by step.

## Glossary

| Term | In one sentence |
|---|---|
| Zone | A room, a part of a room (sub-zone) or a door that SbL controls. |
| Room | The normal zone type: has sensors, lamps and scenes. |
| Sub-zone | A spot inside a room (couch, table). Changes only some lamps of its room while occupied. |
| Door | A doorway (also a passage or stairs). Entering it gives the neighbouring zones a ticket and can light them dimmed in advance. |
| Ticket | Short permission for a zone to turn on. Needed only by zones with **Only turn on with a ticket**. |
| Prepare | Neighbouring rooms are lit dimmed as soon as you enter a door. |
| Handover | When a neighbouring room turns on via a door, the room you left turns off faster. |
| House state | The mode of the home, e.g. *Idle*, *Sleep*, *Not Home*. Chooses the scene. |
| Scene | Lamps, brightness and colour of one zone in one house state. |
| Profile | Alternative scenes while a trigger applies (e.g. a guest is home). |
| Natural light | Lamps near your spot are bright, lamps farther away are dimmed. |
| Fade out (soft off) | When the room becomes empty, the light dims down first and turns off later. |
| Hold | Selected lamps stay on while a sensor (e.g. humidity) is above a threshold. |
| Wake-up light | A sunrise in the morning before you wake up. |
| Light sensor / switch point | Outside the time window, a room still turns on if it is darker than the switch point. |
| Time window | The time of day in which rooms switch on (by sun or fixed times). |
| People count | Number of people reported by counting sensors (e.g. radar). |

## Zones

Every zone has one of three types (zone editor → **General**):

- **Room** – the normal case. A room can be linked to a Home Assistant area; its lamps then come
  from exactly that area (**Home Assistant area**).
- **Sub-zone** – lies in a room (**Belongs to room**). See [Sub-zones](#sub-zones).
- **Door** – a doorway with its own presence sensor; with the feature **Own light** it can have
  lamps of its own. See [Doors and tickets](#doors-and-tickets).

Rooms and sub-zones get their own Home Assistant device with entities
([Entities and services](entities-and-services.md)). Doors do not.

Each zone has an **id** that is created from its name when you save it for the first time (lower
case, umlauts written out, other characters replaced by `_`, e.g. *Living room* → `living_room`).
The id is shown in the panel header under the zone name and is what the services expect as
`zone_id`. Renaming a zone later does not change its id.

### Presence and people count

A zone can have several presence sensors. It is **occupied as soon as one sensor reports**.

- On/off sensors (`binary_sensor`, `input_boolean`, `switch`, `light`, `fan`, or any entity whose
  state is `on`/`off`) count as occupied when `on`.
- Numeric sensors (e.g. a radar "target count") count as occupied when the value is at least
  **occupied from** (default 1). Their value is also the number of people.
- Sensors that are `unavailable` or `unknown` are ignored. If *all* sensors of a zone are
  unavailable, SbL keeps the last known value – a short radio dropout does not turn your light off.

The **people count** of a zone is the highest count of all active sensors (at least 1 when
occupied). It is shown in the **Live** tab and as the zone's people sensor. It is informational:
SbL does not change the light based on the number of people.

## House states

The house state decides which scene a zone uses. SbL reads it from an entity:

- By default `select.sbl_active_state` (created by SbL; options are the names of your states).
- Or your own entity (**Settings → General → Where does the state come from?**), e.g. an
  `input_select`, `input_text` or `select` that your automations set.
- A single zone can use its own entity (zone editor → **General → House state**), e.g. a kids'
  room that is already asleep.

Built-in states: `idle`, `awake`, `sleep`, `nothome`, `off`. They cannot be deleted. You can add
your own states (e.g. `movie`, `work`, `party`) in **Settings → States**.

The value of the entity is matched against the state **id** or its **name** (case does not
matter). If the entity is `unknown`/`unavailable` or empty, SbL uses the **Fallback scene for
unknown states** (default `idle`). A value that is not defined as a state is still used as an
id (lower case, spaces become `_`) – then the fallback chain below applies.

The state `sleep` is special in one way: a zone uses its **… in sleep mode** off delay in this
state (longer, so nothing turns off at night).

## Scenes and fallbacks

A scene belongs to one zone and one state and contains:

- the lamps with brightness and either a white tone (Kelvin) or an RGB colour (or "keep colour"),
- a **Transition time** in seconds,
- optionally **Off delay in this state** (minutes),
- optionally **Don't turn on in this state** (blocked),
- optionally **Without own lights: scene from** another state.

Which scene is used? SbL looks in this order:

1. If a [profile](#profiles) is active and the zone has a profile version of this state's scene,
   that one.
2. The zone's own scene for the state.
3. The state's **Fallback scene** (Settings → States), if the zone has a scene for it.
4. The general **Fallback scene for unknown states** (Settings → General).
5. Nothing → the zone does not turn on ("No lights set for state …").

Inside the chosen scene: if it has no active lamps but **Without own lights: scene from** is set,
the lamps of that other scene are used.

**Blocked** scenes (default for *Not Home* and *Off*) never turn the zone on. If a zone is on when
the house changes to a blocked state, its light turns off.

## Sub-zones

A sub-zone (for example the couch in the living room) has its own sensor. While the room is lit
and the sub-zone is occupied (after the sub-zone's on delay), the sub-zone's scene is laid over
the room's scene:

- it changes only the lamps it sets itself; all other lamps stay as in the room,
- a lamp that is switched off (inactive) in the sub-zone scene is turned off,
- if two occupied sub-zones set the same lamp, the brighter setting wins.

A sub-zone never turns on by itself: if the room is off, it waits ("… is off – waiting for the
room"). When the sub-zone is empty, the room's scene comes back after the sub-zone's off delay.
Sub-zones follow the house state, time window and light sensor of their room.

When you save scenes of a sub-zone in the panel, only what differs from the room's scene is saved.

## Doors and tickets

A door is a doorway, passage or stairs with its own presence sensor. In the zone editor tab
**Neighbors** you tick which zones get a ticket when it is entered (a door usually connects two
rooms).

When someone enters the door:

1. Every neighbour gets a **ticket** for the **Ticket duration** (seconds).
2. If **Prepare at** is above 0 %, every neighbour that is off and empty turns on dimmed: the
   lamps of its current scene, but at most at this brightness. This only happens if the neighbour
   would be allowed to turn on (time window, light sensor, state not blocked, has lights).
3. If nobody enters the prepared room before the ticket runs out, it turns off again
   ("not entered").
4. When the room's own sensor confirms presence, it turns on its full scene (the on delay is
   shortened to 0.3 s for a prepared room).

A door without own lamps only passes on tickets and preparing. You can still give a door its own
lamps (**Door has own lamps**); then it behaves like a small room.

Rooms can have neighbours too (tab **Neighbors**): when a room becomes occupied it hands out
tickets and preparing to its neighbours in the same way.

### Ticket required

With **Only turn on with a ticket** a zone only turns on if it holds a valid ticket (or is
prepared). Tickets come from:

- a door (or room) that lists this zone as neighbour,
- the **Additional ticket source (optional)** – any entity; when it changes to `on` the zone gets a
  ticket for **Ticket duration (source)**,
- the service `sbl.grant_ticket` or the **Ticket** test button.

This prevents false triggers, e.g. from pets or a radar that sees through a wall. Once the light
is on, the zone no longer needs a ticket.

### Handover

When a zone turns on, SbL looks for zones connected to it through a door (zones listed together in
the same door's neighbours, and the door itself). Every such zone that is **lit and empty** gets a
shorter off timer: its **… on handover** time (default 10 s). The light walks with you; the room
you left goes dark quickly. A room where someone is still present stays on – two people in two
rooms do not disturb each other.

## Profiles

A profile (Settings → **Profiles**) has a **Trigger (entity)** and a state (**when state**,
default `home`). While the entity has that state (case does not matter), the profile is active and
its scenes are used. Example: `person.guest` is `home` → scenes for "with guests".

- Profile scenes are optional per zone and state. Where none exists, the normal scene applies.
- Profile scenes are created and edited in the panel, tab **Scene**: pick the profile in the
  switch at the top (**Normal** / your profiles), then edit and save the scene.
- If several profiles apply, the first one in the list wins.
- When a profile starts or ends, lit zones switch to the matching scene right away.

## Natural light (light follows you)

In a room with **Light follows you** enabled (default on), lamps near your spot shine as in the
scene and lamps farther away are dimmed. The "spots" are the sub-zones of the room and the doors
whose card lies inside (or at the wall of) the room card on the map. Distances are measured on the
map between the spot and the lamp icons, so lamps need a position on the map.

- **Distant lamps**: brightness share at the far end (default 30 %; 100 % = don't dim).
- **Range**: distance in map pixels over which the dimming increases (default 450 px).
- **Follow in these states**: untick states in which the full scene should always apply
  (e.g. *Work*).
- If no spot is occupied, the full scene applies. A sub-zone stays the reference point for two
  minutes after it became empty, so a short sensor dropout does not change the light.

## Fade out when leaving (soft off)

With **Fade out when leaving** (default on, 40 %), a room that becomes empty first dims all its
lamps to that share of their brightness and only turns off after the off delay. If you come back
in time, the full scene returns. Fading only happens for rooms and only if the off delay is longer
than 3 seconds.

## Hold (keep on at high humidity)

Typical case: a bathroom fan is wired to the light. With **Keep on at high humidity** the chosen
lamps stay on when the room turns off while the sensor value is above **Keep on above** (default
70 %). They turn off when the value drops below **Off again below** (default 63 %) or after
**At most** minutes (default 120). After the maximum time the hold only starts again once the value
has dropped below the off threshold.

SbL never turns lamps on for a hold; a lamp turned off by hand stays off. Without a sensor reading
there is no hold.

## Dimmer knob

A rotary knob (an action sensor `sensor.…_action` or an `event.*` entity) can dim all lamps of a
lit room together, keeping the ratio of the scene. The dimmest lamp turns off first and comes back
when you turn up. The dim level applies until the house state changes or the room stays empty
longer than the **Memory time**. Recognised actions: `rotate_left`, `rotate_right`,
`brightness_step_up`/`_down`, `brightness_move_up`/`_down`, `dial_rotate_left_step`/`_slow`/`_fast`,
`dial_rotate_right_step`/`_slow`/`_fast`, `rotate_left_quick`, `rotate_right_quick`.

## Wake-up light

A room can run a sunrise: between **Start** and **Full brightness at** the selected lamps go from
1 % deep red through orange to the **Final color** at **Final brightness**. Each lamp can start
later (**starts after** … min). After the end the light holds until the house state changes (e.g.
to *Awake*) – then the room takes over with its scene – or until **Hold without state change** is
over.

The wake-up light runs only on the selected **Days**, only if the house state matches
**Only wake in house state** (default `sleep`, or *any*), and not if one of the entities under
**Don't wake if …** is on (calendars: while an event is running, optionally only if it contains the
**Keyword**). SbL fires the event `sbl_wake` (see [Entities and services](entities-and-services.md#events)).
Turning off one of the wake-up lamps by hand ends the wake-up light.

SbL checks the schedule every 20 seconds, so the start can be up to 20 s late.

## Light sensor and time window

There is **one** time window for all rooms (Settings → **Time & light**): by sun (from sunset +
offset to sunrise + offset; default −30 / +30 min) or fixed times (default 18:00–07:00).

- Inside the time window a room always switches.
- Outside, it still turns on if its light sensor is **below** the **Switch point** (default 30 lx).
- If the light sensor has no reading (unavailable), only the time window applies.
- Once the light is on, brightness is no longer checked (the light itself would make the room
  bright).
- A room with **Always switch** ignores time window and light sensor (e.g. a bathroom without
  window).
- With **Respect time windows** unticked, all zones switch around the clock (for testing).

A room can share the light sensor of another room (Settings → Time & light → **Light sensor** →
**share from …**); the switch point stays its own.

## Turned off by hand

If someone turns off a lamp that SbL turned on (from a wall switch, an app or another automation)
while the zone is lit, SbL forgets that lamp. When the last SbL lamp of the zone is turned off by
hand and **Turned off by hand → zone pauses until it is empty** is on (default), the zone pauses:
it does not turn on again until it has been empty for the off delay.

When a room turns off, SbL turns off the lamps it switched on **and** all lamps placed on the room
card that are on – also those switched on by hand. Lamps that another lit zone is using stay on.

## How SbL decides

Every time a sensor, the house state, a profile or a timer changes, SbL evaluates the zone:

1. **Read the sensors** → occupied or empty, people count. A test override (**Presence on/off**)
   replaces the sensors.
2. **Is automation on?** If SbL is paused globally (`switch.sbl_enabled`) or the zone's
   **Automation for this zone** is off → nothing happens (phase *Paused* / *Disabled*).
3. **Wake-up light running?** Then the zone holds and waits for it to end.
4. **Occupied:**
   - Light already on → stays on, the off timer is cancelled (a fading room becomes bright again).
   - Turned off by hand and paused → stays off (phase *Turned off by hand*).
   - Door without lamps → only passes on tickets.
   - Otherwise the **checks** run in this order; the first that fails is shown as the reason
     (phase *Waiting*):
     1. time window – outside it only if the light sensor is below the switch point,
     2. a scene exists for the state and is not blocked,
     3. the scene has lamps,
     4. ticket, if required (a prepared zone counts as having one).
   - All passed → **on delay** (0 = immediately) → the scene turns on, adjusted by natural light,
     occupied sub-zones and the dimmer knob → **handover** to connected rooms.
5. **Empty:**
   - Light on → **off delay** starts (and the room fades out if enabled). The off delay is chosen
     in this order: the scene's **Off delay in this state** → the state's **Off delay (min)** from
     Settings → States → **… in sleep mode** (only in state *sleep*) → **Off delay**.
   - Prepared → waits for presence until the ticket runs out.
   - Otherwise → *Empty*.
6. **When the house state changes** and **On state change, update zones that are on** is on, lit
   zones switch to the new scene. If the new state is blocked or has no lamps, lit zones turn off
   (this happens even if the option is off).

Zones that are waiting are re-checked every 20 seconds, so a room turns on as soon as the time
window opens. A changing light sensor value is checked immediately.

### Phases

| Phase (UI) | Meaning |
|---|---|
| **Empty** | No presence, light off (or held by a hold rule). |
| **Waiting** | Occupied, but a check failed (time, brightness, blocked state, no lamps, no ticket). |
| **Turning on** | On delay running. |
| **On** | Light on (also while a wake-up light is running). |
| **Turning off** | Empty, off delay running. |
| **Prepared** | Lit dimmed by a door, waiting for presence. |
| **Turned off by hand** | Paused after a manual off, until empty. |
| **Paused** | SbL is paused globally. |
| **Disabled** | Automation for this zone is off (or a sub-zone without room). |
