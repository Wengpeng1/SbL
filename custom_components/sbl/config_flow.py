"""SbL – Einrichtung (nur ein Eintrag, alles Weitere im Dashboard)."""
from __future__ import annotations

from homeassistant import config_entries

from .const import DOMAIN


class SblConfigFlow(config_entries.ConfigFlow, domain=DOMAIN):
    VERSION = 1

    async def async_step_user(self, user_input=None):
        if self._async_current_entries():
            return self.async_abort(reason="single_instance_allowed")
        return self.async_create_entry(title="SbL – Sensor Based Lighting", data={})
