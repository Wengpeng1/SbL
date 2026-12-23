# Panel and map

[← Documentation](README.md)

The SbL panel (**Sensor Based Lighting** in the sidebar) shows all zones on a map. Tap a zone to
open its panel on the right (on phones: a sheet from the bottom that you can drag larger or smaller
– tap the handle for the next size).

Everybody who can open the panel sees the live state and can switch lamps. Editing zones, the
settings and the test buttons are for administrators only.

<!-- screenshot: map with zone panel open -->

## Header

| Element | What it does |
|---|---|
| House state chip | Shows the current house state (with its colour mark). Tap it to pick a new state: **Set state** sets the entity directly, **Request state (your automation sets it)** fires an event – see [Settings → Status button](settings.md#status-button-top-of-the-panel). |
| Profile chip | Shown while a profile is active (**Active profile – its scenes apply**). |
| **Time off** | Shown when time windows are off globally. Tap to open the settings. |
| **active** / **paused** | Turns SbL on/off for the whole home (`switch.sbl_enabled`). |
| Gear / floor plan icon | **Settings** / **Back to map**. |

## The map

### Zone cards

Rooms and sub-zones are cards, doors are small door icons. A card shows the zone name, the lamps
of the room as icons (lit lamps glow in their colour), presence and a short status:

- a timer, e.g. **on in …**, **off in …**, **ready …** (prepared), **Ticket …**,
- if the zone is occupied but dark, a short reason: **time of day**, **too bright**, **no ticket**,
  **state locked**, **room off**, **no lamps** or **no light**,
- a flask icon while a test is active (**Test active**).

Lines between zones show the neighbour links of doors.

### Toolbar

| Button | What it does |
|---|---|
| **Move cards** | Edit mode: tap a card to select it, drag to move, drag the corner ↘ to resize, ✎ opens the editor. Lamp icons can be dragged inside the card. Press again (✓) to finish. |
| **Adjust floor plan** | (in edit mode) Drag the floor plan image, scale it (−/+ or slider, 20–300 %), upload or replace the image, show/hide it and set its transparency. |
| **Show all** | Zooms so that all zones are visible. |

Zoom with the mouse wheel or with two fingers; drag the empty map to move it.

<!-- screenshot: map in edit mode -->

### Floor plan

1. Upload an image in **Settings → Map & defaults → Floor plan** (PNG, JPG or WebP, max. 15 MB) or
   directly on the map with **Adjust floor plan → Upload image**.
2. Press **Move cards**, then **Adjust floor plan** and drag/scale the image until it fits.
3. Leave the floor plan mode and drag each zone card onto its room; resize it with the corner.

Without an image you build the floor plan from the room cards: they are drawn with walls and snap
together while dragging so neighbouring rooms share a wall.

### Placing lamps

Each room card shows the lamps of the room. In **Move cards** mode drag the lamp icons to where the
lamps really are. The positions are used for [natural light](concepts.md#natural-light-light-follows-you)
(distance between your spot and each lamp). The icon type (**Ceiling light**, **Pendant light**,
**Ambient light**, **LED strip**, **Floor lamp**, **Wall light**, **Spot**, **Other**) can be changed
in the lamp view (**Type / icon on the map**) or in the **Scene** tab (**Type / icon**).

Tap a lamp on the map (outside edit mode) to open the [lamp view](#lamp-view).

### Radar calibration

If a presence sensor of a room belongs to a radar device that exposes target coordinates
(entities named like `sensor.…_target_1_x` / `sensor.…_target_1_y`, as for example an LD2450 via
ESPHome), SbL shows a **Radar** section in the **Live** tab with the detected targets, and can draw
the people as dots on the map. Detection zones of the radar (`number.…_zone_1_x1` … `_y2`) are drawn
too.

To place the radar's view correctly on the map:

1. **Live** tab → **Calibrate radar on the map** (or **Adjust radar on the map** if already
   calibrated).
2. Make sure only one person is in the room. The bar shows what the radar sees right now
   (**Radar sees you: … m sideways · … m ahead**).
3. **Point 1**: stand somewhere in the room (a corner is best), keep still and tap the map exactly
   where you are.
4. Repeat for more points. At least 3 are needed; 4–5 far apart are more accurate. If the points
   are almost on one line, SbL asks for a spot further to the side. **Remove last** undoes a point.
5. **Apply**. With 4 or more points SbL shows the deviation (**Calibrated with … points, deviation
   about … cm**).

Later you can **Add points** (existing ones are kept), **Recalibrate** from scratch or close with
**Done**.

## Zone panel

The header shows the zone icon, name, type and the zone id (needed for services), plus **Edit**
(pencil) and **Close**. Tabs: **Live**, **Scene**, **Settings**, **History**.

### Live tab

At the top: the phase (see [Concepts → Phases](concepts.md#phases)) and the reason in plain words,
e.g. "Outside the time window (21:10–07:30)". Below, a chain of checks – green = fine, red = blocks:

| Row | Shows |
|---|---|
| **Sensors** | occupied/empty, number of people, each sensor with its state. "Test: …" if a test override is active. |
| **Automation** | **on**, **SbL paused globally** or **Zone off**. |
| **Time window** | The current window, **all day** (always switch) or **Time windows off globally**. |
| **Light sensor** | Value and switch point: dark / bright / **no reading – only the time window applies**. |
| **House state** | Active state, the scene actually used (→ scene …), **blocked**, **no lights**, or for doors **only passes on tickets**. A note shows fallbacks ("“movie” not set → idle"). |
| **Ticket** | **valid, … left** (with source), **missing (required)** or **none**. |
| **Delay** | Running on/off delay with time left, otherwise **not running**. |
| **Light** | **on – scene “…”** with the lamps SbL switched, **prepared (dimmed)**, **turned off manually – paused** or **off**. |
| **Follow me** | Natural light: at which spot, **last at …**, **fading out (room empty)**, **no spot occupied → full scene**, and the available spots/doors. |
| **Dimmer knob** | **… % of the scene**, **kept until …**, button **back to scene**. |
| **Wake-up light** | **next time …**, **running · … % · full at …**, **done – holding until the state changes**; buttons **Test (1 min)** and **Cancel**. |

Then the **Radar** section (if available) and two buttons:

- **Room off (n)** – turns off the lit lamps of this room.
- **All off (n)** – turns off all lit lamps of all zones (asks first).

**Testing** (administrators):

| Button | What it does |
|---|---|
| **Presence on** / **Presence off** | Overrides the sensors, so you can walk through sequences from the sofa. |
| **Sensors** | Ends the override; the real sensors count again. |
| **Ticket** | Gives the zone a ticket (zone's ticket duration). |
| **Light on** | Turns on the scene of the current state right away (like `sbl.activate_zone`). |
| **Reset** | Turns the zone off, clears timers, ticket, pause, test override and test state. |

### Scene tab

<!-- screenshot: zone panel, tab Scene -->

| Element | What it does |
|---|---|
| Profile switch | Only if profiles exist: **Normal** or a profile. Edits then go to that profile's version of the scene. "now" marks the active one. |
| **Choose state** | All states with what they do: **n on**, **blocked**, **no scene**, "→ …" (uses another scene), **+n other** (lamps from other rooms). "now" marks the scene in use. |
| **Edit “…”** | Shows the scene on the lamps. Adjust them, then **Done – save** (or **Cancel**). They are saved exactly as they are lit then. For sub-zones only what differs from the room's scene is saved. |
| **▶ preview** | Shows the scene on the lamps without editing. |
| **🧪 as test state** | From now on the zone switches with this state, just like in everyday use (sensors, ticket, times). Max. 30 min; **Stop** ends it. |
| **Lamps of this scene:** | **own settings** or **like “…”** (use the lamps of another state's scene). Switching to "like …" deletes the scene's own lamp settings (asks first). |
| Profile hint | "“…” has its own version of this scene" with **Delete version**, or "For “…” the normal scene applies here". |
| Lamp cards | Tap the icon to switch the lamp now (not saved). Open a card to see the controls (while editing) and **Type / icon**. |
| **Lamps from other rooms** / **+ Lamp from another room …** | Add lamps of other areas to this scene (while editing), e.g. a hallway lamp. |

A blocked state shows "“…” is blocked: lights stay off. Unblock it in the zone editor under
“Scenes”."

### Settings tab

Quick settings of the zone; changes apply immediately. Everything else (sensors, scenes, neighbours)
is in the editor.

| Field | Same as in the editor |
|---|---|
| **Automation for this zone** | Zone on/off (also the zone switch entity). |
| **Turn-on delay** | **On delay** |
| **Turn-off delay** | **Off delay** |
| **Turn off in sleep mode** | **… in sleep mode** |
| **Turn off on handover** | **… on handover** |
| **Ticket duration (giver)** | **Ticket duration (source)** – only if a ticket is required. |
| **Ticket for neighbors** | **Ticket duration** in tab Neighbors – only if the zone has neighbours. |
| **Prepare at** | **Prepare at** – only if the zone has neighbours. 0 = off. |

### History tab

The log of the zone since the last restart (up to 80 entries per zone, newest first): presence,
light on/off with scene and number of lamps, reasons for not turning on, tickets, handovers, tests,
wake-up light and hold events.

## Lamp view

Tap a lamp on the map. The view controls this one lamp directly:

| Control | What it does |
|---|---|
| Bulb button | Toggle the lamp (**Tap to turn on/off**). |
| **Brightness** | 1–100 %. |
| **White tone** | From **warm** to **cold** (within the lamp's range). |
| **Favorites** | Colour and white-tone favourites (shared by all lamps). **Save current color** adds the current colour; **edit** lets you remove favourites. |
| **Color** | Colour wheel and **Pick exact color**. |
| **Effect** | Effects of the lamp, if it has any. |
| **Type / icon on the map** | Icon type on the map (administrators). |
| **Save like this to scene “…” (…)** | Saves the lamp's current look into the running scene of this zone – or of another zone that is occupied or lit right now (e.g. a lamp that shines into the bedroom). Not offered if the running scene is blocked. With an active profile it goes into the profile's version. |
| **In scenes of** | Zones whose scenes use this lamp. |

Changes in the lamp view apply now only. SbL resets the lamp to the scene next time it switches –
unless you save it to the scene.
