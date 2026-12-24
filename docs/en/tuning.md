# Tuning your settings

SbL works with few settings. This page shows where each one lives and how to tune a zone
until it behaves the way you want. [← Documentation](README.md) · [Deutsch](../de/tuning.md)

![Zone panel, tab Settings](../screenshot-tune.png)

## Where to set what

| What | Where |
|---|---|
| Quick tuning of one zone (delays, times) | Panel → click a zone → tab **Settings** |
| Switch features on or off, sensors, scenes, neighbors | Zone editor (pencil) → **General**, **Behavior**, **Scenes**, **Neighbors** |
| Time window, light sensors of all rooms | SbL settings → **Time & light** |
| House states (colour, fallback, off delay) | SbL settings → **States** |
| Profiles (other scenes while a trigger applies) | SbL settings → **Profiles** |

Changes in the **Settings** tab of a zone apply immediately. Every value there has a **?** with a
short explanation.

## 1. Pick the right zone type

- **Room** – a room with lights. The normal case.
- **Door** – the area between two rooms (also a passage or stairs). Entering it gives the
  neighboring rooms a ticket and pre-lights them dimmed. A door only gets scenes, a time window
  and a light sensor if you switch on **Own light** (e.g. a hallway light).
- **Sub-zone** – part of a room with its own sensor and scene (e.g. the desk corner). A sub-zone
  takes the time window, features and house state from its room; you only set sensors, times
  and the scene.

## 2. Switch on only the features a zone needs

In the zone editor under **General → Features**. A switched-off feature hides its fields and has
no effect. Switched-on features appear up front in the zone's **Settings** tab.

| Feature | Use it when |
|---|---|
| Light follows you | the room has several lamps and you want the ones near you brighter |
| Fade out | you prefer the light dimming down before it turns off |
| Dimmer knob | a rotary knob should dim all lights of the room together |
| Keep on while humid | a fan or lamp should stay on while the humidity is high (bathroom) |
| Wake-up light | a sunrise before your alarm, skipped on days from a calendar |
| Light sensor | the room should also switch outside the time window when it is dark |
| Ticket | the room switches on by mistake (pets, a sensor that sees through the wall) |
| Own off times | you need a different off delay at night or when you walk into the next room |
| Neighbors | walking in should prepare the neighboring rooms |
| Own house state | this room follows its own state (e.g. the kids' room is already asleep) |
| Own light | only for doors: the door has lamps of its own |

Existing zones keep their behavior after the update: a feature that was already in use is
switched on automatically.

## 3. Get the timing right

| Setting | Effect | Tip |
|---|---|---|
| Turn-on delay | how long presence must be seen before the light turns on | 0 for rooms you walk into; 1–2 s against short false triggers |
| Turn-off delay | how long after the last signal the light stays on | raise it if the light goes off while you sit still |
| Turn off in sleep mode | off delay in the state *sleep* (feature *Own off times*) | longer than the normal delay, so nothing turns off while you lie still |
| Turn off on handover | off delay when you walk into a neighboring room and its light turns on | short; it can only shorten the remaining time, never extend it |

Without *Own off times* the normal turn-off delay applies everywhere.

## 4. Time window and light sensor

The time window is set once for all rooms (SbL settings → **Time & light**), by fixed time or by
sun, with an offset (e.g. sunset −60 = one hour earlier).

Per room you choose:

- **always switch** – for rooms without windows (bathroom, storage room). The light sensor plays
  no role.
- **time window** – the room switches inside the window. With a **light sensor** it also switches
  outside the window when the reading is below the **switch point**. Rooms can share a light
  sensor with another room.

If the light sensor reports nothing, only the time window applies. Once the light is on, the
light sensor is no longer checked, so your own light does not switch the room off.

Doors without lamps have no time window of their own; preparing follows the time window of the
neighboring room. Sub-zones follow their room.

**Testing:** switch off **Respect time windows** – then all rooms switch around the clock. Switch
it back on afterwards.

## 5. Doors, tickets and neighbors

- Give a room **Ticket** if it turns on without anyone there. It then only turns on after a door
  was entered (or after the ticket source has triggered). Once the light is on, no ticket is
  needed any more.
- **Prepare at** sets how bright the neighboring rooms are pre-lit (0 = off).
- **Ticket for neighbors** sets how long the neighbors may turn on after you entered the door.

## 6. Find out why a zone did something

The **History** tab of a zone lists every switch with its reason (occupied, ticket from door,
outside time window, …). Start there when a room behaves unexpectedly.
