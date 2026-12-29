"""SbL – gemeinsame Basis für alle Entities."""
from __future__ import annotations

from homeassistant.const import MAJOR_VERSION, MINOR_VERSION
from homeassistant.core import callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.device_registry import DeviceEntryType, DeviceInfo
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.helpers.entity import Entity

from .const import DOMAIN, SIGNAL_GLOBAL_UPDATED, SIGNAL_ZONE_UPDATED, VERSION

# Ab HA 2026.8: via_device_id und async_get_device_by_identifier. Die Vorgänger (via_device,
# async_get_device) entfallen mit 2027.8; der Rückfall kann weg, sobald das Minimum ≥ 2026.8 ist.
HAS_DEVICE_ID_API = (MAJOR_VERSION, MINOR_VERSION) >= (2026, 8)

GLOBAL_IDENTIFIER = (DOMAIN, "sbl_global")

# Einfaches dict, weil DeviceInfo in neueren HA-Versionen kein Mapping mehr sein soll (kein **DeviceInfo)
_GLOBAL_DEVICE_ARGS = {
    "identifiers": {GLOBAL_IDENTIFIER},
    "name": "SbL – Sensor Based Lighting",
    "manufacturer": "SbL",
    "model": "Global",
    "sw_version": VERSION,
    "entry_type": DeviceEntryType.SERVICE,
}

GLOBAL_DEVICE = DeviceInfo(**_GLOBAL_DEVICE_ARGS)


@callback
def register_global_device(hass, entry) -> None:
    """Globales Gerät anlegen, bevor Zonen darauf verweisen (via_device_id muss existieren)."""
    device = dr.async_get(hass).async_get_or_create(config_entry_id=entry.entry_id, **_GLOBAL_DEVICE_ARGS)
    hass.data[DOMAIN]["global_device_id"] = device.id


@callback
def get_zone_device(hass, zone_id: str):
    """Gerät einer Zone aus der Registry (None, wenn es keins gibt)."""
    dev_reg = dr.async_get(hass)
    if HAS_DEVICE_ID_API:
        return dev_reg.async_get_device_by_identifier((DOMAIN, zone_id), hass.data[DOMAIN]["entry_id"])
    return dev_reg.async_get_device(identifiers={(DOMAIN, zone_id)})


def _via_global_device(hass) -> dict:
    if HAS_DEVICE_ID_API:
        return {"via_device_id": hass.data[DOMAIN]["global_device_id"]}
    return {"via_device": GLOBAL_IDENTIFIER}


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
            model="Tür" if zone.get("type") == "transfer" else "Zone",
            sw_version=VERSION,
            **_via_global_device(hass),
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
