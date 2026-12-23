"""SbL – einstellbare Zeiten pro Zone (auch per Automation änderbar)."""
from __future__ import annotations

from homeassistant.components.number import NumberEntity, NumberMode

from .entity import SblZoneEntity, register_adder


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    store = hass.data["sbl"]["store"]

    def _make(zone):
        return [cls(hass, zone) for cls in (SblOnDelay, SblOffDelay, SblSleepOffDelay, SblTicketTime)]

    entities = []
    for z in store.device_zones():
        entities += _make(z)
    async_add_entities(entities)

    async def _add(zone: dict) -> None:
        async_add_entities(_make(zone))

    register_adder(hass, "number", _add)


class _ZoneNumber(SblZoneEntity, NumberEntity):
    _attr_mode = NumberMode.BOX
    path: tuple[str, str] = ("", "")
    factor = 1.0   # gespeichert in ms, angezeigt in s

    @property
    def native_value(self) -> float:
        section, key = self.path
        raw = float(self.zone.get(section, {}).get(key, 0) or 0)
        return round(raw / self.factor, 1)

    async def async_set_native_value(self, value: float) -> None:
        section, key = self.path
        stored = int(round(value * self.factor))
        await self.store.async_patch_zone(self.zone_id, {section: {key: stored}})
        self.engine.reload_zone(self.zone_id)
        self.engine._broadcast({"type": "config"})
        self.async_write_ha_state()


class SblOnDelay(_ZoneNumber):
    key = "on_delay"
    _attr_name = "Einschaltverzögerung"
    _attr_icon = "mdi:timer-play-outline"
    _attr_native_min_value = 0
    _attr_native_max_value = 60
    _attr_native_step = 0.1
    _attr_native_unit_of_measurement = "s"
    path = ("entprellen", "on_ms")
    factor = 1000.0


class SblOffDelay(_ZoneNumber):
    key = "off_delay"
    _attr_name = "Ausschaltverzögerung"
    _attr_icon = "mdi:timer-stop-outline"
    _attr_native_min_value = 0
    _attr_native_max_value = 3600
    _attr_native_step = 1
    _attr_native_unit_of_measurement = "s"
    path = ("entprellen", "off_ms")
    factor = 1000.0


class SblSleepOffDelay(_ZoneNumber):
    key = "sleep_off_delay"
    _attr_name = "Ausschaltverzögerung Schlafen"
    _attr_icon = "mdi:sleep"
    _attr_native_min_value = 0
    _attr_native_max_value = 7200
    _attr_native_step = 1
    _attr_native_unit_of_measurement = "s"
    path = ("entprellen", "sleep_off_ms")
    factor = 1000.0


class SblTicketTime(_ZoneNumber):
    key = "ticket_time"
    _attr_name = "Ticket-Dauer"
    _attr_icon = "mdi:ticket-outline"
    _attr_native_min_value = 1
    _attr_native_max_value = 3600
    _attr_native_step = 1
    _attr_native_unit_of_measurement = "s"
    path = ("ticket", "time")
