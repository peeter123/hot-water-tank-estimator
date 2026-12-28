"""Tests for the data of the tank card: the WebSocket command `subscribe_tank`."""

from datetime import datetime, timedelta
import logging
from typing import Any
from unittest.mock import patch

import pytest
from pytest_homeassistant_custom_component.common import (
    MockConfigEntry,
    async_fire_time_changed,
)

from custom_components.hot_water_tank_estimator.const import (
    CONF_OUTSIDE_HEAT,
    CONF_VOLUME,
    DOMAIN,
    SIGNAL_UPDATE,
)
from custom_components.hot_water_tank_estimator.websocket import tank_message
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.dispatcher import DATA_DISPATCHER
from homeassistant.util import dt as dt_util

from .common import (
    ENERGY,
    FULL_OPTIONS,
    HUMIDITY,
    METER,
    TANK,
    entity_id,
    set_sources,
    setup_entry,
    setup_fitted_entry,
    value,
)

# The tank of the spec scenarios: 285 L, cold water at 14 C, and no standing loss.
OPTIONS: dict[str, Any] = {
    **FULL_OPTIONS,
    CONF_VOLUME: 285.0,
    "cold_mean": 14.0,
    "cold_amplitude": 0.0,
    "loss_coefficient": 0.0,
}


def whole_second(time: datetime) -> str:
    """Return a time to the nearest whole second, as the message gives it."""
    return (time + timedelta(milliseconds=500)).replace(microsecond=0).isoformat()


def device_id(hass: HomeAssistant, entry: MockConfigEntry) -> str:
    """Return the device of an entry."""
    device = dr.async_get(hass).async_get_device_by_identifier(
        (DOMAIN, entry.entry_id), entry.entry_id
    )
    assert device is not None
    return device.id


async def half_used(hass: HomeAssistant, entry: MockConfigEntry) -> None:
    """Set the tank to 57 C charged with a cold fraction of 0.40."""
    await hass.services.async_call(
        DOMAIN,
        "set_tank_state",
        {
            "entity_id": entity_id(hass, entry, "sensor", "tank_litres"),
            "tank_average": 57.0 - 0.40 * 43,
            "charged_temperature": 57.0,
        },
        blocking=True,
    )


async def set_state(
    hass: HomeAssistant, freezer: Any, entity: str, state: str, after: float = 0.0
) -> None:
    """Advance time and change a source, keeping its attributes."""
    freezer.tick(timedelta(seconds=after))
    current = hass.states.get(entity)
    assert current is not None
    hass.states.async_set(entity, state, current.attributes)
    await hass.async_block_till_done()


async def subscribe(client: Any, device: str) -> int:
    """Subscribe to a tank and check the result."""
    await client.send_json_auto_id(
        {"type": f"{DOMAIN}/subscribe_tank", "device_id": device}
    )
    result = await client.receive_json()
    assert result["success"], result
    return result["id"]


async def receive(client: Any, subscription: int) -> dict[str, Any]:
    """Return the next message of a subscription."""
    message = await client.receive_json()
    assert message["type"] == "event"
    assert message["id"] == subscription
    return message["event"]


async def assert_nothing_sent(client: Any) -> None:
    """Assert that nothing is waiting: the next thing received is the answer to a ping."""
    await client.send_json_auto_id({"type": "ping"})
    assert (await client.receive_json())["type"] == "pong"


async def pending(client: Any) -> list[dict[str, Any]]:
    """Return the messages that were sent and not read yet."""
    await client.send_json_auto_id({"type": "ping"})
    events = []
    while (message := await client.receive_json())["type"] != "pong":
        events.append(message["event"])
    return events


async def start(
    hass: HomeAssistant,
    hass_ws_client: Any,
    hass_storage: dict[str, Any],
    options: dict[str, Any] | None = None,
    **states: str,
) -> tuple[MockConfigEntry, Any, int, dict[str, Any]]:
    """Set up a tank, subscribe to it and return the first message."""
    set_sources(hass, **states)
    entry = await setup_fitted_entry(hass, hass_storage, options or OPTIONS)
    client = await hass_ws_client(hass)
    subscription = await subscribe(client, device_id(hass, entry))
    return entry, client, subscription, await receive(client, subscription)


async def test_the_first_message(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """A result, then one message with every field of the card."""
    now = dt_util.utcnow()
    entry, client, _, message = await start(hass, hass_ws_client, hass_storage)
    assert message["status"] == "ok"
    assert message["volume"] == 285
    assert message["t_charged"] == 55.0
    assert message["t_cold"] == 14.0
    assert message["layers"]["unusable"] == 0.15
    assert message["layers"]["sensor"] == 0.5
    profile = message["layers"]["profile"]
    assert len(profile) == 81
    assert (profile[0], profile[-1]) == (14.0, 55.0)
    assert message["tank_sensor"] == 55.0
    assert message["heat_below"] == 0
    assert message["heating"] is False
    assert message["recovery_until"] is None
    assert message["flow"] is None
    assert message["return"] is None
    assert message["shower_until"] is None
    assert message["heat"] == {
        "since": whole_second(now),
        "left": round(285 * 0.85 * 1.163 * 41 / 1000, 2),
        "showers": 0,
        "other": 0,
        "loss": 0,
    }
    assert message["entities"] == {
        "tank_litres": entity_id(hass, entry, "sensor", "tank_litres"),
        "shower_litres": entity_id(hass, entry, "sensor", "shower_litres"),
        "shower_minutes": entity_id(hass, entry, "sensor", "shower_minutes"),
        "tank_sensor": entity_id(hass, entry, "sensor", "tank_sensor_temperature"),
    }
    await assert_nothing_sent(client)


async def test_same_as_the_entities(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any]
) -> None:
    """F 0.40 at 57 C, mix 38 C and 7.5 L/min: 128 L, 230 L and 31 minutes."""
    entry, client, subscription, _ = await start(hass, hass_ws_client, hass_storage)
    await half_used(hass, entry)
    message = await receive(client, subscription)
    assert message["tank_litres"] == 128
    assert message["shower_litres"] == 230
    assert message["shower_minutes"] == 31
    assert (message["minutes_low"], message["minutes_high"]) == (31, 31)
    for key in ("tank_litres", "shower_litres", "shower_minutes"):
        assert str(message[key]) == value(hass, entry, "sensor", key)
    assert message["heat"]["left"] == 6.41


async def test_water_drawn(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """A draw from 128 L to 127 L is sent at once."""
    entry, client, subscription, _ = await start(hass, hass_ws_client, hass_storage)
    await half_used(hass, entry)
    assert (await receive(client, subscription))["tank_litres"] == 128
    # 5 L of an other draw at a hot share of 0.2 take 1 L of the hot water.
    await set_state(hass, freezer, METER, "100.005", after=10)
    assert (await receive(client, subscription))["tank_litres"] == 127


async def test_input_without_a_change(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """A source that reports without changing a value of the card sends nothing."""
    _, client, _, _ = await start(hass, hass_ws_client, hass_storage)
    freezer.tick(timedelta(seconds=10))
    current = hass.states.get(TANK)
    assert current is not None
    hass.states.async_set(TANK, "55.0", {**current.attributes, "extra": 1})
    await hass.async_block_till_done()
    await assert_nothing_sent(client)


async def test_hot_water_ran_out_pressed(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """A press restarts the three uses at 0, with the time of the press as the start."""
    entry, client, _, _ = await start(hass, hass_ws_client, hass_storage)
    await half_used(hass, entry)
    await set_state(hass, freezer, METER, "100.100", after=60)
    assert (await pending(client))[-1]["heat"]["other"] > 0
    freezer.tick(timedelta(minutes=2))
    pressed = dt_util.utcnow()
    await hass.services.async_call(
        "button",
        "press",
        {"entity_id": entity_id(hass, entry, "button", "hot_water_ran_out")},
        blocking=True,
    )
    await hass.async_block_till_done()
    message = (await pending(client))[-1]
    heat = message["heat"]
    assert (heat["showers"], heat["other"], heat["loss"]) == (0, 0, 0)
    assert heat["since"] == whole_second(pressed)
    assert message["tank_litres"] == 0


async def test_a_disabled_entity_is_null(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any]
) -> None:
    """The figure of a disabled entity stays, without an entity to open."""
    entry, _, _, _ = await start(hass, hass_ws_client, hass_storage)
    er.async_get(hass).async_update_entity(
        entity_id(hass, entry, "sensor", "shower_minutes"),
        disabled_by=er.RegistryEntryDisabler.USER,
    )
    message = tank_message(hass, entry.entry_id)
    assert message["entities"]["shower_minutes"] is None
    assert message["shower_minutes"] > 0


@pytest.mark.parametrize("allowed", [False, True])
async def test_user_without_permission(
    hass: HomeAssistant,
    hass_ws_client: Any,
    hass_admin_user: Any,
    hass_storage: dict[str, Any],
    allowed: bool,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Only a user who may read "Hot water remaining" gets the values."""
    set_sources(hass)
    entry = await setup_fitted_entry(hass, hass_storage, OPTIONS)
    readable = entity_id(
        hass, entry, "sensor", "tank_litres" if allowed else "shower_minutes"
    )
    hass_admin_user.groups = []
    hass_admin_user.mock_policy({"entities": {"entity_ids": {readable: True}}})
    client = await hass_ws_client(hass)
    await client.send_json_auto_id(
        {"type": f"{DOMAIN}/subscribe_tank", "device_id": device_id(hass, entry)}
    )
    result = await client.receive_json()
    assert result["success"] is allowed
    if not allowed:
        assert result["error"]["code"] == "unauthorized"
    # The card asks again every minute, so a refusal must not be logged as an error.
    assert [r for r in caplog.records if r.levelno >= logging.ERROR] == []


async def test_unknown_device_and_device_of_another_integration(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any]
) -> None:
    """Each gives `not_found`."""
    set_sources(hass)
    await setup_fitted_entry(hass, hass_storage, OPTIONS)
    other = MockConfigEntry(domain="other")
    other.add_to_hass(hass)
    foreign = dr.async_get(hass).async_get_or_create(
        config_entry_id=other.entry_id, identifiers={("other", "1")}
    )
    # An identifier that is not a pair.
    odd = dr.async_get(hass).async_get_or_create(
        config_entry_id=other.entry_id, identifiers={("other", "2", "3")}
    )
    client = await hass_ws_client(hass)
    for device in ("no-such-device", foreign.id, odd.id):
        await client.send_json_auto_id(
            {"type": f"{DOMAIN}/subscribe_tank", "device_id": device}
        )
        result = await client.receive_json()
        assert not result["success"]
        assert result["error"]["code"] == "not_found"


async def test_two_tanks(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any]
) -> None:
    """Each subscription gets the values of its own tank only."""
    entry, client, first, message = await start(hass, hass_ws_client, hass_storage)
    second_entry = await setup_entry(
        hass, {**OPTIONS, CONF_VOLUME: 150.0}, title="Small tank"
    )
    second = await subscribe(client, device_id(hass, second_entry))
    assert (await receive(client, second))["volume"] == 150
    assert message["volume"] == 285
    await half_used(hass, entry)
    assert (await receive(client, first))["tank_litres"] == 128
    await assert_nothing_sent(client)


def listeners(hass: HomeAssistant, entry: MockConfigEntry) -> tuple[int, int]:
    """Return the number of listeners of the entry's signal and of its state."""
    signal = SIGNAL_UPDATE.format(entry.entry_id)
    return (
        len(hass.data[DATA_DISPATCHER].get(signal, {})),
        len(entry._on_state_change or []),  # noqa: SLF001
    )


async def test_unsubscribe_leaves_no_listener(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any]
) -> None:
    """Unsubscribing removes the listeners of the signal and of the entry's state."""
    set_sources(hass)
    entry = await setup_fitted_entry(hass, hass_storage, OPTIONS)
    before = listeners(hass, entry)
    client = await hass_ws_client(hass)
    subscription = await subscribe(client, device_id(hass, entry))
    await receive(client, subscription)
    assert listeners(hass, entry) == (before[0] + 1, before[1] + 1)
    await client.send_json_auto_id(
        {"type": "unsubscribe_events", "subscription": subscription}
    )
    assert (await client.receive_json())["success"]
    assert listeners(hass, entry) == before


async def test_reload(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """A reload gives `not_loaded` and then the values of the new estimator."""
    entry, client, subscription, _ = await start(hass, hass_ws_client, hass_storage)
    hass.config_entries.async_update_entry(
        entry, options={**OPTIONS, CONF_VOLUME: 200.0}
    )
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    events = await pending(client)
    assert [event["status"] for event in events] == ["not_loaded", "ok"]
    assert events[0] == {"status": "not_loaded"}
    assert events[1]["volume"] == 200
    # The new estimator's signal reaches the same subscription.
    await half_used(hass, entry)
    assert (await receive(client, subscription))["t_charged"] == 57.0


async def test_failed_setup(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any]
) -> None:
    """A failed setup stays `not_loaded`, and a later successful one sends the values."""
    entry, client, _, _ = await start(hass, hass_ws_client, hass_storage)
    with patch(
        "custom_components.hot_water_tank_estimator.TankConfig.from_options",
        side_effect=ValueError("broken"),
    ):
        assert not await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
    assert await pending(client) == [{"status": "not_loaded"}]
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert [event["status"] for event in await pending(client)] == ["ok"]


# Every source of the full setup out, and the humidity alone.
ALL_OUT = dict.fromkeys(
    (
        TANK,
        METER,
        ENERGY,
        HUMIDITY,
        "binary_sensor.heating_active",
        "sensor.flow_temperature",
        "sensor.return_temperature",
    ),
    "unavailable",
)


async def test_waiting_comes_before_the_first_readings(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """A new tank with only its humidity sensor waits until the tank sensor reads."""
    states = {key: state for key, state in ALL_OUT.items() if key != HUMIDITY}
    _, client, subscription, message = await start(
        hass, hass_ws_client, hass_storage, **states
    )
    assert message == {"status": "waiting"}
    await set_state(hass, freezer, HUMIDITY, "60.0", after=10)
    await assert_nothing_sent(client)
    await set_state(hass, freezer, TANK, "55.0", after=10)
    message = await receive(client, subscription)
    assert message["status"] == "ok"
    assert message["tank_sensor"] == 55.0


async def test_a_restored_model_has_values_without_any_source(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """After a reload with every source out, the restored model gives `ok`."""
    entry, client, _, _ = await start(hass, hass_ws_client, hass_storage)
    for entity in ALL_OUT:
        await set_state(hass, freezer, entity, "unavailable", after=1)
    await pending(client)
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.runtime_data.model_restored
    events = await pending(client)
    assert [event["status"] for event in events] == ["not_loaded", "ok"]
    assert events[1]["tank_sensor"] is None
    assert events[1]["t_charged"] == 55.0


async def test_removed_entry(
    hass: HomeAssistant,
    hass_ws_client: Any,
    hass_storage: dict[str, Any],
    caplog: pytest.LogCaptureFixture,
) -> None:
    """A removed tank gives `not_loaded` without an error."""
    entry, client, subscription, _ = await start(hass, hass_ws_client, hass_storage)
    await hass.config_entries.async_remove(entry.entry_id)
    await hass.async_block_till_done()
    assert await pending(client) == [{"status": "not_loaded"}]
    assert not [record for record in caplog.records if record.levelname == "ERROR"]
    await client.send_json_auto_id(
        {"type": "unsubscribe_events", "subscription": subscription}
    )
    assert (await client.receive_json())["success"]


# ----- heat recovery and the flow at the outlet -----------------------------------------


async def start_recovery(
    hass: HomeAssistant,
    hass_ws_client: Any,
    hass_storage: dict[str, Any],
    freezer: Any,
    outside_heat: bool = True,
) -> tuple[MockConfigEntry, Any, int]:
    """Subscribe to a part used tank with no run active."""
    options = {**OPTIONS, CONF_OUTSIDE_HEAT: outside_heat}
    entry, client, subscription, _ = await start(
        hass, hass_ws_client, hass_storage, options
    )
    await half_used(hass, entry)
    await receive(client, subscription)
    return entry, client, subscription


async def tick(hass: HomeAssistant, freezer: Any, minutes: float) -> None:
    """Advance time and fire the timers."""
    freezer.tick(timedelta(minutes=minutes))
    async_fire_time_changed(hass)
    await hass.async_block_till_done()


async def test_heat_pump_heats_the_house_and_the_tank(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """5 minutes after a counter step outside a run, recovery lasts for 10 more."""
    entry, client, subscription = await start_recovery(
        hass, hass_ws_client, hass_storage, freezer
    )
    await set_state(hass, freezer, ENERGY, "10.1", after=60)
    step = dt_util.utcnow()
    message = await receive(client, subscription)
    assert message["heating"] is False
    until = datetime.fromisoformat(message["recovery_until"])
    assert until == step + timedelta(minutes=15)
    assert message["flow"] is None
    assert message["return"] is None
    await tick(hass, freezer, 5)
    assert tank_message(hass, entry.entry_id)["recovery_until"] == until.isoformat()


async def test_recovery_stops(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """The counter has not risen for 15 minutes: no recovery."""
    entry, client, _ = await start_recovery(hass, hass_ws_client, hass_storage, freezer)
    await set_state(hass, freezer, ENERGY, "10.1", after=60)
    assert (await pending(client))[-1]["recovery_until"] is not None
    # A jump of minutes times out the client's connection, so the message is read directly.
    for _ in range(2):
        await tick(hass, freezer, 5)
    assert tank_message(hass, entry.entry_id)["recovery_until"] is not None
    await tick(hass, freezer, 5)
    assert tank_message(hass, entry.entry_id)["recovery_until"] is None


async def test_option_off(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """With "Count heat outside heating runs" off there is never a recovery."""
    entry, client, _ = await start_recovery(
        hass, hass_ws_client, hass_storage, freezer, outside_heat=False
    )
    await set_state(hass, freezer, ENERGY, "10.1", after=60)
    assert all(event["recovery_until"] is None for event in await pending(client))
    assert tank_message(hass, entry.entry_id)["recovery_until"] is None


async def test_recovery_ends_when_a_run_starts(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """A run ends the recovery, also after a short run has ended again."""
    _, client, _ = await start_recovery(hass, hass_ws_client, hass_storage, freezer)
    await set_state(hass, freezer, ENERGY, "10.1", after=60)
    await set_state(hass, freezer, "sensor.flow_temperature", "50.04", after=1)
    await set_state(hass, freezer, "sensor.return_temperature", "42.0")
    await set_state(hass, freezer, "binary_sensor.heating_active", "on", after=1)
    message = (await pending(client))[-1]
    assert message["heating"] is True
    assert message["recovery_until"] is None
    assert (message["flow"], message["return"]) == (50.0, 42.0)
    await set_state(hass, freezer, "binary_sensor.heating_active", "off", after=60)
    message = (await pending(client))[-1]
    assert message["heating"] is False
    assert message["recovery_until"] is None
    assert (message["flow"], message["return"]) == (None, None)


async def test_water_stops_during_a_shower(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """Session gap 60 s, last water 62 s ago: the shower is detected, the flow is over."""
    entry, client, _, _ = await start(hass, hass_ws_client, hass_storage)
    await set_state(hass, freezer, HUMIDITY, "70.0", after=600)
    await set_state(hass, freezer, METER, "100.010", after=10)
    await set_state(hass, freezer, METER, "100.020", after=10)
    drawn = dt_util.utcnow()
    assert entry.runtime_data.model.shower_detected
    until = datetime.fromisoformat((await pending(client))[-1]["shower_until"])
    # The session expires just past the gap after the last water.
    assert until == drawn + timedelta(seconds=61)
    freezer.tick(timedelta(seconds=62))
    assert entry.runtime_data.model.shower_detected
    shower_until = tank_message(hass, entry.entry_id)["shower_until"]
    assert datetime.fromisoformat(shower_until) < dt_util.utcnow()


async def test_tap_outside_a_shower(
    hass: HomeAssistant, hass_ws_client: Any, hass_storage: dict[str, Any], freezer: Any
) -> None:
    """Water drawn without a detected shower gives no `shower_until`."""
    entry, client, _, _ = await start(hass, hass_ws_client, hass_storage)
    await set_state(hass, freezer, METER, "100.010", after=10)
    assert not entry.runtime_data.model.shower_detected
    assert all(event["shower_until"] is None for event in await pending(client))
    assert tank_message(hass, entry.entry_id)["shower_until"] is None
