# SbL documentation (English)

SbL – **Sensor Based Lighting** – is a Home Assistant custom integration that switches your lights
from presence sensors, room by room. It comes with its own panel with a floor plan, a zone editor
and a settings page. Everything is set up in the user interface; there is no YAML configuration.

> Deutsch: [Dokumentation auf Deutsch](../de/README.md)

## Pages

| Page | What you find there |
|---|---|
| [Getting started](getting-started.md) | Install (Marketplace, HACS or manual), add the integration, your first zone in five minutes, your first scene |
| [Concepts](concepts.md) | Zones, sub-zones, doors, tickets, preparing, handover, house states, scenes, profiles, natural light, soft off, hold, wake-up light, light sensor and time window, people count – and how SbL decides |
| [Zone editor](zone-editor.md) | Every field of the zone editor (tabs **General**, **Behavior**, **Neighbors**, **Scenes**) |
| [Tuning your settings](tuning.md) | Where each setting lives, which zone type and features to use, timing, time window and light sensor, tickets – how to tune a zone |
| [Settings](settings.md) | Every settings tab (**General**, **Time & light**, **States**, **Profiles**, **Map & defaults**) |
| [Panel and map](panel-and-map.md) | Floor plan, placing lamps, radar calibration, the zone panel (**Live**, **Scene**, **Settings**, **History**), lamp control |
| [Entities and services](entities-and-services.md) | Entities SbL creates, services, events, example automations |
| [FAQ and troubleshooting](faq.md) | Light does not turn on, turns off too early, panel not updated after an update, … |

## The short version

1. A **zone** is a room (or a part of a room, or a door). It has presence sensors and one
   **scene** per **house state** (for example *Idle*, *Sleep*).
2. When a sensor reports presence, SbL checks a few conditions (time window, light sensor, blocked
   state, ticket) and turns on the scene of the current house state.
3. When the room is empty, SbL waits for the off delay and turns the lights off again.
4. Doors (zone type **Door**) hand a **ticket** to the neighbouring rooms and can light them
   dimmed in advance, so the light "walks" with you through the home.

## Where SbL keeps its data

All zones, states and settings are stored as JSON files in `<config>/.storage/sbl/` (one file per
zone plus `zones.json`, `states.json`, `settings.json` and the floor plan image). Include this
folder in your backups.

## Version

This documentation describes SbL 0.2.x, including features per zone (see `manifest.json`). Labels in **bold** are the exact
texts of the English user interface (`frontend/i18n/en.json`).
