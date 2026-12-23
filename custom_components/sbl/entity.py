"""SbL – gemeinsame Basis für alle Entities."""
from __future__ import annotations

from homeassistant.core import callback
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity

from .const import DOMAIN, SIGNAL_GLOBAL_UPDATED, SIGNAL_ZONE_UPDATED, VERSION

GLOBAL_DEVICE = DeviceInfo(
    identifiers={(DOMAIN, "sbl_global")},
    name="SbL – Sensor Based Lighting",
    manufacturer="SbL",
    model="Global",
    sw_version=VERSION,
    entry_type=DeviceEntryType.SERVICE,
)


class SblGlobalEntity(Entity):
    _attr_should_poll = False

    def __init__(self, hass) -> None:
        self.hass = hass
        self._attr_device_info = GLOBAL_DEVICE

    @property
    def store(self):
        return self.hass.data[DOMAIN]["store"]

    @property
    def engine(self):
        return self.hass.data[DOMAIN]["engine"]

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(
            async_dispatcher_connect(self.hass, SIGNAL_GLOBAL_UPDATED, self._handle_update)
        )

    @callback
    def _handle_update(self) -> None:
        self.async_write_ha_state()


class SblZoneEntity(Entity):
    """Entity, die zu einer Zone (= HA-Gerät) gehört."""

    _attr_should_poll = False
    _attr_has_entity_name = True
    key = ""

    def __init__(self, hass, zone: dict) -> None:
        self.hass = hass
        self.zone_id = zone["id"]
        self._attr_unique_id = f"sbl_{self.zone_id}_{self.key}"
        self._attr_device_info = DeviceInfo(
            identifiers={(DOMAIN, self.zone_id)},
            name=f"SbL {zone['name']}",
            manufacturer="SbL",
            model="Übergang" if zone.get("type") == "transfer" else "Zone",
            sw_version=VERSION,
            via_device=(DOMAIN, "sbl_global"),
        )

    @property
    def store(self):
        return self.hass.data[DOMAIN]["store"]

    @property
    def engine(self):
        return self.hass.data[DOMAIN]["engine"]

    @property
    def zone(self) -> dict:
        return self.store.zones.get(self.zone_id, {})

    @property
    def status(self) -> dict:
        return self.engine.zone_status(self.zone_id) or {}

    @property
    def available(self) -> bool:
        return self.zone_id in self.store.zones

    async def async_added_to_hass(self) -> None:
        self.async_on_remove(
            async_dispatcher_connect(
                self.hass, SIGNAL_ZONE_UPDATED.format(self.zone_id), self._handle_update
            )
        )

    @callback
    def _handle_update(self) -> None:
        if self.hass and self.entity_id:
            self.async_write_ha_state()


def register_adder(hass, platform: str, factory) -> None:
    """Fabrik merken, damit neue Zonen ohne Neustart Entities bekommen."""
    hass.data[DOMAIN].setdefault("adders", {})[platform] = factory
