import logging
from homeassistant.core import HomeAssistant
from homeassistant.config_entries import ConfigEntry
from homeassistant.helpers.typing import ConfigType
from homeassistant.components.frontend import async_register_built_in_panel

_LOGGER = logging.getLogger(__name__)

DOMAIN = "sbl"

async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Initialer Setup via configuration.yaml (Fallback)."""
    hass.data.setdefault(DOMAIN, {})
    _LOGGER.info("SbL - Sensor Based Lighting geladen")
    return True

async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Setup via Config Entry (UI-Installation)."""
    hass.data.setdefault(DOMAIN, {})
    hass.data[DOMAIN][entry.entry_id] = {}

    # Panel registrieren
    async_register_built_in_panel(
        hass,
        component_name="iframe",
        sidebar_title="SbL Dashboard",
        sidebar_icon="mdi:lightbulb-auto",
        frontend_url_path="sbl_dashboard",
        config={"url": "/local/sbl/index.html"},  # später: eigenes Frontend
        require_admin=False,
    )

    _LOGGER.info("SbL Entry geladen: %s", entry.entry_id)
    return True

async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Cleanup beim Entfernen der Integration."""
    hass.data[DOMAIN].pop(entry.entry_id, None)
    return True
