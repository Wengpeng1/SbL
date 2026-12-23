"""SbL – select.sbl_active_state: Haus-Zustand, falls keine eigene Entity genutzt wird."""
from __future__ import annotations

from homeassistant.components.select import SelectEntity
from homeassistant.helpers.restore_state import RestoreEntity

from .const import DOMAIN
from .entity import SblGlobalEntity


async def async_setup_entry(hass, entry, async_add_entities) -> None:
    entity = SblActiveStateSelect(hass)
    hass.data[DOMAIN].setdefault("entities", {})["select"] = entity
    async_add_entities([entity])


class SblActiveStateSelect(SblGlobalEntity, SelectEntity, RestoreEntity):
    _attr_name = "SbL Active State"
    _attr_unique_id = "sbl_active_state"
    _attr_icon = "mdi:state-machine"

    def __init__(self, hass) -> None:
        super().__init__(hass)
        self.entity_id = "select.sbl_active_state"
        self._current = "Idle"

    def _labels(self) -> list[str]:
        return [s["label"] for s in self.store.states if s["id"] != "off"] or ["Idle"]

    @property
    def options(self) -> list[str]:
        return self._labels()

    @property
    def current_option(self) -> str:
        opts = self._labels()
        return self._current if self._current in opts else opts[0]

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        last = await self.async_get_last_state()
        if last and last.state in self._labels():
            self._current = last.state

    async def async_select_option(self, option: str) -> None:
        self._current = option
        self.async_write_ha_state()

    def refresh_options(self) -> None:
        if self.entity_id and self.hass:
            self.async_write_ha_state()
