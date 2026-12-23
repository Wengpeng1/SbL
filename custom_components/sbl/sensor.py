"""SbL – Sensoren pro Zone: Status (Phase) und Personen."""
from __future__ import annotations

from homeassistant.components.sensor import SensorEntity

from .const import (
    PHASE_DISABLED, PHASE_IDLE, PHASE_MANUAL, PHASE_ON, PHASE_PAUSED,
    PHASE_PENDING_OFF, PHASE_PENDING_ON, PHASE_PREPARED, PHASE_WAITING,
)
from .entity import SblZoneEntity, register_adder

PHASES = [PHASE_DISABLED, PHASE_PAUSED, PHASE_IDLE, PHASE_WAITING, PHASE_PENDING_ON,
          PHASE_ON, PHASE_PENDING_OFF, PHASE_PREPARED, PHASE_MANUAL]


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    store = hass.data["sbl"]["store"]

    def _make(zone):
        return [SblZoneStatusSensor(hass, zone), SblZonePersonsSensor(hass, zone)]

    entities = []
    for z in store.device_zones():
        entities += _make(z)
    async_add_entities(entities)

    async def _add(zone: dict) -> None:
        async_add_entities(_make(zone))

    register_adder(hass, "sensor", _add)


class SblZoneStatusSensor(SblZoneEntity, SensorEntity):
    key = "state"
    _attr_name = "Status"
    _attr_icon = "mdi:state-machine"
    _attr_device_class = "enum"
    _attr_options = PHASES

    @property
    def native_value(self) -> str | None:
        return self.status.get("phase")

    @property
    def extra_state_attributes(self) -> dict:
        s = self.status
        if not s:
            return {}
        return {
            "grund": s.get("reason"),
            "belegt": s.get("occupied"),
            "licht_an": s.get("lit"),
            "vorbereitet": s.get("prepared"),
            "zustand": s.get("state", {}).get("active"),
            "szene": s.get("state", {}).get("used"),
            "ticket_gueltig": s.get("ticket", {}).get("valid"),
            "lichter": s.get("applied"),
            "anlassen": s.get("hold", {}).get("active"),
            "anlassen_wert": s.get("hold", {}).get("value"),
            "angelassen": s.get("hold", {}).get("lights"),
        }


class SblZonePersonsSensor(SblZoneEntity, SensorEntity):
    key = "persons"
    _attr_name = "Personen"
    _attr_icon = "mdi:account-multiple"
    _attr_state_class = "measurement"

    @property
    def native_value(self) -> int:
        return int(self.status.get("persons", 0))
