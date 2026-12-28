"""The data of the tank card: the WebSocket command `subscribe_tank`.

A subscription gets one message at once and one after each change of it. The message is built
from the estimator of the entry when it is sent; the subscription holds only the entry ID, so it
lives through a reload, a failed setup and the removal of the entry.
"""

from datetime import datetime, timedelta
from typing import Any

import probatio

from homeassistant.auth.permissions.const import POLICY_READ
from homeassistant.components import websocket_api
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import device_registry as dr, entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.util import dt as dt_util

from .calibration import heat_capacity
from .const import DOMAIN, RECOVERY_SECONDS, SIGNAL_UPDATE
from .estimator import TankEstimator

# The figures of the card and the unique ID suffix of the entity behind each.
_ENTITIES = {
    "tank_litres": "tank_litres",
    "shower_litres": "shower_litres",
    "shower_minutes": "shower_minutes",
    "tank_sensor": "tank_sensor_temperature",
}
# The entity whose read permission gives access to the tank's values.
_PERMISSION_KEY = "tank_litres"


def _round(value: float | None, digits: int = 1) -> float | None:
    """Round a value that may be missing."""
    return None if value is None else round(value, digits)


def _time(value: datetime | None) -> str | None:
    """Return a time that may be missing as an ISO string."""
    return None if value is None else value.isoformat()


def _entity_id(hass: HomeAssistant, entry_id: str, key: str) -> str | None:
    """Return the entity ID of a tank's sensor, None when there is none."""
    return er.async_get(hass).async_get_entity_id("sensor", DOMAIN, f"{entry_id}_{key}")


def _enabled_entity_id(hass: HomeAssistant, entry_id: str, key: str) -> str | None:
    """Return the entity ID of a tank's sensor, None when there is none or it is disabled."""
    if (entity_id := _entity_id(hass, entry_id, key)) is None:
        return None
    found = er.async_get(hass).async_get(entity_id)
    return None if found is None or found.disabled else entity_id


def tank_message(hass: HomeAssistant, entry_id: str) -> dict[str, Any]:
    """Return the message of a tank as it is now, with the rounding of the card."""
    entry = hass.config_entries.async_get_entry(entry_id)
    if entry is None or entry.state is not ConfigEntryState.LOADED:
        return {"status": "not_loaded"}
    estimator: TankEstimator = entry.runtime_data
    # A new model stands on a fallback temperature until the tank sensor is read.
    if not (estimator.model_restored or estimator.tank_sensor_read):
        return {"status": "waiting"}

    model = estimator.model
    options = model.options
    now = dt_util.utcnow()
    outputs = model.outputs
    shower = model.shower_time
    layers = model.layers
    use = model.heat_use
    heating = model.heating

    recovery_until = None
    if not heating and (last := model.last_outside_heat) is not None:
        until = last + timedelta(seconds=RECOVERY_SECONDS)
        if until > now:
            recovery_until = until

    return {
        "status": "ok",
        "volume": options.volume,
        "t_charged": round(model.t_ch, 1),
        "t_cold": round(model.t_cold, 1),
        "layers": {
            "unusable": round(layers.unusable, 3),
            "sensor": round(options.sensor_height, 3),
            "profile": [round(value, 1) for value in layers.profile()],
        },
        "tank_sensor": _round(model.tank_sensor),
        "heat_below": round(model.heat_below * heat_capacity(options.volume), 2),
        "tank_litres": outputs.tank_litres,
        "shower_litres": outputs.shower_litres,
        "shower_minutes": outputs.shower_minutes,
        "minutes_low": shower.low,
        "minutes_high": shower.high,
        "heating": heating,
        "recovery_until": _time(recovery_until),
        "flow": _round(estimator.flow_temperature) if heating else None,
        "return": _round(estimator.return_temperature) if heating else None,
        "shower_until": _time(model.shower_flow_until),
        "heat": {
            # To the nearest whole second.
            "since": _time(
                (use.since + timedelta(milliseconds=500)).replace(microsecond=0)
            ),
            "left": round(use.left, 2),
            "showers": round(use.showers, 2),
            "other": round(use.other, 2),
            "loss": round(use.loss, 2),
        },
        "entities": {
            name: _enabled_entity_id(hass, entry_id, key)
            for name, key in _ENTITIES.items()
        },
    }


def _tank_entry(hass: HomeAssistant, device_id: str) -> ConfigEntry | None:
    """Return the entry of a tank's device, None when the device is not a tank."""
    if (device := dr.async_get(hass).async_get(device_id)) is None:
        return None
    # Another integration's identifier need not be a pair.
    for identifier in device.identifiers:
        if identifier[0] == DOMAIN:
            return hass.config_entries.async_get_entry(identifier[1])
    return None


@websocket_api.websocket_command(
    {
        probatio.Required("type"): f"{DOMAIN}/subscribe_tank",
        probatio.Required("device_id"): str,
    }
)
@callback
def websocket_subscribe_tank(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg: dict[str, Any],
) -> None:
    """Send the values of a tank, now and after each change, until unsubscribed."""
    if (entry := _tank_entry(hass, msg["device_id"])) is None:
        connection.send_error(
            msg["id"], websocket_api.ERR_NOT_FOUND, "No tank with this device"
        )
        return

    permissions = connection.user.permissions
    entity_id = _entity_id(hass, entry.entry_id, _PERMISSION_KEY)
    if not (
        permissions.access_all_entities(POLICY_READ)
        or (entity_id and permissions.check_entity(entity_id, POLICY_READ))
    ):
        # Not raised: core logs that as an error, and the card asks again every minute.
        connection.send_error(msg["id"], websocket_api.ERR_UNAUTHORIZED, "Unauthorized")
        return

    entry_id = entry.entry_id
    sent: dict[str, Any] | None = None

    @callback
    def send() -> None:
        """Send the message when it differs from the last one."""
        nonlocal sent
        message = tank_message(hass, entry_id)
        if message != sent:
            sent = message
            connection.send_event(msg["id"], message)

    unsubscribers = [
        async_dispatcher_connect(hass, SIGNAL_UPDATE.format(entry_id), send),
        entry.async_on_state_change(send),
    ]

    @callback
    def unsubscribe() -> None:
        """Stop listening to the tank."""
        for stop in unsubscribers:
            stop()

    connection.subscriptions[msg["id"]] = unsubscribe
    connection.send_result(msg["id"])
    send()


@callback
def async_setup_websocket(hass: HomeAssistant) -> None:
    """Register the WebSocket commands."""
    websocket_api.async_register_command(hass, websocket_subscribe_tank)
