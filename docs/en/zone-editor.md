# Zone editor

[← Documentation](README.md)

Open the editor with the round **+** button on the map (**New zone**), with the pencil in the zone
panel (**Edit**) or with ✎ on a zone card while **Move cards** is active. Only administrators can
use the editor.

The editor has four tabs: **General**, **Behavior**, **Neighbors** and **Scenes**. A dot (•) after
the title means unsaved changes. Nothing is stored until you press **Save**; **Cancel** asks
before discarding changes. Deleting a zone turns its lights off.

Defaults below come from `const.py` (`default_zone` and `DEFAULT_SETTINGS["defaults"]`) and from
`frontend/pages/page-zone-editor.js`. The time defaults of a new zone come from
**Settings → Map & defaults → Defaults for new zones**.


## Tab General

### Basics

| Field | What it does | Default / typical |
|---|---|---|
| **Home Assistant area** | Only for rooms. The room's lamps come from exactly this area. Areas already used by another room are marked "(already room …)". If you never chose one, SbL guesses the area by name ("Detected by name so far. Saving stores the area permanently."). | – |
| **Name** | Name on the map, in the panel and in the device name (`SbL <name>`). The zone id is created from it on first save. | required |
| **Icon (mdi:…)** | Material Design icon of the zone card. | `mdi:texture-box`; doors `mdi:door`; sub-zones `mdi:sofa-single-outline` |
| **Room** / **Door** / **Sub-zone** | Zone type, see [Concepts → Zones](concepts.md#zones). | Room |
| **Belongs to room** | Only for sub-zones: the room it lies in. | – |

### Take over from the area

Shown for a **new room** after you chose an area. It lists the lamps, presence sensors, light
sensor and humidity sensor of the area; tick what you want and press **Take over**:

| Found | What **Take over** fills in |
|---|---|
| Lamps | Base scenes: *Idle* 100 % warm white (3000 K), *Awake* 40 % (2700 K, 8 s transition), *Sleep* off, *Not Home*/*Off* blocked, your own states "like Idle" (fallback to *Idle*). On/off-only lamps are just switched on. |
| Presence | The ticked sensors under **Presence sensors**. Occupancy/presence sensors are preferred; motion sensors or radar "target" counters are used if there are none. |
| Light sensor | Light sensor of the room, **Switch point** 30 lx. |
| Humidity (optional, unticked by default) | Hold rule: keep light/fan on above 70 %, off below 63 %, max 2 h. Switches whose name contains "switch" are held, otherwise all lamps. |

Everything stays editable; the zone is created only with **Save**.

### Set up sub-zone (new sub-zones)

| Field | What it does |
|---|---|
| **Sensor** | Presence sensor of the sub-zone. Sensors from the parent room's area are listed first. |
| **Lamps from … switched by the sub-zone** | Tick the room's lamps the sub-zone should control. Ticked lamps start with the current scene of the room in every state (editable in **Scenes**). All other lamps stay with the room. |

### Set up door (new doors)

| Field | What it does | Default |
|---|---|---|
| **Which rooms does the door connect?** | The neighbours that get a ticket (same as tab **Neighbors**). A door usually connects two rooms. | – |
| **Sensor** | Presence sensor of the door. Sensors from the chosen rooms are listed first. | – |
| **Ticket duration** | How long the neighbours may turn on after the door was entered. | 20 s for new doors |
| **Prepare at** | Brightness for pre-lighting the neighbours; 0 = off. | 30 % for new doors |

> Choosing the type **Door** for a new zone sets ticket duration 20 s and prepare
> 30 %, independent of the defaults in the settings.

### Presence sensors

| Field | What it does | Default |
|---|---|---|
| **+ Add sensor (search name or entity)** | Adds a sensor. The list offers presence/occupancy/motion binary sensors and counting sensors. | – |
| **occupied from** … **(counts people)** | Only for numeric sensors: the zone is occupied from this value on. The value also counts as the number of people. | 1 |

Several sensors: the zone is occupied as soon as one reports. For counting radar sensors, enable
multi-target tracking on the radar.

### House state

| Field | What it does | Default |
|---|---|---|
| **Own state entity (empty = global: …)** | A separate state entity just for this zone (`input_text`, `input_select`, `select`). Only needed if this zone has its own state, e.g. a kids' room that is already asleep. | empty = global |

### Features

Switch on only what this zone needs. A switched-off feature hides its fields and has no effect;
switched-on features get their settings in tab **Behavior** (neighbors: own tab) and appear up
front in the zone panel's **Settings** tab, each with **?** for an explanation.

![Features in the zone editor](../screenshot-zone.png)

| Feature | What it does |
|---|---|
| **Light follows you** | Lamps near you shine fully, distant ones are dimmed. |
| **Fade out** | When the room becomes empty, dim first, then off after the off delay. |
| **Dimmer knob** | A rotary knob dims all lights in the room together. |
| **Keep on while humid** | Fan or lamp stays on as long as it is humid. |
| **Wake-up light** | Sunrise before you wake up. |
| **Light sensor** | Also switch on outside the time window when the room is dark. |
| **Ticket** | Only switches on if a door was entered first – against false triggers. |
| **Own off times (sleep, room change)** | Without: the normal off delay always applies. |
| **Neighbors** | On entering, neighboring rooms get a ticket and pre-light dimmed. Always on for doors. |
| **Own house state** | This zone follows its own state entity (e.g. the kids' room is already asleep). |
| **Own light** | Only for doors: the door has its own lamps (e.g. hallway light). Then it gets scenes, time window and light sensor. Switching it off removes the lamps from the door's scenes (after a confirmation). |

Sub-zones have no features of their own: they take time window, features and house state from
their room. Zones from older versions are migrated automatically – a feature that was already in
use is switched on, so nothing changes in behavior.

For tuning tips see [Tuning your settings](tuning.md).

## Tab Behavior

### Times

| Field | What it does | Default |
|---|---|---|
| **On delay** | How long presence must be detected before the light turns on. 0 = immediately; higher against false triggers. | 0 s |
| **Off delay** | How long the light stays on after the last presence signal. | 60 s |
| **… in sleep mode** | Off delay in state `sleep` (longer, so nothing turns off at night). | 300 s |
| **… on handover** | Off delay when a neighbouring room turns on via a door. | 10 s |

A scene's **Off delay in this state** and a state's **Off delay (min)** (Settings → States) take
precedence over these values – see [How SbL decides](concepts.md#how-sbl-decides).

### Time window

Hidden for doors without own lamps.

| Option | What it does | Default |
|---|---|---|
| **Global time window** | The room switches inside the global time window (Settings → **Time & light**), outside only if its light sensor says it is dark. | selected |
| **Always switch** | The room switches around the clock (e.g. no window). Time window and light sensor do not apply. | – |

### Light sensor (this room)

Shown when **Global time window** is selected.

| Field | What it does | Default |
|---|---|---|
| **Also turn on outside the time window when it is dark here** | Enables the light sensor. | off |
| **Light sensor** | An illuminance sensor (`lx`). If the room shares another room's sensor (set in Settings → Time & light) the editor shows "Uses the light sensor of …". | – |
| **Switch point** | Below this value (lx) the room also turns on outside the time window. | 30 lx |

If the sensor reports nothing, only the time window applies. Once the light is on, brightness is
no longer checked.

### Keep on at high humidity

Rooms only.

| Field | What it does | Default |
|---|---|---|
| **Keep the chosen lamps/switches on while the sensor is above the threshold** | Enables the hold rule. | off |
| **Sensor (humidity)** | The sensor to watch. | – |
| **Keep on above** | Hold starts above this value. | 70 % |
| **Off again below** | Hold ends below this value. | 63 % |
| **At most** | Maximum hold time. | 120 min |
| **These stay on:** | Lamps that stay on. The list shows the room's lamps and scene lamps. | – |

> The list may also offer `switch.*` entities. SbL itself only switches `light.*` entities, so it is
> unclear from the code whether a switch in this list is ever held – prefer lamps here.

### Natural light

Rooms only.

| Field | What it does | Default |
|---|---|---|
| **Light follows you** | Lamps near the occupied spot (sub-zone or door) shine as in the scene, distant ones are dimmed. Needs sub-zones or doors inside the room card and lamp positions on the map. | on |
| **Distant lamps** | Share of the scene brightness for the farthest lamps. 100 % = don't dim. | 30 % |
| **Range** | Distance on the map (px) up to which the dimming increases. | 450 px (100–1200) |
| **Follow in these states** | Unticked states use the full scene in the whole room (e.g. *Work*). Fading out when leaving still applies. | all ticked |
| **Fade out when leaving** | When the room becomes empty, the light dims down and only turns off after the off delay. | on |
| **Brightness while fading out** | Share of the brightness while fading. | 40 % (5–90) |

### Dimmer knob

Rooms only.

| Field | What it does | Default |
|---|---|---|
| **Rotary knob dims all lights in the room** | Enables the knob. | off |
| **Knob (action sensor or event)** | `sensor.…_action` or an `event.*` entity. "Now: …" shows its current state. | – |
| **Step per detent** | Change per rotation step. | 10 % (2–25) |
| **Memory time** | For this long after turning off, the room comes back dimmed. | 30 min (0–120) |

### Wake-up light

Rooms only.

| Field | What it does | Default |
|---|---|---|
| **Wake-up light on (sunrise)** | Enables the wake-up light. | off |
| **Start** | Start of the sunrise. | 04:30 |
| **Full brightness at** | End of the sunrise; "Duration: … min" is shown. | 05:00 |
| **Days** | Weekdays on which it runs. | Mon–Fri |
| **Lamps and offset** | Tick the lamps; **starts after** … min delays a single lamp. | none |
| **Final color** | Colour at the end; presets **Warm white**, **Soft**, **Neutral**, **Daylight**. | Warm white |
| **Final brightness** | Brightness at the end. | 100 % (10–100) |
| **Only wake in house state** | Only start if the house state is this one; **any** = always. | `sleep` |
| **Hold without state change** | How long the light holds after the end if the house state does not change. | 120 min (10–240) |
| **Don't wake if …** | Calendars, `input_boolean` or `binary_sensor` entities. If one is on (state `on`, `true` or `home`), there is no wake-up light that day. | – |
| **Keyword** | Calendars only: count only events containing this word (in title or description); empty = any event. | empty |

### Ticket

| Field | What it does | Default |
|---|---|---|
| **Only turn on with a ticket** | The zone only turns on after a door was entered or the ticket source triggered. | off |
| **Additional ticket source (optional)** | An entity (typically a door contact or presence sensor). When it turns `on`, the zone gets a ticket. | – |
| **Ticket duration (source)** | Ticket length from that source (also the default for `sbl.grant_ticket`). | 30 s |

## Tab Neighbors

Title: **Who gets a ticket when “…” is entered?**

| Field | What it does | Default |
|---|---|---|
| Zone checkboxes | The zones that get a ticket (and preparing) when this zone becomes occupied. | none |
| **Ticket duration** | How long the neighbours may turn on after entering. | 30 s (doors: 20 s) |
| **Prepare at** | Pre-light neighbours at this brightness; **off** at 0 %. | 15 % (doors: 30 %) |

The card **This zone gets tickets from** lists all zones that have this zone as neighbour.

## Tab Scenes

Hidden for doors without own lamps. At the top one button per state; blocked states show ⛔,
others the number of lamps.

| Field | What it does | Default |
|---|---|---|
| **Don't turn on in this state** | Blocked: the zone does not turn on. If it is on when switching to this state, the light turns off. | *Not Home*, *Off*: on |
| **Transition time** | Fade time when the scene is switched on. | *Idle* 1 s, *Sleep* 2 s, others 0–1 s |
| **Off delay in this state** | How long the light stays on once the room is empty in this state; empty/0 = the room's off delay (in *sleep*: **… in sleep mode**). | empty |
| **Without own lights: scene from** | If this scene has no active lamps, the lamps of the chosen state are used. | – |

### Lights in “…”

Each lamp row:

| Control | What it does |
|---|---|
| Checkbox (**active**) | Unticked: the lamp is part of the scene but turned off (useful in sub-zones). |
| **Brightness … %** | 1–100 %. |
| **Keep color** / **White tone** / **Color** | Keep the lamp's current colour, set a white tone in Kelvin (within the lamp's range) or an RGB colour. Only offered if the lamp supports it. |
| Delete | Removes the lamp from the scene. |

**Lamps from other rooms** lists lamps of this scene whose home is another room.

| Button | What it does |
|---|---|
| **+ Add light** | Adds a `light.*` entity (with its current brightness/colour if it is on, else 80 %). |
| **Capture current** | Copies the current state of all lamps of this scene from Home Assistant. |
| **Preview** | Switches the lamps right away as set here (without saving). |

Profile versions of scenes are not edited here but in the panel tab **Scene** – see
[Panel and map](panel-and-map.md#scene-tab).
