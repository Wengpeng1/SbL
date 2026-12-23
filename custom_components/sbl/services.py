"""SbL – Services für Automationen."""
from __future__ import annotations

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import config_validation as cv

from .const import DOMAIN

SERVICES = {
    "activate_zone": vol.Schema({vol.Required("zone_id"): cv.string, vol.Optional("state"): cv.string}),
    "reset_zone": vol.Schema({vol.Required("zone_id"): cv.string}),
    "grant_ticket": vol.Schema({vol.Required("zone_id"): cv.string, vol.Optional("seconds"): vol.Coerce(int)}),
    "set_presence": vol.Schema({
        vol.Required("zone_id"): cv.string,
        vol.Required("presence"): vol.In(["on", "off", "auto"]),
    }),
}


async def async_register_services(hass: HomeAssistant) -> None:
    async def _handle(call: ServiceCall) -> None:
        engine = hass.data[DOMAIN].get("engine")
        store = hass.data[DOMAIN].get("store")
        zid = call.data["zone_id"]
        if not engine or zid not in store.zones:
            raise ServiceValidationError(f"SbL-Zone '{zid}' gibt es nicht")
        if call.service == "activate_zone":
            engine.activate(zid, call.data.get("state"))
        elif call.service == "reset_zone":
            engine.reset(zid)
        elif call.service == "grant_ticket":
            engine.grant_ticket(zid, call.data.get("seconds"))
        elif call.service == "set_presence":
            value = {"on": True, "off": False, "auto": None}[call.data["presence"]]
            engine.force_presence(zid, value)

    for name, schema in SERVICES.items():
        hass.services.async_register(DOMAIN, name, _handle, schema=schema)


async def async_unregister_services(hass: HomeAssistant) -> None:
    for name in SERVICES:
        hass.services.async_remove(DOMAIN, name)
