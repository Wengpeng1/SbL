import logging
from homeassistant.core import HomeAssistant
from homeassistant.helpers.typing import ConfigType

_LOGGER = logging.getLogger(__name__)

DOMAIN = "sbl"

async def async_setup(hass: HomeAssistant, config: ConfigType) -> bool:
    """Setze die SbL Integration auf."""
    _LOGGER.info("Initialisiere SbL - Sensor Based Lighting")

    # Registrierung des Seitenleisten-Eintrags (Panel)
    # Später verlinken wir hier auf dein echtes Frontend
    hass.components.frontend.async_register_built_in_panel(
        component_name="iframe",
        sidebar_title="SbL Dashboard",
        sidebar_icon="mdi:lightbulb-auto",
        frontend_url_path="sbl_dashboard",
        config={
            "url": "https://www.buymeacoffee.com/Wengpeng1"  # Platzhalter für den Anfang
        },
        require_admin=False
    )

    return True
