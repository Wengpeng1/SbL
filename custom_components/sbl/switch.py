"""SbL – Schalter: global (switch.sbl_enabled) und pro Zone."""
from __future__ import annotations

from homeassistant.components.switch import SwitchEntity

from .entity import SblGlobalEntity, SblZoneEntity, register_adder


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    store = hass.data["sbl"]["store"]
    entities = [SblGlobalSwitch(hass)] + [SblZoneSwitch(hass, z) for z in store.device_zones()]
    async_add_entities(entities)

    async def _add(zone: dict) -> None:
        async_add_entities([SblZoneSwitch(hass, zone)])

    register_adder(hass, "switch", _add)


class SblGlobalSwitch(SblGlobalEntity, SwitchEntity):
    _attr_name = "SbL Enabled"
    _attr_unique_id = "sbl_global_enabled"
    _attr_icon = "mdi:lightbulb-auto-outline"

    @property
    def is_on(self) -> bool:
        return bool(self.store.settings.get("enabled", True))

    async def _set(self, value: bool) -> None:
        await self.store.async_save_settings({"enabled": value})
        self.engine.set_global_enabled(value)
        self.async_write_ha_state()

    async def async_turn_on(self, **kwargs) -> None:
        await self._set(True)

    async def async_turn_off(self, **kwargs) -> None:
        await self._set(False)


class SblZoneSwitch(SblZoneEntity, SwitchEntity):
    key = "enabled"
    _attr_translation_key = None
    _attr_name = "Automatik"
    _attr_icon = "mdi:lightbulb-auto"

    @property
    def is_on(self) -> bool:
        return bool(self.zone.get("enabled", True))

    async def _set(self, value: bool) -> None:
        await self.store.async_patch_zone(self.zone_id, {"enabled": value})
        self.engine.reload_zone(self.zone_id)
        self.engine._broadcast({"type": "config"})
        self.async_write_ha_state()

    async def async_turn_on(self, **kwargs) -> None:
        await self._set(True)

    async def async_turn_off(self, **kwargs) -> None:
        await self._set(False)
