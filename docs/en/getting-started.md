# Getting started

[← Documentation](README.md)

## Requirements

- Home Assistant **2026.1** or newer.
- At least one presence sensor per room (a `binary_sensor` with device class *occupancy*,
  *presence* or *motion*, or a counting sensor such as a radar "target count").
- Lights as `light.*` entities. SbL only switches `light.*` entities.
- For the sun-based time window: your home location must be set in Home Assistant
  (SbL uses sunrise and sunset of your location).
- No internet access is needed; the panel ships its own copy of Lit.

## Install

### Marketplace

[![Open SbL in the Marketplace of your Home Assistant instance.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Wengpeng1&repository=SbL&category=integration)

1. Click the button above, or go to **Settings → Marketplace** and search for **SbL**.
2. Select **Install**.
3. Restart Home Assistant.

The Marketplace is part of Home Assistant since 2026.11. On older versions, search for **SbL** in
[HACS](https://hacs.xyz) and select **Download** instead.

### Manual

1. Download the latest release from [Releases](https://github.com/Wengpeng1/SbL/releases).
2. Copy the folder `custom_components/sbl` into `config/custom_components/` of your
   Home Assistant.
3. Restart Home Assistant.

> After every update (Marketplace, HACS or manual) restart Home Assistant. The panel's files get a new address
> only at startup – without a restart your browser keeps showing the old panel.

## Add the integration

1. **Settings → Devices & services → Add integration**, search for **SbL**.
2. Confirm. There are no questions – SbL can only be added once.
3. A new sidebar entry **Sensor Based Lighting** appears. That is the SbL panel.

On first start SbL creates:

- `switch.sbl_enabled` – turns SbL on or off for the whole home,
- `select.sbl_active_state` – a house state you can use if you do not have your own entity
  (see [Concepts → House states](concepts.md#house-states)).

<!-- screenshot: empty map after first start -->

## Your first zone in five minutes

Only administrators can create and edit zones.

1. Open **Sensor Based Lighting** in the sidebar.
2. Press the round **+** button at the bottom right (**New zone**).
3. Tab **General**: choose your area under **Home Assistant area**. The name is filled in for you.
4. A card **Take over from the area** appears and lists what SbL found in that area:
   lamps, presence sensors, a light sensor and a humidity sensor. Untick what you do not want and
   press **Take over**. This fills in:
   - the presence sensors,
   - the light sensor with **Switch point** 30 lx,
   - basic scenes for all states: *Idle* 100 % warm white, *Awake* 40 % gentle, *Sleep* off,
     *Not Home* and *Off* blocked, your own states "like Idle",
   - optionally a humidity rule (keep light/fan on above 70 %, off below 63 %, at most 2 h).
5. Check the card **Presence sensors** – each sensor shows its current state.
6. Press **Save**. The zone appears as a card on the map.

That's it: walk into the room. If it is inside the time window (by default from 30 min before
sunset to 30 min after sunrise) or the light sensor says it is dark, the light turns on.
Leave the room and it turns off after the **Off delay** (60 s by default).

Want to see why something happens? Tap the zone card and look at the **Live** tab – see
[Panel and map](panel-and-map.md#live-tab).

> Testing during the day? In **Settings → Time & light** untick **Respect time windows**.
> All zones then switch around the clock. A chip **Time off** in the header reminds you to turn it
> back on.

## Your first scene

A scene says which lamps are on, how bright and in which colour – for one zone and one house
state. There are two ways to set it.

### In the panel (recommended)

1. Tap the zone on the map, open the tab **Scene**.
2. Under **Choose state**, select the state, e.g. *Idle*.
3. Press **Edit “Idle”**. The lamps of the room now show this scene.
4. Change the lamps: tap a lamp icon to switch it on/off, open a lamp (chevron) to set brightness,
   white tone or colour.
5. Press **Done – save**. The lamps are saved exactly as they are lit at that moment.

### In the zone editor

1. Open the zone with the pencil (**Edit**) and switch to the tab **Scenes**.
2. Pick the state at the top, add lamps with **+ Add light**, set brightness and colour.
3. Tip: set the lights in Home Assistant the way you want and press **Capture current**.
   **Preview** switches the lights right away as set here.
4. **Save**.

Do this for every state you use. A state without its own scene uses a fallback (see
[Concepts → Scenes](concepts.md#scenes-and-fallbacks)).

## Next steps

- Add **doors** between rooms so the light walks with you: [Concepts → Doors and tickets](concepts.md#doors-and-tickets).
- Upload a floor plan: [Panel and map](panel-and-map.md#floor-plan).
- Connect your own house state entity: [Settings → General](settings.md#general).
