"""Serve the dashboard card of the integration and load it in the frontend."""

import hashlib
import logging
from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_when_setup

from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

# The committed build of the card's source in frontend/.
CARD_FILE = Path(__file__).parent / "frontend" / "hot-water-tank-card.js"
# The address of the file. Users may add it as a dashboard resource, so it must not change.
CARD_URL = f"/{DOMAIN}/{CARD_FILE.name}"


def _fingerprint() -> str:
    """Return the first 8 hex digits of the SHA-256 of the card's file."""
    return hashlib.sha256(CARD_FILE.read_bytes()).hexdigest()[:8]


async def async_setup_card(hass: HomeAssistant) -> None:
    """Serve the card's file and have the frontend load it, when there is a frontend.

    The file is served with a long cache time, so the frontend gets its address with a
    fingerprint of the content, and a changed card has another address.
    """
    try:
        fingerprint = await hass.async_add_executor_job(_fingerprint)
    except OSError as err:
        _LOGGER.warning("The dashboard card is not available: %s", err)
        return
    await hass.http.async_register_static_paths(
        [StaticPathConfig(CARD_URL, str(CARD_FILE), cache_headers=True)]
    )

    async def _load(hass: HomeAssistant, component: str) -> None:
        """Add the card to the modules the frontend loads."""
        add_extra_js_url(hass, f"{CARD_URL}?v={fingerprint}")

    # Calls at once when the frontend is set up, later when it follows, and never without one.
    async_when_setup(hass, "frontend", _load)
