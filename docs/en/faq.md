# FAQ and troubleshooting

[← Documentation](README.md)

**First step for every problem:** tap the zone on the map and open the **Live** tab. The top line
says what the zone is doing and why; the rows below show which check is red. The **History** tab
shows what happened recently.

## The light does not turn on

Look at the reason in the **Live** tab:

| Reason | What to do |
|---|---|
| **Outside the time window (…)** | It is daytime by the time window. Widen it (Settings → **Time & light**), set **always switch** for rooms without windows, or add a light sensor so the room also turns on when it is dark. |
| **Outside the time window (…), bright enough (… lx ≥ … lx)** | The light sensor says it is bright. Raise the **Switch point**. |
| Light sensor: **no reading – only the time window applies** | The light sensor is unavailable. Outside the time window the room stays dark until it reports again. |
| **State “…” is blocked** | The current house state is blocked for this zone (by default *Not Home* and *Off*). Check the house state chip in the header, or unblock the scene (editor → **Scenes** → **Don't turn on in this state**). |
| **No lights set for state “…”** | The scene for this state is empty and no fallback has lamps. Set up a scene (panel → **Scene**) or a fallback (Settings → **States** → **Fallback scene**). |
| **No ticket (come through the door or the ticket sensor first)** | The zone has **Only turn on with a ticket**. Walk in through a door zone, check the door's **Neighbors**, or set an **Additional ticket source**. |
| **Turned off by hand – waiting until the zone is empty** | Someone switched the lamps off. The zone stays off until it has been empty for the off delay. Turn this off in Settings → General (**Turned off by hand → zone pauses until it is empty**) or press **Reset**. |
| **SbL paused globally** / **Zone turned off** | The header toggle shows **paused**, or **Automation for this zone** is off (panel → **Settings**). |
| **… is off – waiting for the room** | A sub-zone only adds to its room. The room itself must be lit first. |
| **Occupied – passage gives a ticket to its neighbours** | That is a door without lamps – correct behaviour. |
| **Turn-on delay … s** | The on delay is running. Lower it if it feels slow. |
| Sensors row shows **empty** although you are there | The sensor does not detect you. Check it in Home Assistant. For counting sensors, check **occupied from**. Unavailable sensors are ignored. |

Still nothing? Press **Light on** in the **Live** tab. If the lamps do not react, the problem is
the lamp or its integration, not SbL.

## The light turns off while I am in the room

- Motion sensors do not see people sitting still. Use a presence (mmWave) sensor, add a second
  sensor, or increase the **Off delay**.
- In state *Sleep* the **… in sleep mode** delay applies; for other states check the scene's
  **Off delay in this state** and the state's **Off delay (min)**.
- A neighbouring room turned on via a door and your room is "empty" for its sensor → **handover**
  shortens the off delay. Increase **… on handover** or improve the sensor.

## The light turns on when nobody is there

- Pets or a radar seeing through a wall: enable **Only turn on with a ticket** and set up doors.
- Raise the **On delay** so short signals are ignored.
- Use **occupied from** 2 for counting sensors if one false target appears often.

## Lamps I switched on by hand turn off when the room empties

That is intended: when a room turns off, SbL turns off all lamps placed on that room card that are
on, also those switched on by hand. Lamps another lit zone is using stay on.

## My manual colour change is reset

Changes in the lamp view or in Home Assistant apply now only. The next time SbL switches, the lamp
follows the scene again. Use **Save like this to scene “…”** in the lamp view, or edit the scene in
the **Scene** tab.

## The panel looks old after an update

The panel files get a new address only when Home Assistant starts. After updating SbL:

1. Restart Home Assistant (a reload of the integration is not enough).
2. Reload the browser page. In the companion app, pull down to refresh or clear the app's frontend
   cache if needed.

## My house state is not recognised

The value of the state entity must match a state **id** or **name** in **Settings → States**
(case does not matter). If it does not, SbL uses the fallback scene. In Settings → General the
current value is shown next to **now:** – press **Add “…” as state** to create it.

## The status button shows an error

With **Set entity directly** SbL can only set `select`, `input_select` and `input_text` entities.
For a `select`/`input_select`, an option must match the state's id or name. Otherwise switch to
**Send event only** and set the state in your own automation (see
[Entities and services](entities-and-services.md#set-the-house-state-from-the-status-button-event-mode)).

## The wake-up light did not run

Check in the **Live** tab under **Wake-up light** when it runs next, and in **History** for
"No wake-up light today: …". Common reasons: day not ticked, house state was not the one in **Only
wake in house state**, an entity in **Don't wake if …** was on, no lamps selected, SbL or the zone
was paused. Use **Test (1 min)** to try it.

## Natural light does nothing

It needs reference points: sub-zones or doors whose card lies inside the room card on the map, and
the lamp icons placed in the room. The **Live** tab shows "No sub-zone or door in the room – Follow
me needs reference points." if there are none. It does not apply in states that are unticked under
**Follow in these states**.

## The dimmer knob does not react

The room must be lit. The knob entity must report one of the recognised actions (e.g.
`rotate_left`, `rotate_right`, `brightness_step_up`) – the editor shows **Now: …** with the last
value. See [Concepts → Dimmer knob](concepts.md#dimmer-knob).

## The profile does not switch

The trigger entity's state must equal **when state** exactly (case does not matter), e.g. `home`
for a person. **Settings → Profiles** shows **active**/**inactive** and the current value.

## Where do I find the zone id for services?

In the zone panel header, under the zone name (e.g. *Room · living_room*).

## Where is my configuration stored? How do I back it up?

In `<config>/.storage/sbl/`. It is part of normal Home Assistant backups.

## Can I configure SbL in YAML?

No. Everything is set up in the panel.

## How do I add a language?

See [`frontend/i18n/README.md`](../../custom_components/sbl/frontend/i18n/README.md).

## Where do I report bugs?

[GitHub issues](https://github.com/Wengpeng1/SbL/issues).
