"""Tests for serving the dashboard card and loading it in the frontend."""

import hashlib
import logging
from pathlib import Path
import threading
from typing import Any

import pytest
from pytest_homeassistant_custom_component.common import mock_component

from custom_components.hot_water_tank_estimator import card
from custom_components.hot_water_tank_estimator.const import DOMAIN
from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL, UrlManager
from homeassistant.components.lovelace import LOVELACE_DATA
from homeassistant.const import EVENT_COMPONENT_LOADED
from homeassistant.core import HomeAssistant
from homeassistant.setup import async_setup_component

from .common import set_sources, setup_entry, value


def add_frontend(hass: HomeAssistant) -> UrlManager:
    """Stand in for the frontend, whose package is not installed here: its list of modules."""
    urls = UrlManager(lambda change, url: None, [])
    hass.data[DATA_EXTRA_MODULE_URL] = urls
    mock_component(hass, "frontend")
    return urls


def address(path: Path) -> str:
    """Return the address that the frontend has to load for a card file."""
    return f"{card.CARD_URL}?v={hashlib.sha256(path.read_bytes()).hexdigest()[:8]}"


async def setup_integration(hass: HomeAssistant) -> None:
    """Set up the integration without an entry."""
    assert await async_setup_component(hass, DOMAIN, {})
    await hass.async_block_till_done()


async def test_the_file_is_served(hass: HomeAssistant, hass_client: Any) -> None:
    """The address gives the bundled file, with and without a fingerprint, to be cached."""
    urls = add_frontend(hass)
    await setup_integration(hass)
    assert card.CARD_URL == "/hot_water_tank_estimator/hot-water-tank-card.js"
    client = await hass_client()
    content = await hass.async_add_executor_job(card.CARD_FILE.read_bytes)
    for url in (card.CARD_URL, *urls.urls):
        response = await client.get(url)
        assert response.status == 200
        assert await response.read() == content
        assert response.headers["Cache-Control"] == "public, max-age=2678400"
        assert response.content_type in ("text/javascript", "application/javascript")


async def test_the_address_holds_the_fingerprint(hass: HomeAssistant) -> None:
    """The frontend loads the file's address with its fingerprint."""
    urls = add_frontend(hass)
    await setup_integration(hass)
    assert set(urls.urls) == {
        await hass.async_add_executor_job(address, card.CARD_FILE)
    }


@pytest.mark.parametrize("content", [b"// the card", b"// the card, changed"])
async def test_the_address_changes_with_the_content(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    tmp_path: Path,
    content: bytes,
) -> None:
    """Another content gives another address."""
    path = tmp_path / card.CARD_FILE.name
    path.write_bytes(content)
    monkeypatch.setattr(card, "CARD_FILE", path)
    urls = add_frontend(hass)
    await setup_integration(hass)
    expected = {b"// the card": "3b9ee84b", b"// the card, changed": "1e240476"}
    assert set(urls.urls) == {f"{card.CARD_URL}?v={expected[content]}"}


async def test_the_file_is_not_read_in_the_event_loop(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    """The card's file is read in another thread than the event loop's."""
    read_bytes = Path.read_bytes
    readers: list[int] = []

    def spy(path: Path) -> bytes:
        if path == card.CARD_FILE:
            readers.append(threading.get_ident())
        return read_bytes(path)

    monkeypatch.setattr(Path, "read_bytes", spy)
    add_frontend(hass)
    await setup_integration(hass)
    assert readers
    assert threading.get_ident() not in readers


async def test_a_frontend_that_is_set_up_later(hass: HomeAssistant) -> None:
    """The card is added when the frontend follows the integration."""
    await setup_integration(hass)
    assert DATA_EXTRA_MODULE_URL not in hass.data
    urls = add_frontend(hass)
    hass.bus.async_fire(EVENT_COMPONENT_LOADED, {"component": "frontend"})
    await hass.async_block_till_done()
    assert set(urls.urls) == {
        await hass.async_add_executor_job(address, card.CARD_FILE)
    }


async def test_nothing_is_added_without_a_frontend(
    hass: HomeAssistant, caplog: pytest.LogCaptureFixture
) -> None:
    """Without a frontend the tank works and no module is listed."""
    set_sources(hass)
    entry = await setup_entry(hass)
    assert "frontend" not in hass.config.components
    assert DATA_EXTRA_MODULE_URL not in hass.data
    assert value(hass, entry, "sensor", "tank_litres") != "unavailable"
    assert not [r for r in caplog.records if r.levelno >= logging.ERROR]


@pytest.mark.parametrize(
    "name", ["hot-water-tank-card.js", "."], ids=["missing", "folder"]
)
async def test_card_file_missing(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    caplog: pytest.LogCaptureFixture,
    tmp_path: Path,
    name: str,
) -> None:
    """Card file missing or unreadable: the tank is set up, and the log holds one warning.

    A folder in the place of the file cannot be read, also not by root.
    """
    monkeypatch.setattr(card, "CARD_FILE", tmp_path / name)
    urls = add_frontend(hass)
    set_sources(hass)
    entry = await setup_entry(hass)
    assert value(hass, entry, "sensor", "tank_litres") != "unavailable"
    assert not urls.urls
    warnings = [
        record
        for record in caplog.records
        if record.name.startswith(f"custom_components.{DOMAIN}")
        and record.levelno >= logging.WARNING
    ]
    assert len(warnings) == 1
    assert "dashboard card" in warnings[0].getMessage()


async def test_the_dashboard_resources_stay_unchanged(
    hass: HomeAssistant, hass_storage: dict[str, Any]
) -> None:
    """The integration adds no dashboard resource and changes none."""
    items = [{"id": "made-up", "type": "module", "url": "/local/other-card.js"}]
    hass_storage["lovelace_resources"] = {
        "version": 1,
        "minor_version": 1,
        "key": "lovelace_resources",
        "data": {"items": items},
    }
    add_frontend(hass)
    assert await async_setup_component(hass, "lovelace", {})
    resources = hass.data[LOVELACE_DATA].resources
    await resources.async_get_info()
    set_sources(hass)
    await setup_entry(hass)
    assert resources.async_items() == items
    assert hass_storage["lovelace_resources"]["data"]["items"] == items
