# SbL – Sensor Based Lighting

![SbL](custom_components/sbl/frontend/static/images/sbl-banner.jpg)

[![Marketplace](https://img.shields.io/badge/Home%20Assistant-Marketplace-41BDF5.svg?logo=homeassistant&logoColor=white)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Wengpeng1&repository=SbL&category=integration)
[![Validate](https://github.com/Wengpeng1/SbL/actions/workflows/validate.yml/badge.svg)](https://github.com/Wengpeng1/SbL/actions/workflows/validate.yml)
[![Buy Me a Coffee](https://img.shields.io/badge/Buy%20me%20a%20coffee-support-FFDD00?logo=buymeacoffee&logoColor=black)](https://buymeacoffee.com/wengpeng1)

SbL is a custom integration for Home Assistant that turns your lights on and off from presence
sensors. You set up rooms (zones), house states (e.g. day, evening, sleep) and one scene per room
and state. SbL comes with its own dashboard panel with a floor plan.

![Floor plan view](docs/map.png)
*Floor plan view: live presence, lights and zones*

| Zone editor: features | Zone panel: quick settings |
|---|---|
| ![Zone editor](docs/screenshot-zone.png) | ![Zone settings](docs/screenshot-tune.png) |

## Features

- **Zones from your areas** – create rooms straight from your Home Assistant areas; lamps and
  presence sensors of the area are taken over.
- **Presence sensors** – several sensors per room (occupied as soon as one reports), on/off delays,
  debouncing; counting radar sensors give the number of people.
- **House states and scenes** – one scene per room and state, captured from the current light
  settings with one click; states are freely configurable (colour, fallback, off delay) and can
  come from an entity of your own (`select`, `input_select`, `input_text`). The status button in
  the panel either sets that entity directly or only fires the event `sbl_status_request`
  (`status`, `user`) for your own automation.
- **Profiles** – other scenes while a trigger applies (e.g. a person or guest mode is on).
- **Features per zone** – switch on only what a zone needs (light follows you, fade out, dimmer
  knob, humidity hold, wake-up light, light sensor, ticket, own off times, neighbors, own house
  state); switched-off features hide their fields. Switched-on features appear up front in the
  zone's **Settings** tab with a **?** explanation each, for quick tuning.
- **Doors and tickets** – doors (also passages or stairs) hand over to neighbouring rooms and
  pre-light them dimmed; rooms that need a ticket only turn on after a door was entered. A door
  can have lamps of its own (*Own light*). Sub-zones take time window, features and house state
  from their room.
- **Time window and light sensor** – one time window for all rooms (fixed or by sun); per room
  *always switch* or time window plus an optional light sensor (shareable between rooms).
- **Soft off** – the light dims down when a room becomes empty and comes back if you return.
- **Hold** – keep a room on while a sensor is above a threshold (e.g. a fan on the light switch).
- **Wake-up light** – with calendar based skipping (e.g. holidays).
- **Floor plan panel** – upload your floor plan, place lamps and sensors, see live presence.
- **Entities and services** – a global switch and state select; per zone a switch, status and
  people sensors and number settings; services
  `sbl.activate_zone`, `sbl.reset_zone`, `sbl.grant_ticket`, `sbl.set_presence` for automations.
- **Languages** – English and German; more languages can be added in
  [`frontend/i18n`](custom_components/sbl/frontend/i18n/README.md).

## Documentation / Dokumentation

- 🇬🇧 [English documentation](docs/en/README.md) – getting started, concepts, zone editor,
  settings, panel and map, entities and services, FAQ.
- 🇩🇪 [Deutsche Dokumentation](docs/de/README.md) – erste Schritte, Grundbegriffe, Zonen-Editor,
  Einstellungen, Panel und Karte, Entities und Dienste, FAQ.
- Tuning a zone: [Tuning your settings](docs/en/tuning.md) · [Einstellungen optimieren](docs/de/tuning.md)

## Installation

### Marketplace

[![Open SbL in the Marketplace of your Home Assistant instance.](https://my.home-assistant.io/badges/marketplace_repository.svg)](https://my.home-assistant.io/redirect/marketplace_repository/?owner=Wengpeng1&repository=SbL&category=integration)

1. Click the button above, or go to **Settings → Marketplace** and search for **SbL**.
2. Select **Install**.
3. Restart Home Assistant.

The Marketplace is part of Home Assistant since 2026.11. On older versions, search for **SbL** in
[HACS](https://hacs.xyz) and select **Download** instead.

### Manual

1. Download the latest release from
   [Releases](https://github.com/Wengpeng1/SbL/releases).
2. Copy the folder `custom_components/sbl` into your Home Assistant `config/custom_components/`
   folder.
3. Restart Home Assistant.

## Setup

1. **Settings → Devices & services → Add integration → SbL**.
2. Open the **SbL** panel in the sidebar.
3. Create your zones from your Home Assistant areas and check the lamps and sensors.
4. Set a scene per zone and state.

SbL is set up through the UI only; there is no YAML configuration.

## Requirements

- Home Assistant 2026.1 or newer.
- No internet access needed: the dashboard ships its own copy of [Lit](https://lit.dev).

## Support

Bugs and ideas: [issues](https://github.com/Wengpeng1/SbL/issues).

If SbL is useful to you, you can [buy me a coffee](https://buymeacoffee.com/wengpeng1). ☕

## License

[MIT](LICENSE)

The dashboard bundles [Lit](https://lit.dev) 3.3.3 (BSD-3-Clause, Google LLC), see
[`frontend/vendor/LICENSE-lit.txt`](custom_components/sbl/frontend/vendor/LICENSE-lit.txt).
The icon is based on `lightbulb-auto-outline` from [Material Design Icons](https://pictogrammers.com/library/mdi/) (Apache-2.0).
