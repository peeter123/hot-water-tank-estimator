"""Tests for the tank model: one test per scenario of the tank-model spec."""

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from itertools import pairwise
import json
from pathlib import Path
import sys
from types import ModuleType

import pytest

from custom_components.hot_water_tank_estimator.model import (
    EventKind,
    ModelEvent,
    ModelOptions,
    Sources,
    TankModel,
)

T0 = datetime(2026, 10, 31, 12, 0, tzinfo=UTC)
MINUTE = timedelta(minutes=1)
HOUR = timedelta(hours=1)
SECOND = timedelta(seconds=1)


def make_options(**overrides: float) -> ModelOptions:
    """Options for a 281 L tank, cold water at 14 C all year and no standing loss."""
    values: dict[str, float] = {
        "volume": 281.0,
        "cold_mean": 14.0,
        "cold_amplitude": 0.0,
        "loss_coefficient": 0.0,
    }
    values.update(overrides)
    return ModelOptions(**values)


def make_model(
    sources: Sources | None = None,
    t_avg: float = 50.0,
    t_ch: float | None = 57.0,
    **overrides: float,
) -> TankModel:
    """A model at T0 with an energy counter as heat input unless other sources are given."""
    return TankModel(
        make_options(**overrides),
        sources if sources is not None else Sources(energy_counter=True),
        T0,
        t_avg,
        t_ch,
    )


def start_shower(model: TankModel, at: datetime) -> None:
    """Make the model detect a shower by humidity, with the water meter at 1000 L."""
    model.on_humidity(at - 10 * MINUTE, "bath", 50.0)
    model.on_humidity(at, "bath", 70.0)
    model.on_water_meter(at, 1000.0, "L")
    assert model.shower_detected


def test_cold_fraction() -> None:
    """Cold fraction with T_ch 57 C, T_avg 50 C and T_cold 14 C is 7 / 43."""
    model = make_model()
    assert model.t_cold == pytest.approx(14.0)
    assert model.cold_fraction == pytest.approx(7 / 43)
    assert model.cold_fraction == pytest.approx(0.163, abs=0.0005)


def test_shower_from_a_charged_tank() -> None:
    """10 L of mixed draw lower T_avg by 10 * 24 / 281 = 0.854 K and leave T_ch alone."""
    model = make_model(t_avg=57.0)
    start_shower(model, T0)
    model.on_water_meter(T0 + MINUTE, 1010.0, "L")
    assert model.t_avg == pytest.approx(57 - 10 * 24 / 281)
    assert 57 - model.t_avg == pytest.approx(0.854, abs=0.0005)
    assert model.t_ch == 57.0


def test_shower_from_a_tank_charged_below_the_mix_temperature() -> None:
    """With T_ch 35 C below T_mix, 10 L of mixed draw drop T_avg by 10 * 21 / 281."""
    model = make_model(t_avg=35.0, t_ch=35.0)
    start_shower(model, T0)
    model.on_water_meter(T0 + MINUTE, 1010.0, "L")
    assert 35 - model.t_avg == pytest.approx(10 * 21 / 281)
    assert 35 - model.t_avg == pytest.approx(0.747, abs=0.0005)


def test_taps_and_toilet() -> None:
    """6 L of other draws at share 0.2 lower T_avg by 6 * 0.2 * 43 / 281 = 0.184 K."""
    model = make_model(t_avg=57.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + MINUTE, 1006.0, "L")
    assert 57 - model.t_avg == pytest.approx(6 * 0.2 * 43 / 281)
    assert 57 - model.t_avg == pytest.approx(0.184, abs=0.0005)


def test_energy_counter_step() -> None:
    """A counter rise of 3.27 kWh on a 281 L tank at 40 C gives 50.0 C, with T_ch at least that."""
    model = make_model(t_avg=40.0, t_ch=40.0)
    model.on_energy(T0, 151.0)
    model.on_energy(T0 + MINUTE, 151.0 + 3.27)
    assert model.heating
    assert model.t_avg == pytest.approx(40 + 3270 / (1.163 * 281))
    assert model.t_avg == pytest.approx(50.0, abs=0.01)
    assert model.t_ch >= model.t_avg


def test_start_up_energy() -> None:
    """With 1.8 kWh start-up energy, a run of 5.0 kWh raises T_avg by 3200 / (1.163 * 281)."""
    model = make_model(t_avg=40.0, t_ch=40.0, startup_energy=1.8)
    model.on_energy(T0, 151.0)
    model.on_energy(T0 + MINUTE, 153.0)
    model.on_energy(T0 + 2 * MINUTE, 156.0)
    assert model.t_avg - 40 == pytest.approx(3200 / (1.163 * 281))
    assert model.t_avg - 40 == pytest.approx(9.79, abs=0.005)


def test_constant_power_for_ten_minutes() -> None:
    """6 kW for 10 minutes on a 281 L tank raises T_avg by 1000 Wh / (1.163 * 281) = 3.06 K."""
    model = make_model(Sources(power=True), t_avg=40.0, t_ch=40.0)
    model.on_power(T0, 6000.0)
    model.on_power(T0 + 10 * MINUTE, 6000.0)
    assert model.t_avg - 40 == pytest.approx(1000 / (1.163 * 281))
    assert model.t_avg - 40 == pytest.approx(3.06, abs=0.005)


def test_power_gap_counts_as_no_energy() -> None:
    """Power that was unavailable between two readings adds no energy."""
    model = make_model(Sources(power=True), t_avg=40.0, t_ch=40.0)
    model.on_power(T0, 6000.0)
    model.on_power(T0 + MINUTE, None)
    model.on_power(T0 + 11 * MINUTE, 6000.0)
    assert model.t_avg - 40 == pytest.approx(100 / (1.163 * 281))


def test_binary_sensor_drives_the_run() -> None:
    """A heating-active binary sensor turning off ends the run at that moment."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True), t_avg=40.0, t_ch=40.0
    )
    model.on_tank_sensor(T0, 50.0)
    model.on_heating(T0 + MINUTE, True)
    assert model.heating
    end = T0 + 30 * MINUTE
    events = model.on_heating(end, False)
    assert not model.heating
    assert [(e.kind, e.time) for e in events] == [(EventKind.CHARGE, end)]


def test_run_ends_below_the_setpoint() -> None:
    """The highest mean of flow and return over the last 2 minutes charges the tank: 50.3 C."""
    model = make_model(
        Sources(heating_binary=True, flow_return=True), t_avg=41.0, t_ch=41.0
    )
    end = T0 + 30 * MINUTE
    model.on_heating(T0, True)
    model.on_flow_return(end - 130 * timedelta(seconds=1), 52.0, 48.0)
    model.on_flow_return(end - 60 * timedelta(seconds=1), 52.2, 48.4)
    model.on_flow_return(end - 10 * timedelta(seconds=1), 50.0, 46.0)
    model.on_heating(end, False)
    assert model.t_avg == pytest.approx((52.2 + 48.4) / 2)
    assert model.t_avg == pytest.approx(50.3)
    assert model.t_ch == model.t_avg
    assert model.cold_fraction == 0.0


def test_no_flow_and_return_sensors() -> None:
    """Without flow and return, the tank sensor's 58.0 C is the charged temperature."""
    model = make_model(Sources(heating_binary=True), t_avg=41.0, t_ch=41.0)
    model.on_heating(T0, True)
    model.on_tank_sensor(T0 + MINUTE, 58.0)
    model.on_heating(T0 + 20 * MINUTE, False)
    assert (model.t_avg, model.t_ch) == (58.0, 58.0)


def test_charged_temperature_unavailable() -> None:
    """With flow, return and the tank sensor unavailable, the modelled values stay."""
    model = make_model(
        Sources(heating_binary=True, flow_return=True), t_avg=45.0, t_ch=50.0
    )
    model.on_heating(T0, True)
    model.on_flow_return(T0 + MINUTE, None, None)
    model.on_tank_sensor(T0 + MINUTE, None)
    model.on_heating(T0 + 20 * MINUTE, False)
    assert not model.heating
    assert (model.t_avg, model.t_ch) == (45.0, 50.0)


def test_binary_only_heating_source() -> None:
    """With only a binary sensor, heating on and the tank sensor at 45 C lift T_avg 41 C to 45 C."""
    model = make_model(Sources(heating_binary=True), t_avg=41.0, t_ch=41.0)
    model.on_heating(T0, True)
    model.on_tank_sensor(T0 + MINUTE, 45.0)
    assert model.t_avg == 45.0
    assert model.t_ch == 45.0


def test_one_hour_of_standing_loss() -> None:
    """One hour at k 0.004 per hour and T_ambient 20 C drops both temperatures by 0.148 K."""
    model = make_model(t_avg=57.0, t_ch=57.0, loss_coefficient=0.004)
    model.tick(T0 + HOUR)
    assert 57 - model.t_avg == pytest.approx(0.004 * 37)
    assert 57 - model.t_ch == pytest.approx(0.148)


def ambient_model(**overrides: float) -> TankModel:
    """A charged 57 C model with an ambient sensor reading 19.5 C and k 0.004 per hour."""
    model = make_model(
        Sources(energy_counter=True, ambient_sensor=True),
        t_avg=57.0,
        t_ch=57.0,
        loss_coefficient=0.004,
        **overrides,
    )
    model.on_ambient_sensor(T0, 19.5)
    return model


def test_cooler_room_from_an_ambient_sensor() -> None:
    """An ambient sensor at 15 C: one hour at k 0.004 per hour drops both by 0.004 * 42."""
    model = ambient_model()
    model.on_ambient_sensor(T0, 15.0)
    model.tick(T0 + HOUR)
    assert 57 - model.t_avg == pytest.approx(0.004 * 42)
    assert 57 - model.t_ch == pytest.approx(0.168)


def test_ambient_sensor_available() -> None:
    """The sensor reading 19.5 C is in use, not the configured 20 C."""
    model = ambient_model()
    assert model.options.ambient_temperature == 20.0
    assert model.ambient_temperature(T0) == 19.5


def test_ambient_short_outage() -> None:
    """The sensor last read 18.0 C and is unavailable for 1 hour: 18.0 C stays in use."""
    model = ambient_model()
    model.on_ambient_sensor(T0, 18.0)
    model.on_ambient_sensor(T0 + 5 * MINUTE, None)
    assert model.ambient_temperature(T0 + 5 * MINUTE + HOUR) == 18.0
    model.tick(T0 + 5 * MINUTE + HOUR)
    assert 57 - model.t_avg > 0
    assert model.ambient_temperature(T0 + 5 * MINUTE + 3 * HOUR - SECOND) == 18.0


def test_ambient_long_outage() -> None:
    """Unavailable for 4 hours: the configured 20 C is in use again, after the 3 hour fallback."""
    model = ambient_model()
    model.on_ambient_sensor(T0, 18.0)
    model.on_ambient_sensor(T0 + 5 * MINUTE, None)
    assert model.ambient_temperature(T0 + 5 * MINUTE + 4 * HOUR) == 20.0
    assert model.ambient_temperature(T0 + 5 * MINUTE + 3 * HOUR) == 20.0


def test_ambient_fallback_is_a_tuning_value() -> None:
    """A fallback of 0 hours uses the configured value at once, 24 hours holds a day."""
    short = ambient_model(ambient_fallback=0.0)
    short.on_ambient_sensor(T0, None)
    assert short.ambient_temperature(T0 + SECOND) == 20.0
    long = ambient_model(ambient_fallback=24.0)
    long.on_ambient_sensor(T0, None)
    assert long.ambient_temperature(T0 + 23 * HOUR) == 19.5


def test_ambient_loss_uses_the_value_in_use_over_each_step() -> None:
    """The loss of a step uses the ambient in force during it: the reading before a change."""
    model = ambient_model()
    model.on_ambient_sensor(T0 + HOUR, 15.0)
    assert 57 - model.t_avg == pytest.approx(0.004 * 37.5)


def test_ambient_state_survives_a_round_trip() -> None:
    """The reading and the last reading are saved and restored."""
    model = ambient_model()
    model.on_ambient_sensor(T0 + MINUTE, None)
    restored = TankModel.from_dict(
        make_options(loss_coefficient=0.004),
        model.sources,
        json.loads(json.dumps(model.to_dict())),
    )
    assert restored.to_dict() == model.to_dict()
    assert restored.ambient_temperature(T0 + HOUR) == 19.5


def test_a_removed_ambient_sensor_has_no_say() -> None:
    """A model saved with an ambient reading of 15.0 C and restored without the source uses 20 C."""
    model = ambient_model()
    model.on_ambient_sensor(T0, 15.0)
    saved = json.loads(json.dumps(model.to_dict()))
    restored = TankModel.from_dict(make_options(), Sources(energy_counter=True), saved)
    assert restored.ambient_temperature(T0 + MINUTE) == 20.0
    # Even a model that still holds the reading ignores it once the source is off.
    model.sources = Sources(energy_counter=True)
    assert model.ambient_temperature(T0 + MINUTE) == 20.0


def test_a_removed_cold_water_sensor_has_no_say() -> None:
    """A model saved with a cold sensor reading of 10 C and restored without it uses the curve."""
    sources = Sources(energy_counter=True, cold_sensor=True)
    options = make_options()
    model = TankModel(options, sources, T0, 50.0, 57.0, cold_sensor=10.0)
    assert model.t_cold == 10.0
    restored = TankModel.from_dict(
        options, Sources(energy_counter=True), json.loads(json.dumps(model.to_dict()))
    )
    assert restored.t_cold == 14.0  # the curve of make_options: 14 C all year


def test_an_outage_after_a_restore_starts_at_the_saved_time() -> None:
    """If the first ambient input after a restart is unavailable, the outage began at the saved time."""
    model = ambient_model()
    model.on_ambient_sensor(T0, 18.0)
    saved = json.loads(json.dumps(model.to_dict()))
    restored = TankModel.from_dict(make_options(), model.sources, saved)
    restart = T0 + 10 * HOUR
    restored.on_ambient_sensor(restart, None)
    # The 3 hour fallback ran out long before the restart.
    assert restored.ambient_temperature(restart + MINUTE) == 20.0


def test_a_state_saved_before_the_ambient_sensor_loads() -> None:
    """A store without ambient_sensor and ambient_last loads, with the option in use."""
    model = ambient_model()
    saved = json.loads(json.dumps(model.to_dict()))
    saved.pop("ambient_sensor")
    saved.pop("ambient_last")
    restored = TankModel.from_dict(make_options(), model.sources, saved)
    assert restored.ambient_temperature(T0 + HOUR) == 20.0


def test_no_standing_loss_below_ambient() -> None:
    """A tank at or below T_ambient does not cool further."""
    model = make_model(t_avg=18.0, t_ch=18.0, loss_coefficient=0.004)
    model.tick(T0 + 10 * HOUR)
    assert (model.t_avg, model.t_ch) == (18.0, 18.0)


def test_model_drew_too_much() -> None:
    """The sensor at the charged temperature raises T_avg 40 C to 57 - 0.325 * 43 = 43.0 C."""
    model = make_model(t_avg=40.0, t_ch=57.0)
    model.on_tank_sensor(T0, 57.0)
    assert model.t_avg == pytest.approx(57 - 0.325 * 43)
    assert model.t_avg == pytest.approx(43.0, abs=0.03)


def _drawn_model(
    litres: float, t_avg: float, minutes_ago: float = 5.0, **overrides: float
) -> tuple[TankModel, datetime]:
    """A 285 L model at T_ch 57 C that drew `litres` of other draws and then holds `t_avg`.

    The draws lowered T_avg by the model's own drop (share 0.2), so the tank is built that
    much warmer before them. Returns the model and the time to read the sensor at.
    """
    overrides.setdefault("volume", 285.0)
    drop = 0.2 * litres * 43 / overrides["volume"]
    model = make_model(t_avg=t_avg + drop, t_ch=57.0, **overrides)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + MINUTE, 1000.0 + litres, "L")
    assert model.t_avg == pytest.approx(t_avg)
    return model, T0 + MINUTE + minutes_ago * MINUTE


def test_tank_emptied_past_the_sensor() -> None:
    """The sensor at 15 C lowers T_avg 33 C to 57 - 0.675 * 43 = 28.0 C, with water that explains it."""
    # 60 L of other draws leave 60 * 0.8 * 43 / 285 = 7.2 K of capacity, more than the 5 K step.
    model, at = _drawn_model(60.0, 33.0)
    change = _sensor_bound(model.on_tank_sensor(at, 15.0))
    assert model.t_avg == pytest.approx(57 - 0.675 * 43)
    assert model.t_avg == pytest.approx(28.0, abs=0.03)
    assert model.heat_below == 0.0
    assert change["mixed"] == pytest.approx(0.0)
    assert change["removed"] == pytest.approx(33.0 - model.t_avg)


def test_sensor_falling_during_a_long_shower() -> None:
    """The sensor at 40 C gives q 1 and T_s_avg 37.1 C, so T_avg 41 C becomes 39.1 C and L stays 0 K."""
    # The scenario's water "can explain at least 2 K". 12 L give only 1.45 K, so use 30 L (3.6 K).
    model, at = _drawn_model(30.0, 41.0)
    model.on_tank_sensor(at, 40.0)
    t_s_avg = 57 - (0.675 - (40 - 14) / 43 * 0.35) * 43
    assert t_s_avg == pytest.approx(37.1, abs=0.05)
    assert model.t_avg == pytest.approx(t_s_avg + 2)
    assert model.t_avg == pytest.approx(39.1, abs=0.05)
    assert model.heat_below == 0.0


def test_model_below_the_sensor_reading() -> None:
    """The sensor in the thermocline never raises the model: T_avg 33 C stays."""
    model, at = _drawn_model(30.0, 33.0)
    model.on_tank_sensor(at, 40.0)
    assert model.t_avg == 33.0
    assert model.heat_below == 0.0


def test_unmetered_heat() -> None:
    """A sensor 55 C over T_ch 50 C (tolerance 1.5 K) raises T_ch to 55 C and T_avg 45 C to 50 C."""
    model = make_model(t_avg=45.0, t_ch=50.0)
    model.on_tank_sensor(T0, 55.0)
    assert model.t_ch == 55.0
    assert model.t_avg == 50.0


def test_sensor_bounds_do_not_apply_while_heating() -> None:
    """No sensor rule acts during a heating run."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True), t_avg=40.0, t_ch=57.0
    )
    model.on_heating(T0, True)
    model.on_tank_sensor(T0 + MINUTE, 57.0)
    assert model.t_avg == 40.0


def test_draws_on_an_empty_tank() -> None:
    """A draw that would lower T_avg 14.2 C by 1 K stops at T_cold, 14 C."""
    model = make_model(t_avg=14.2, t_ch=57.0)
    start_shower(model, T0)
    model.on_water_meter(T0 + MINUTE, 1012.0, "L")
    assert model.t_avg == 14.0


def test_physical_bounds_hold_t_max() -> None:
    """Heat cannot take T_ch above T_max, and T_avg stays below T_ch."""
    model = make_model(t_avg=90.0, t_ch=90.0, max_temperature=95.0)
    model.on_energy(T0, 0.0)
    model.on_energy(T0 + MINUTE, 20.0)
    assert model.t_ch == 95.0
    assert model.t_cold <= model.t_avg <= model.t_ch <= 95.0


def test_seasonal_curve_in_late_october() -> None:
    """Mean 12.5 C, amplitude 5 K and coldest day 46 give 13.8 C on 31 October (day 304)."""
    model = TankModel(
        ModelOptions(volume=281.0), Sources(energy_counter=True), T0, 50.0
    )
    assert model.cold_water_temperature(T0) == pytest.approx(13.8, abs=0.05)
    assert model.t_cold == pytest.approx(13.8, abs=0.05)


def test_cold_sensor_unavailable() -> None:
    """A configured but unavailable cold water sensor falls back to the seasonal curve."""
    model = TankModel(
        ModelOptions(volume=281.0),
        Sources(energy_counter=True, cold_sensor=True),
        T0,
        50.0,
    )
    curve = model.t_cold
    model.on_cold_water_sensor(T0 + MINUTE, 10.0)
    assert model.t_cold == 10.0
    model.on_cold_water_sensor(T0 + 2 * MINUTE, None)
    assert model.t_cold == curve


def test_partly_drawn_tank() -> None:
    """With u 0.85 and f 0.163, tank water remaining is 281 * 0.687 = 193 L."""
    model = make_model(t_avg=50.0, t_ch=57.0)
    assert model.tank_litres_exact == pytest.approx(281 * (0.85 - 7 / 43))
    assert model.outputs.tank_litres == 193


def test_empty() -> None:
    """With f 0.9 and u 0.85, tank water remaining is 0 L."""
    model = make_model(t_avg=57 - 0.9 * 43, t_ch=57.0)
    assert model.cold_fraction == pytest.approx(0.9)
    assert model.outputs.tank_litres == 0


def test_mixing_multiplies_the_tank_water() -> None:
    """193.1 L of tank water at 57 C make 193.1 * 43 / 24 = 346 L of mixed water at 38 C."""
    model = make_model(t_avg=50.0, t_ch=57.0)
    assert model.tank_litres_exact == pytest.approx(193.1, abs=0.05)
    assert model.shower_litres_exact == pytest.approx(model.tank_litres_exact * 43 / 24)
    assert model.outputs.shower_litres == 346


def test_shower_water_equals_tank_water_below_the_mix_temperature() -> None:
    """With T_ch at or below T_mix, shower water equals tank water."""
    model = make_model(t_avg=30.0, t_ch=35.0)
    assert model.shower_litres_exact == model.tank_litres_exact


def test_percent_charged() -> None:
    """With u 0.85 and f 0.163, percent charged is 81 %, and 100 % right after a charge."""
    model = make_model(t_avg=50.0, t_ch=57.0)
    assert model.outputs.percent_charged == 81
    model.set_state(T0, 57.0, 57.0)
    assert model.outputs.percent_charged == 100


def test_minutes_from_litres() -> None:
    """346 L of shower water at 7.5 L/min is 46 minutes."""
    model = make_model(t_avg=50.0, t_ch=57.0)
    assert model.outputs.shower_litres == 346
    assert model.outputs.shower_minutes == 46


def test_set_state() -> None:
    """The set_tank_state rules: neither given charges to the sensor, bounds apply."""
    model = make_model(t_avg=50.0, t_ch=55.0)
    with pytest.raises(ValueError, match="unavailable"):
        model.set_state(T0)
    model.set_state(T0, t_avg=30.0)
    assert (model.t_avg, model.t_ch) == (30.0, 55.0)
    model.on_tank_sensor(T0 + MINUTE, 52.0)
    model.set_state(T0 + MINUTE)
    assert (model.t_avg, model.t_ch) == (52.0, 52.0)
    model.set_state(T0 + MINUTE, t_avg=5.0)
    assert model.t_avg == model.t_cold


def test_event_log_is_bounded() -> None:
    """The log keeps only the newest events, each with the input change and both temperatures."""
    model = TankModel(
        make_options(), Sources(energy_counter=True), T0, 57.0, 57.0, max_events=5
    )
    model.on_water_meter(T0, 1000.0, "L")
    for i in range(1, 11):
        model.on_water_meter(T0 + i * MINUTE, 1000.0 + i, "L")
    assert len(model.events) == 5
    last = model.events[-1]
    assert last.kind == EventKind.DRAW
    assert last.change == {"litres": 1.0, "mixed": False}
    assert last.t_avg_after < last.t_avg_before
    assert last.t_ch_after == last.t_ch_before == 57.0
    assert json.dumps(last.as_dict())


def test_charge_event_carries_calibration_figures() -> None:
    """The charge event holds the run energy and the interval sums of the plain balance."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True),
        t_avg=57.0,
        t_ch=57.0,
        startup_energy=1.8,
        loss_coefficient=0.004,
    )
    model.on_tank_sensor(T0, 40.0)
    model.on_heating(T0 + MINUTE, True)
    model.on_energy(T0 + MINUTE, 100.0)
    model.on_energy(T0 + 11 * MINUTE, 105.0)
    events = model.on_heating(T0 + 17 * MINUTE, False)
    charge = events[-1]
    assert charge.kind == EventKind.CHARGE
    assert charge.change["run_energy_kwh"] == pytest.approx(5.0)
    assert charge.change["startup_used_kwh"] == pytest.approx(1.8)
    assert charge.change["run_start_t_avg"] < 57.0
    assert charge.change["charge_temperature"] == 40.0
    assert charge.change["interval"]["hours"] == pytest.approx(1 / 60)
    assert model.interval_sums.hours == 0.0


def test_sums_ignore_sensor_bounds() -> None:
    """A sensor bound changes T_avg but not the balance sums of the interval."""
    model = make_model(t_avg=40.0, t_ch=57.0, loss_coefficient=0.004)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + MINUTE, 1010.0, "L")
    sums = model.interval_sums
    model.on_tank_sensor(T0 + MINUTE, 57.0)
    assert model.t_avg > 40.0
    assert model.interval_sums == sums
    assert sums.other == pytest.approx(10 * (57 - 14) / 281, rel=1e-3)


def test_counter_only_run_ends_after_ten_minutes() -> None:
    """With only an energy counter, 10 minutes without an increase find that the run ended."""
    model = make_model(t_avg=40.0, t_ch=40.0)
    model.on_tank_sensor(T0, 55.0)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + MINUTE, 101.0)
    model.on_energy(T0 + 9 * MINUTE, 102.0)
    model.on_energy(T0 + 17 * MINUTE, 103.0)
    assert model.heating
    model.tick(T0 + 26 * MINUTE)
    assert model.heating
    events = model.tick(T0 + 27 * MINUTE + timedelta(seconds=1))
    assert not model.heating
    assert any(e.kind == EventKind.CHARGE for e in events)
    assert (model.t_avg, model.t_ch) == (55.0, 55.0)


def test_energy_counter_reset_applies_no_heat() -> None:
    """A counter that drops adds no heat and its new reading is the starting point."""
    model = make_model(t_avg=40.0, t_ch=40.0)
    model.on_energy(T0, 151.5)
    model.on_energy(T0 + MINUTE, 0.2)
    assert model.t_avg == 40.0
    assert not model.heating
    model.on_energy(T0 + 2 * MINUTE, 1.2)
    assert model.t_avg - 40 == pytest.approx(1000 / (1.163 * 281))


def test_round_trip_mid_shower_mid_run() -> None:
    """A model restored mid-shower and mid-run gives the same results as the original."""
    sources = Sources(
        energy_counter=True,
        heating_binary=True,
        flow_return=True,
        humidity_sensors=("bath",),
    )
    options = make_options(startup_energy=1.0, loss_coefficient=0.004)
    model = TankModel(options, sources, T0, 45.0, 55.0)
    model.on_tank_sensor(T0, 48.0)
    model.on_flow_return(T0, 52.0, 48.0)
    model.on_energy(T0, 100.0)
    model.on_heating(T0 + MINUTE, True)
    model.on_energy(T0 + 2 * MINUTE, 101.5)
    model.on_humidity(T0 + 2 * MINUTE, "bath", 50.0)
    model.on_water_meter(T0 + 2 * MINUTE, 1000.0, "L")
    model.on_humidity(T0 + 3 * MINUTE, "bath", 70.0)
    for i in range(1, 6):
        model.on_water_meter(
            T0 + 3 * MINUTE + i * 8 * timedelta(seconds=1), 1000.0 + i, "L"
        )
    assert model.heating
    assert model.shower_detected

    restored = TankModel.from_dict(
        options, sources, json.loads(json.dumps(model.to_dict()))
    )
    assert restored.to_dict() == model.to_dict()
    assert restored.shower_detected

    def drive(m: TankModel) -> list[dict]:
        """Feed the same readings and return all resulting events."""
        out = []
        t = T0 + 4 * MINUTE
        for i in range(6, 12):
            out += m.on_water_meter(
                t + (i - 6) * 8 * timedelta(seconds=1), 1000.0 + i, "L"
            )
        out += m.on_energy(t + MINUTE, 103.0)
        out += m.on_flow_return(t + 2 * MINUTE, 53.0, 49.0)
        out += m.on_humidity(t + 3 * MINUTE, "bath", 62.0)
        out += m.on_tank_sensor(t + 4 * MINUTE, 47.0)
        out += m.tick(t + 5 * MINUTE)
        out += m.on_heating(t + 14 * MINUTE, False)
        out += m.tick(t + 30 * MINUTE)
        return [e.as_dict() for e in out]

    events = drive(restored)
    assert any(e["kind"] == "charge" for e in events)
    assert events == drive(model)
    assert restored.to_dict() == model.to_dict()
    assert restored.outputs == model.outputs


def test_from_dict_rejects_bad_data() -> None:
    """Malformed or foreign state raises ValueError."""
    options = make_options()
    sources = Sources(energy_counter=True)
    with pytest.raises(ValueError, match="Invalid"):
        TankModel.from_dict(options, sources, {"version": 1})
    with pytest.raises(ValueError, match="version"):
        TankModel.from_dict(options, sources, {"version": 99})


def test_binary_sensor_flickers_during_a_run() -> None:
    """A binary sensor unavailable for 2 seconds keeps the run: no charge, no second start-up."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True),
        t_avg=40.0,
        t_ch=40.0,
        startup_energy=1.8,
    )
    model.on_energy(T0, 100.0)
    model.on_heating(T0 + MINUTE, True)
    model.on_energy(T0 + 2 * MINUTE, 102.0)
    model.on_heating(T0 + 3 * MINUTE, None)
    assert model.heating
    model.on_heating(T0 + 3 * MINUTE + 2 * SECOND, True)
    model.on_energy(T0 + 4 * MINUTE, 103.0)
    assert model.heating
    assert not any(e.kind == EventKind.CHARGE for e in model.events)
    assert model.t_avg - 40 == pytest.approx(1200 / (1.163 * 281))


def test_power_detector_unavailable_holds_then_hands_over() -> None:
    """Power as top detector holds the run 15 minutes while unavailable, then the counter decides."""
    model = make_model(Sources(power=True, energy_counter=True), t_avg=40.0, t_ch=40.0)
    model.on_tank_sensor(T0, 55.0)
    model.on_power(T0, 6000.0)
    assert model.heating
    model.on_power(T0 + MINUTE, None)
    model.tick(T0 + 15 * MINUTE)
    assert model.heating
    events = model.tick(T0 + 16 * MINUTE + SECOND)
    assert not model.heating
    assert any(e.kind == EventKind.CHARGE for e in events)


def test_cold_sensor_state_survives_a_round_trip() -> None:
    """A tank at 11 C with the cold sensor at 10 C keeps 11 C through a restore."""
    sources = Sources(energy_counter=True, cold_sensor=True)
    options = ModelOptions(volume=281.0)
    model = TankModel(options, sources, T0, 11.0, 50.0, cold_sensor=10.0)
    assert (model.t_cold, model.t_avg) == (10.0, 11.0)
    restored = TankModel.from_dict(
        options, sources, json.loads(json.dumps(model.to_dict()))
    )
    assert restored.t_cold == 10.0
    assert restored.t_avg == 11.0
    assert restored.to_dict() == model.to_dict()


def test_counter_timeout() -> None:
    """Last increase 12:30: found ended at 12:40, run_end 12:30, charge window 12:28-12:30."""
    model = make_model(
        Sources(energy_counter=True, flow_return=True), t_avg=40.0, t_ch=40.0
    )
    model.on_tank_sensor(T0, 50.0)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + 10 * MINUTE, 101.0)
    model.on_energy(T0 + 19 * MINUTE, 101.5)
    model.on_energy(T0 + 25 * MINUTE, 102.0)
    model.on_energy(T0 + 30 * MINUTE, 103.0)
    model.on_flow_return(T0 + 25 * MINUTE, 52.0, 48.0)
    model.on_flow_return(T0 + 29 * MINUTE, 53.0, 49.0)
    # Space heating after the run: these must not be used.
    model.on_flow_return(T0 + 31 * MINUTE, 35.0, 30.0)
    model.tick(T0 + 39 * MINUTE)
    assert model.heating
    events = model.tick(T0 + 40 * MINUTE)
    assert not model.heating
    charge = next(e for e in events if e.kind == EventKind.CHARGE)
    assert charge.change["source"] == "flow_return"
    assert charge.change["run_end"] == (T0 + 30 * MINUTE).isoformat()
    assert charge.change["charge_temperature"] == 51.0
    assert (model.t_avg, model.t_ch) == (51.0, 51.0)


def test_power_restore_adds_no_downtime_energy() -> None:
    """After a restore with a 5 kW last value, the first reading 8 h later adds no energy."""
    sources = Sources(power=True)
    options = make_options()
    model = TankModel(options, sources, T0, 40.0, 40.0)
    model.on_power(T0, 5000.0)
    assert model.heating
    restored = TankModel.from_dict(options, sources, model.to_dict())
    restored.on_power(T0 + 8 * HOUR, 5000.0)
    assert restored.heating
    assert restored.t_avg == 40.0
    restored.on_power(T0 + 8 * HOUR + 6 * MINUTE, 5000.0)
    assert restored.t_avg - 40 == pytest.approx(500 / (1.163 * 281))


def test_power_before_a_binary_run_start_is_not_counted() -> None:
    """With a binary detector, the run's energy is the power from its start to its end."""
    model = make_model(Sources(heating_binary=True, power=True), t_avg=40.0, t_ch=40.0)
    model.on_tank_sensor(T0, 50.0)
    model.on_power(T0, 6000.0)
    model.on_heating(T0 + 10 * MINUTE, True)
    events = model.on_heating(T0 + 30 * MINUTE, False)
    charge = events[-1]
    assert charge.kind == EventKind.CHARGE
    assert charge.change["run_energy_kwh"] == pytest.approx(2.0)


def test_negative_energy_steps_count_as_zero() -> None:
    """A negative power reading cannot make the run energy or the start-up bookkeeping negative."""
    model = make_model(
        Sources(heating_binary=True, power=True),
        t_avg=40.0,
        t_ch=40.0,
        startup_energy=1.8,
    )
    model.on_heating(T0, True)
    model.on_tank_sensor(T0, 50.0)
    model.on_power(T0, -500.0)
    model.on_power(T0 + HOUR, 0.0)
    assert model.t_avg == 40.0
    charge = model.on_heating(T0 + HOUR, False)[-1]
    assert charge.change["run_energy_kwh"] == 0.0
    assert charge.change["startup_used_kwh"] == 0.0


def test_litres_before_a_charge_are_not_reclassified() -> None:
    """6 L of other draws, a charge to 55.0 C, then detection: T_avg stays and no negative sum."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True, humidity_sensors=("bath",)),
        t_avg=57.0,
        t_ch=57.0,
    )
    model.on_humidity(T0 - 10 * MINUTE, "bath", 50.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_heating(T0 + 30 * SECOND, True)
    model.on_water_meter(T0 + MINUTE, 1006.0, "L")
    model.on_tank_sensor(T0 + MINUTE, 55.0)
    model.on_heating(T0 + 16 * MINUTE, False)
    assert model.t_avg == 55.0
    events = model.on_humidity(T0 + 16 * MINUTE + 30 * SECOND, "bath", 70.0)
    assert model.shower_detected
    assert not any(e.change.get("reclassified_litres") for e in events)
    assert model.t_avg == 55.0
    assert model.interval_sums.other >= 0.0
    assert model.interval_sums.mixed == 0.0


def test_event_log_chains() -> None:
    """Each event starts where the one before ended, including every loss step."""
    model = make_model(t_avg=57.0, t_ch=57.0, loss_coefficient=0.004)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + 10 * SECOND, 1006.0, "L")
    model.on_water_meter(T0 + 2 * HOUR, 1010.0, "L")
    model.tick(T0 + 3 * HOUR)
    model.tick(T0 + 4 * HOUR)
    model.on_water_meter(T0 + 4 * HOUR + MINUTE, 1015.0, "L")
    events = model.events
    assert [e.kind for e in events].count(EventKind.LOSS) >= 2
    for before, after in pairwise(events):
        assert after.t_avg_before == pytest.approx(before.t_avg_after)
        assert after.t_ch_before == pytest.approx(before.t_ch_after)
    # Consecutive loss steps merge into one event.
    assert all(not (a.kind == b.kind == EventKind.LOSS) for a, b in pairwise(events))


def test_t_cold_clamp_is_a_sensor_bound_not_a_loss() -> None:
    """A rising cold water temperature that lifts T_avg is logged as a sensor bound."""
    model = TankModel(
        ModelOptions(volume=281.0, loss_coefficient=0.0),
        Sources(energy_counter=True, cold_sensor=True),
        T0,
        11.0,
        50.0,
        cold_sensor=10.0,
    )
    events = model.on_cold_water_sensor(T0 + MINUTE, 15.0)
    assert model.t_avg == 15.0
    assert [e.kind for e in events] == [EventKind.SENSOR_BOUND]
    assert events[0].change["rules"] == ["t_cold_clamp"]
    assert events[0].t_avg_before == 11.0


def test_tank_sensor_flicker_applies_no_bound() -> None:
    """While the tank sensor is unavailable no bound acts and the outputs follow the model."""
    model = make_model(t_avg=57.0, t_ch=57.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_tank_sensor(T0, 57.0)
    floor = 57 - 0.325 * 43
    model.on_tank_sensor(T0 + MINUTE, None)
    litres_before = model.outputs.tank_litres
    for i in range(1, 7):
        model.on_water_meter(T0 + MINUTE + i * 10 * SECOND, 1000.0 + 90 * i, "L")
    assert model.t_avg < floor
    assert model.outputs.tank_litres < litres_before
    model.on_tank_sensor(T0 + 3 * MINUTE, 57.0)
    assert model.t_avg == pytest.approx(floor)


def timeout_shower_model(**overrides: float) -> TankModel:
    """Counter-only run, last increase 12:30 at a 54.0 C charge, 60 L of shower until 12:34."""
    model = make_model(
        Sources(energy_counter=True, humidity_sensors=("bath",)),
        t_avg=40.0,
        t_ch=40.0,
        **overrides,
    )
    model.on_tank_sensor(T0, 54.0)
    model.on_humidity(T0 - 10 * MINUTE, "bath", 50.0)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + 10 * MINUTE, 101.0)
    model.on_energy(T0 + 19 * MINUTE, 101.5)
    model.on_energy(T0 + 25 * MINUTE, 102.0)
    model.on_energy(T0 + 30 * MINUTE, 103.0)
    model.on_humidity(T0 + 31 * MINUTE, "bath", 70.0)
    model.on_water_meter(T0 + 31 * MINUTE, 1000.0, "L")
    for i in range(1, 4):
        model.on_water_meter(T0 + (31 + i) * MINUTE, 1000.0 + 20 * i, "L")
    assert model.heating
    return model


def test_shower_before_the_counter_timeout_finds_the_end() -> None:
    """60 L of mixed draw between the last increase and the timeout land on the charged tank.

    Loss coefficient 0 here, so the expected T_avg is exactly 54.0 - 60 * 24 / 281 = 48.9 C.
    """
    model = timeout_shower_model()
    model.tick(T0 + 40 * MINUTE)
    assert not model.heating
    assert model.t_avg == pytest.approx(54.0 - 60 * 24 / 281)
    assert model.t_avg == pytest.approx(48.9, abs=0.05)
    assert model.t_ch == 54.0
    sums = model.interval_sums
    assert sums.mixed == pytest.approx(60 * 24 / 281)
    assert sums.hours == pytest.approx(10 / 60)
    # The log chains through the replayed draws, which are marked.
    events = model.events
    for before, after in pairwise(events):
        assert after.t_avg_before == pytest.approx(before.t_avg_after)
    replayed = [e for e in events if e.change.get("replayed")]
    assert [e.kind for e in replayed].count(EventKind.DRAW) == 3
    assert all(e.time > T0 + 30 * MINUTE for e in replayed)


def test_shower_before_the_counter_timeout_with_standing_loss() -> None:
    """With k 0.004 per hour both temperatures end slightly below 48.9 C and 54.0 C."""
    k = 0.004
    model = timeout_shower_model(loss_coefficient=k)
    model.tick(T0 + 40 * MINUTE)
    t_avg = t_ch = 54.0
    now_min = 0.0
    for draw_min in (2.0, 3.0, 4.0, 10.0):
        hours = (draw_min - now_min) / 60
        t_avg -= k * hours * (t_avg - 20.0)
        t_ch -= k * hours * (t_ch - 20.0)
        now_min = draw_min
        if draw_min < 10.0:
            t_avg -= 20 * 24 / 281
    assert model.t_avg == pytest.approx(t_avg)
    assert model.t_ch == pytest.approx(t_ch)
    assert 48.8 < model.t_avg < 48.9
    assert 53.9 < model.t_ch < 54.0


def test_detection_after_the_end_is_found_reclassifies_late_litres() -> None:
    """A shower from 12:38 as other draws, end found at 12:40, detection at 12:40:30."""
    model = make_model(
        Sources(energy_counter=True, humidity_sensors=("bath",)), t_avg=40.0, t_ch=40.0
    )
    model.on_tank_sensor(T0, 54.0)
    model.on_humidity(T0 - 10 * MINUTE, "bath", 50.0)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + 10 * MINUTE, 101.0)
    model.on_energy(T0 + 19 * MINUTE, 101.5)
    model.on_energy(T0 + 25 * MINUTE, 102.0)
    model.on_energy(T0 + 30 * MINUTE, 103.0)
    model.on_water_meter(T0 + 35 * MINUTE, 1000.0, "L")
    for i, seconds in enumerate((0, 50, 100), start=1):
        model.on_water_meter(T0 + 38 * MINUTE + seconds * SECOND, 1000.0 + 10 * i, "L")
    model.tick(T0 + 40 * MINUTE)
    assert not model.heating
    assert model.t_avg == pytest.approx(54.0 - 30 * 0.2 * 40 / 281)
    events = model.on_humidity(T0 + 40 * MINUTE + 30 * SECOND, "bath", 70.0)
    assert model.shower_detected
    assert events[0].change["reclassified_litres"] == pytest.approx(30.0)
    assert model.t_avg == pytest.approx(54.0 - 30 * 24 / 281)


def test_detection_before_the_end_is_found_does_not_correct_the_charge() -> None:
    """A reclassify between the run end and its discovery cannot touch litres before the end."""
    model = make_model(
        Sources(energy_counter=True, humidity_sensors=("bath",)), t_avg=40.0, t_ch=40.0
    )
    model.on_tank_sensor(T0, 54.0)
    model.on_humidity(T0 - 10 * MINUTE, "bath", 50.0)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + 10 * MINUTE, 101.0)
    model.on_energy(T0 + 19 * MINUTE, 101.5)
    model.on_water_meter(T0 + 20 * MINUTE, 1000.0, "L")
    model.on_energy(T0 + 25 * MINUTE, 102.0)
    model.on_water_meter(T0 + 29 * MINUTE + 30 * SECOND, 1010.0, "L")
    model.on_energy(T0 + 30 * MINUTE, 103.0)
    model.on_humidity(T0 + 30 * MINUTE + 30 * SECOND, "bath", 70.0)
    model.tick(T0 + 40 * MINUTE)
    assert not model.heating
    assert model.t_avg == pytest.approx(54.0)
    assert model.interval_sums.mixed == 0.0
    assert model.interval_sums.other == 0.0


def test_counter_takes_over_after_the_hold_without_ending_before_the_run_start() -> (
    None
):
    """After the 15-minute hold the counter ends the run no earlier than the run start."""
    model = make_model(Sources(power=True, energy_counter=True), t_avg=40.0, t_ch=40.0)
    model.on_tank_sensor(T0, 55.0)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + MINUTE, 101.0)
    model.on_power(T0 + 10 * MINUTE, 6000.0)
    assert model.heating
    model.on_power(T0 + 11 * MINUTE, None)
    events = model.tick(T0 + 27 * MINUTE)
    assert not model.heating
    run = next(e for e in events if e.kind == EventKind.SHORT_RUN)
    assert run.change["run_end"] == run.change["run_start"]
    assert run.change["run_end"] == (T0 + 10 * MINUTE).isoformat()


def test_draws_before_the_counter_timeout_survive_a_restart() -> None:
    """A restart inside the window keeps the draws that the late charge has to replay."""
    sources = Sources(energy_counter=True)
    options = make_options()
    model = TankModel(options, sources, T0, 40.0, 40.0)
    model.on_tank_sensor(T0, 54.0)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + MINUTE, 101.0)
    model.on_energy(T0 + 9 * MINUTE, 102.0)
    model.on_energy(T0 + 17 * MINUTE, 103.0)
    model.on_water_meter(T0 + 18 * MINUTE, 1000.0, "L")
    model.on_water_meter(T0 + 19 * MINUTE, 1050.0, "L")
    restored = TankModel.from_dict(
        options, sources, json.loads(json.dumps(model.to_dict()))
    )
    model.tick(T0 + 28 * MINUTE)
    restored.tick(T0 + 28 * MINUTE)
    assert restored.t_avg == pytest.approx(54.0 - 50 * 0.2 * 40 / 281)
    assert restored.to_dict() == model.to_dict()


def test_charge_event_holds_the_in_run_sums() -> None:
    """Draws and loss during a run are in the charge event's run sums, apart from the interval sums."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True),
        t_avg=57.0,
        t_ch=57.0,
        loss_coefficient=0.004,
    )
    model.on_heating(T0, False)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + HOUR, 1010.0, "L")  # 10 L before the run
    model.on_heating(T0 + 2 * HOUR, True)
    model.on_energy(T0 + 2 * HOUR, 100.0)
    model.on_water_meter(T0 + 2 * HOUR + 10 * MINUTE, 1030.0, "L")  # 20 L in the run
    model.on_energy(T0 + 3 * HOUR, 104.0)
    events = model.on_heating(T0 + 3 * HOUR, False)
    change = events[-1].change
    assert change["interval"]["other"] == pytest.approx(10 * 43 / 281, rel=1e-2)
    assert change["interval"]["hours"] == pytest.approx(2.0)
    assert change["run"]["other"] == pytest.approx(20 * 43 / 281, rel=2e-2)
    assert change["run"]["hours"] == pytest.approx(1.0)
    assert change["run"]["loss"] > 0.0
    assert change["interval"]["loss"] + change["run"]["loss"] > change["run"]["loss"]


def test_counter_timeout_run_sums_end_at_the_last_increase() -> None:
    """A counter-timeout end is found 10 minutes late; the in-run sums stop at the last increase."""
    model = make_model(t_avg=57.0, t_ch=57.0, loss_coefficient=0.004)
    model.on_tank_sensor(T0, 40.0)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + MINUTE, 101.0)
    model.on_energy(T0 + 9 * MINUTE, 102.0)
    model.on_energy(T0 + 17 * MINUTE, 103.0)
    events = model.tick(T0 + 40 * MINUTE)
    (charge,) = [e for e in events if e.kind == EventKind.CHARGE]
    change = charge.change
    assert change["run_end"] == (T0 + 17 * MINUTE).isoformat()
    assert change["run"]["hours"] == pytest.approx(16 / 60)
    assert model.interval_sums.hours == pytest.approx(23 / 60)


def test_counter_increase_soon_after_a_run_end_is_reported() -> None:
    """With a binary sensor deciding, a counter step within 10 minutes after the end is a lag event."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True),
        t_avg=40.0,
        t_ch=40.0,
        outside_heat=True,
    )
    model.on_heating(T0, True)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + 30 * MINUTE, 103.0)
    end = T0 + 31 * MINUTE
    model.on_heating(end, False)
    t_avg = model.t_avg
    (late,) = model.on_energy(end + 5 * MINUTE, 103.5)
    assert late.kind == EventKind.HEAT
    assert late.change == {"counter_lag_kwh": 0.5, "run_end": end.isoformat()}
    assert model.t_avg == t_avg
    # Past the lag it is no lag event any more: it is heat outside a run (it raises T_avg).
    (outside,) = model.on_energy(end + 11 * MINUTE, 104.0)
    assert outside.change["outside_run"] is True
    assert model.t_avg > t_avg


def test_unavailable_time_per_source() -> None:
    """The seconds a source was unavailable in the interval, also while it still is."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True, humidity_sensors=("bath",)),
        t_avg=50.0,
        t_ch=50.0,
    )
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + 10 * MINUTE, None, "L")
    model.on_humidity(T0 + 20 * MINUTE, "bath", None)
    model.on_water_meter(T0 + 30 * MINUTE, 1000.0, "L")
    seconds = model.unavailable_seconds(T0 + 60 * MINUTE)
    assert seconds["water_meter"] == pytest.approx(20 * 60)
    assert seconds["humidity:bath"] == pytest.approx(40 * 60)
    assert "tank_sensor" not in seconds
    model.on_heating(T0 + 61 * MINUTE, True)
    model.on_energy(T0 + 61 * MINUTE, 100.0)
    model.on_energy(T0 + 62 * MINUTE, 101.0)
    model.on_tank_sensor(T0 + 62 * MINUTE, 45.0)
    events = model.on_heating(T0 + 80 * MINUTE, False)
    charge = events[-1].change
    assert charge["unavailable_seconds"]["humidity:bath"] == pytest.approx(60 * 60)
    # The next interval starts with the sources that are still unavailable.
    later = model.unavailable_seconds(T0 + 90 * MINUTE)
    assert later == {"humidity:bath": pytest.approx(10 * 60)}


def test_balance_cold_fraction_ignores_the_sensor() -> None:
    """The balance's cold fraction stays on the draws while a sensor bound lifts T_avg."""
    model = make_model(t_avg=57.0, t_ch=57.0)
    start_shower(model, T0)
    for minute in range(1, 4):
        model.on_water_meter(T0 + minute * MINUTE, 1000.0 + 95 * minute, "L")
    model.on_tank_sensor(T0 + 4 * MINUTE, 57.0)
    assert model.balance_cold_fraction == pytest.approx(3 * 95 * 24 / 281 / 43)
    assert model.cold_fraction < model.balance_cold_fraction
    assert model.tank_sensor == 57.0


def test_calibration_bookkeeping_survives_a_restore() -> None:
    """The counter-lag, unavailable time and increase sums are part of the saved state."""
    model = make_model(Sources(heating_binary=True, energy_counter=True))
    model.on_heating(T0, True)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + 10 * MINUTE, 102.0)
    model.on_water_meter(T0 + 11 * MINUTE, None, "L")
    model.on_heating(T0 + 12 * MINUTE, False)
    model.on_water_meter(T0 + 20 * MINUTE, None, "L")
    saved = json.loads(json.dumps(model.to_dict()))
    restored = TankModel.from_dict(make_options(), model.sources, saved)
    assert restored.to_dict() == model.to_dict()
    assert restored.unavailable_seconds(T0 + HOUR) == model.unavailable_seconds(
        T0 + HOUR
    )
    # A state saved before the bookkeeping existed still restores.
    for key in ("increase_sums", "last_run_end", "unavailable", "down_since"):
        saved.pop(key)
    TankModel.from_dict(make_options(), model.sources, saved)


def test_log_event_records_a_calibration_event() -> None:
    """A calibration event is logged with the temperatures now."""
    model = make_model()
    event = model.log_event(
        T0 + MINUTE, EventKind.CALIBRATION, {"parameters": {"other_hot_share": 0.3}}
    )
    assert model.events[-1] == event
    assert event.kind == EventKind.CALIBRATION
    assert event.change == {"parameters": {"other_hot_share": 0.3}}
    assert event.t_avg_before == event.t_avg_after == model.t_avg
    assert event.t_ch_before == event.t_ch_after == model.t_ch


def test_forget_reading_makes_the_next_reading_a_new_start() -> None:
    """After a source is replaced, a higher counter and a higher meter reading apply nothing."""
    model = make_model(Sources(energy_counter=True, heating_binary=True))
    model.on_heating(T0, True)
    model.on_energy(T0, 10.0)
    model.on_water_meter(T0, 100.0, "m3")
    model.forget_reading("energy_counter")
    model.forget_reading("water_meter")
    before = model.t_avg
    events = model.on_energy(T0 + MINUTE, 500.0)
    events += model.on_water_meter(T0 + MINUTE, 105.0, "m3")
    assert all(e.kind not in (EventKind.HEAT, EventKind.DRAW) for e in events)
    assert model.t_avg == before
    assert [e.kind for e in model.on_energy(T0 + 2 * MINUTE, 500.5)] == [EventKind.HEAT]
    with pytest.raises(ValueError, match="baseline"):
        model.forget_reading("tank_sensor")


def draw_end_model(fraction: float, sensor: float | None) -> TankModel:
    """A model charged at 57 C whose draw at 19:42 leaves the cold fraction at `fraction`.

    The litres of the draw take a fixed drop off T_avg, so the start is set to compensate.
    """
    start = datetime(2026, 10, 31, 19, 40, tzinfo=UTC)
    probe = TankModel(make_options(), Sources(energy_counter=True), start, 57.0, 57.0)
    probe.on_water_meter(start, 1000.0, "L")
    probe.on_water_meter(start + 2 * MINUTE, 1001.0, "L")
    drop = 57.0 - probe.t_avg
    model = TankModel(
        make_options(),
        Sources(energy_counter=True),
        start,
        57.0 - fraction * (57.0 - 14.0) + drop,
        57.0,
    )
    if sensor is not None:
        model.on_tank_sensor(start, sensor)
    model.on_water_meter(start, 1000.0, "L")
    model.on_water_meter(start + 2 * MINUTE, 1001.0, "L")
    return model


def test_draw_ends() -> None:
    """A session that ends at 19:42 at a cold fraction of 0.74 with the sensor at 31.0 C is kept."""
    model = draw_end_model(0.74, 31.0)
    model.tick(datetime(2026, 10, 31, 19, 50, tzinfo=UTC))
    record = model.last_draw_end(datetime(2026, 10, 31, 19, 50, tzinfo=UTC))
    assert record is not None
    assert record.time == datetime(2026, 10, 31, 19, 42, tzinfo=UTC)
    assert record.cold_fraction == pytest.approx(0.74)
    assert record.tank_sensor == 31.0
    assert record.t_ch == pytest.approx(57.0)
    assert record.t_cold == pytest.approx(14.0)
    assert record.usable_fraction == 0.85
    assert record.t_avg == pytest.approx(57.0 - 0.74 * 43.0)


def test_the_draw_end_is_the_state_after_the_last_increase() -> None:
    """Heat and loss between the last increase and the end of the session are not in the record."""
    model = draw_end_model(0.74, None)
    model.on_tank_sensor(datetime(2026, 10, 31, 19, 43, tzinfo=UTC), 40.0)
    model.set_state(datetime(2026, 10, 31, 19, 43, tzinfo=UTC), t_avg=50.0)
    model.tick(datetime(2026, 10, 31, 19, 50, tzinfo=UTC))
    record = model.last_draw_end(datetime(2026, 10, 31, 19, 50, tzinfo=UTC))
    assert record is not None
    assert record.cold_fraction == pytest.approx(0.74)
    assert record.tank_sensor is None


def test_a_running_session_yields_a_record_at_the_current_state() -> None:
    """While the session runs, the record is built now from the current state."""
    model = draw_end_model(0.74, 31.0)
    now = datetime(2026, 10, 31, 19, 42, 20, tzinfo=UTC)
    record = model.last_draw_end(now)
    assert record is not None
    assert record.time == now
    assert record.cold_fraction == pytest.approx(model.cold_fraction)
    assert record.t_avg == model.t_avg
    assert record.tank_sensor == 31.0


def test_there_is_no_draw_end_before_any_draw() -> None:
    """A model that has seen no draw has no record."""
    assert make_model().last_draw_end(T0) is None


def test_the_draw_end_survives_a_round_trip() -> None:
    """The record of an ended session is saved and restored."""
    model = draw_end_model(0.74, 31.0)
    model.tick(datetime(2026, 10, 31, 19, 50, tzinfo=UTC))
    restored = TankModel.from_dict(
        make_options(), model.sources, json.loads(json.dumps(model.to_dict()))
    )
    assert restored.to_dict() == model.to_dict()
    now = datetime(2026, 10, 31, 19, 51, tzinfo=UTC)
    assert restored.last_draw_end(now) == model.last_draw_end(now)
    assert restored.last_draw_end(now) is not None


def test_a_state_saved_before_the_draw_end_loads() -> None:
    """A store without draw_end and last_draw loads with no record."""
    model = draw_end_model(0.74, 31.0)
    model.tick(datetime(2026, 10, 31, 19, 50, tzinfo=UTC))
    saved = json.loads(json.dumps(model.to_dict()))
    saved.pop("draw_end")
    saved.pop("last_draw")
    restored = TankModel.from_dict(make_options(), model.sources, saved)
    assert restored.last_draw_end(datetime(2026, 10, 31, 19, 51, tzinfo=UTC)) is None


def test_a_state_saved_during_the_session_gap_promotes_the_same_record() -> None:
    """Saved after the last increase, before the gap passes: the restored model ends the session alike."""
    model = draw_end_model(0.74, 31.0)
    saved_at = datetime(2026, 10, 31, 19, 42, 30, tzinfo=UTC)
    model.tick(saved_at)
    assert model.to_dict()["draw_end"] is None
    snapshot = model.to_dict()["last_draw"]
    assert snapshot is not None
    restored = TankModel.from_dict(
        make_options(), model.sources, json.loads(json.dumps(model.to_dict()))
    )
    later = datetime(2026, 10, 31, 19, 50, tzinfo=UTC)
    restored.tick(later)
    record = restored.last_draw_end(later)
    assert record is not None
    assert record.as_dict() == snapshot
    assert record.time == datetime(2026, 10, 31, 19, 42, tzinfo=UTC)


def test_a_reclassification_in_an_open_session_updates_the_record() -> None:
    """Detection that lowers T_avg while the session is open puts the lower cold fraction in the record."""
    model = make_model(
        Sources(energy_counter=True, humidity_sensors=("bath",)), t_avg=57.0, t_ch=57.0
    )
    model.on_humidity(T0 - 10 * MINUTE, "bath", 50.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + 5 * SECOND, 1030.0, "L")
    before = model.t_avg
    snapshot = model.to_dict()["last_draw"]
    assert snapshot["t_avg"] == before
    model.on_humidity(T0 + 10 * SECOND, "bath", 70.0)
    assert model.shower_detected
    assert model.t_avg < before
    assert model.to_dict()["last_draw"]["t_avg"] == model.t_avg
    assert model.to_dict()["last_draw"]["time"] == snapshot["time"]


def test_a_state_saved_before_the_reset_marker_loads() -> None:
    """A store without last_reset loads with no reset known."""
    model = draw_end_model(0.74, 31.0)
    saved = json.loads(json.dumps(model.to_dict()))
    saved.pop("last_reset")
    restored = TankModel.from_dict(make_options(), model.sources, saved)
    assert not restored.reset_since(T0 - timedelta(days=1))


def test_a_manual_set_state_is_a_reset() -> None:
    """set_state marks a reset at its time, and only draws that ended before it are behind it."""
    model = draw_end_model(0.74, None)
    at = datetime(2026, 10, 31, 19, 45, tzinfo=UTC)
    model.set_state(at, t_avg=50.0)
    assert model.reset_since(datetime(2026, 10, 31, 19, 42, tzinfo=UTC))
    assert not model.reset_since(at)
    restored = TankModel.from_dict(
        make_options(), model.sources, json.loads(json.dumps(model.to_dict()))
    )
    assert restored.reset_since(datetime(2026, 10, 31, 19, 42, tzinfo=UTC))


# ----- shower minutes (design D6) ---------------------------------------------------------------


def draw_shower(
    model: TankModel, start: datetime, seconds: int, step: int, litres: float
):
    """Draw `litres` every `step` seconds for `seconds` seconds from `start`; return the end."""
    meter = 1000.0
    for offset in range(0, seconds + 1, step):
        meter += litres
        model.on_water_meter(start + offset * SECOND, meter, "L")
    return start + seconds * SECOND


def test_minutes_for_two_people() -> None:
    """346 L at 7.65 L/min in use, history from 7.3 to 12.1: 45 minutes, low 29, high 47."""
    model = make_model(
        t_avg=50.0, t_ch=57.0, shower_flow=7.65, shower_flow_range=(7.3, 12.1)
    )
    assert model.outputs.shower_litres == 346
    shower = model.shower_time
    assert model.outputs.shower_minutes == 45
    assert shower.minutes == 45
    assert shower.low == 29
    assert shower.high == 47
    assert shower.flow == 7.65
    assert shower.basis == "median"


def test_minutes_without_a_history_have_no_range() -> None:
    """With no history, low and high are the state itself."""
    model = make_model(t_avg=50.0, t_ch=57.0)
    shower = model.shower_time
    assert (shower.minutes, shower.low, shower.high) == (46, 46, 46)


def test_minutes_during_a_high_flow_shower() -> None:
    """240 L of shower water, 4 minutes of shower at 12.0 L/min, 7.65 in use: 20 minutes."""
    model = make_model(shower_flow=7.65, shower_flow_range=(7.3, 12.1))
    start_shower(model, T0 + 20 * MINUTE)
    now = draw_shower(model, T0 + 21 * MINUTE, 240, 5, 1.0)
    shower_litres = 240.0
    tank = shower_litres * 24 / 43
    model.set_state(now, t_avg=57.0 - (0.85 - tank / 281.0) * 43, t_ch=57.0)
    assert model.shower_detected
    assert model.shower_litres_exact == pytest.approx(240.0)
    shower = model.shower_time
    assert model.outputs.shower_minutes == 20
    assert shower.minutes == 20
    assert shower.flow == pytest.approx(12.0)
    assert shower.basis == "current_shower"
    assert (shower.low, shower.high) == (20, 33)


def test_first_minute_of_a_shower() -> None:
    """With 40 seconds of flow the median stays in use: 346 L at 7.65 L/min is 45 minutes."""
    model = make_model(shower_flow=7.65, shower_flow_range=(7.3, 12.1))
    start_shower(model, T0 + 20 * MINUTE)
    now = draw_shower(model, T0 + 21 * MINUTE, 40, 8, 1.0)
    model.set_state(now, t_avg=50.0, t_ch=57.0)
    assert model.shower_detected
    shower = model.shower_time
    assert model.outputs.shower_minutes == 45
    assert shower.basis == "median"
    assert shower.flow == 7.65


def test_the_median_is_back_when_the_shower_ends() -> None:
    """After the humidity falls, the minutes use the flow in use again."""
    model = make_model(shower_flow=7.65)
    start_shower(model, T0 + 20 * MINUTE)
    now = draw_shower(model, T0 + 21 * MINUTE, 240, 5, 1.0)
    assert model.shower_time.basis == "current_shower"
    model.on_humidity(now + 5 * MINUTE, "bath", 50.0)
    assert not model.shower_detected
    assert model.shower_time.basis == "median"


def test_a_shower_end_is_an_event() -> None:
    """A shower with 4 minutes of flow ends with a shower_flow event of its litres and minutes."""
    model = make_model()
    start_shower(model, T0 + 20 * MINUTE)
    now = draw_shower(model, T0 + 21 * MINUTE, 240, 5, 1.0)
    events = model.on_humidity(now + 5 * MINUTE, "bath", 50.0)
    shower = [e for e in events if e.kind == EventKind.SHOWER_FLOW]
    assert len(shower) == 1
    assert shower[0].change["litres"] == pytest.approx(48.0)
    assert shower[0].change["minutes"] == pytest.approx(4.0)
    assert shower[0].change["flow"] == pytest.approx(12.0)
    # Two minutes of flow is no shower flow event.
    model = make_model()
    start_shower(model, T0 + 20 * MINUTE)
    now = draw_shower(model, T0 + 21 * MINUTE, 120, 5, 1.0)
    events = model.on_humidity(now + 5 * MINUTE, "bath", 50.0)
    assert not [e for e in events if e.kind == EventKind.SHOWER_FLOW]


def _short_run_model(**overrides: float) -> TankModel:
    """A 285 L tank at T_avg 40 C and T_ch 55 C, with a binary sensor and an energy counter."""
    return make_model(
        Sources(heating_binary=True, energy_counter=True),
        t_avg=40.0,
        t_ch=55.0,
        **{"volume": 285.0, "startup_energy": 0.5, **overrides},
    )


def test_run_cut_off_by_a_cooling_demand() -> None:
    """A 6 minute run of 1.5 kWh with 0.5 kWh start-up energy: T_avg 43.0 C, T_ch 55.0 C."""
    model = _short_run_model()
    model.on_energy(T0, 100.0)
    model.on_heating(T0, True)
    model.on_energy(T0 + 3 * MINUTE, 101.5)
    events = model.on_heating(T0 + 6 * MINUTE, False)
    assert not model.heating
    assert model.t_avg == pytest.approx(40.0 + 1000 / (1.163 * 285))
    assert model.t_avg == pytest.approx(43.0, abs=0.02)
    assert model.t_ch == 55.0
    assert [e.kind for e in events] == [EventKind.SHORT_RUN]
    change = events[0].change
    assert change["run_energy_kwh"] == pytest.approx(1.5)
    assert change["startup_used_kwh"] == pytest.approx(0.5)
    assert change["run_end"] == (T0 + 6 * MINUTE).isoformat()
    # The interval goes on: the sums and the last reset stay.
    assert model.last_reset is None
    assert model.interval_sums.hours == pytest.approx(6 / 60)


def test_run_of_15_minutes() -> None:
    """A run of exactly 15 minutes charges the tank: T_avg and T_ch become 52.0 C."""
    model = _short_run_model()
    model.on_tank_sensor(T0, 52.0)
    model.on_heating(T0, True)
    events = model.on_heating(T0 + 15 * MINUTE, False)
    assert [e.kind for e in events] == [EventKind.CHARGE]
    assert (model.t_avg, model.t_ch) == (52.0, 52.0)


def test_a_counter_timeout_run_is_measured_to_its_last_increase() -> None:
    """The run ends at its last increase: 13 minutes is short, 16 minutes charges."""
    short = make_model(t_avg=40.0, t_ch=40.0)
    short.on_tank_sensor(T0, 55.0)
    for minutes, reading in ((0, 100.0), (1, 101.0), (8, 102.0), (14, 103.0)):
        short.on_energy(T0 + minutes * MINUTE, reading)
    events = short.tick(T0 + 25 * MINUTE)
    kinds = [e.kind for e in events]
    assert EventKind.SHORT_RUN in kinds
    assert EventKind.CHARGE not in kinds
    run = events[kinds.index(EventKind.SHORT_RUN)]
    assert run.change["run_end"] == (T0 + 14 * MINUTE).isoformat()

    full = make_model(t_avg=40.0, t_ch=40.0)
    full.on_tank_sensor(T0, 55.0)
    for minutes, reading in ((0, 100.0), (1, 101.0), (8, 102.0), (17, 103.0)):
        full.on_energy(T0 + minutes * MINUTE, reading)
    events = full.tick(T0 + 28 * MINUTE)
    assert [e.kind for e in events] == [EventKind.CHARGE]
    assert (full.t_avg, full.t_ch) == (55.0, 55.0)


def test_a_short_runs_counter_lag_raises_t_avg() -> None:
    """The counter step after a short run raises T_avg after the start-up energy left."""
    model = _short_run_model()
    model.on_energy(T0, 100.0)
    model.on_heating(T0, True)
    model.on_energy(T0 + 2 * MINUTE, 100.2)
    model.on_heating(T0 + 5 * MINUTE, False)
    after_run = model.t_avg
    assert after_run == 40.0  # the 0.2 kWh went into the start-up energy
    model.on_energy(T0 + 8 * MINUTE, 101.2)
    # 0.3 kWh of start-up energy was left, so 0.7 kWh heats the tank.
    assert model.t_avg - after_run == pytest.approx(700 / (1.163 * 285))


def test_the_next_charge_counts_the_short_runs_of_its_interval() -> None:
    """The charge change holds the short runs since the last charge, and the count resets."""
    model = _short_run_model()
    model.on_tank_sensor(T0, 55.0)
    for start in (0, 30):
        model.on_heating(T0 + start * MINUTE, True)
        model.on_heating(T0 + (start + 5) * MINUTE, False)
    model.on_heating(T0 + 60 * MINUTE, True)
    charge = model.on_heating(T0 + 90 * MINUTE, False)[-1]
    assert charge.kind == EventKind.CHARGE
    assert charge.change["short_runs"] == 2
    model.on_heating(T0 + 120 * MINUTE, True)
    charge = model.on_heating(T0 + 150 * MINUTE, False)[-1]
    assert charge.change["short_runs"] == 0


def test_a_state_saved_before_short_runs_loads() -> None:
    """A stored state without the short run keys loads with a count of 0."""
    model = _short_run_model()
    model.on_heating(T0, True)
    model.on_heating(T0 + 5 * MINUTE, False)
    state = json.loads(json.dumps(model.to_dict()))
    assert state["short_runs"] == 1
    restored = TankModel.from_dict(model.options, model.sources, state)
    assert restored.to_dict() == model.to_dict()
    del state["short_runs"], state["last_run_short"]
    old = TankModel.from_dict(model.options, model.sources, state)
    assert old.to_dict()["short_runs"] == 0
    assert old.to_dict()["last_run_short"] is False


def _previous_release_model(monkeypatch: pytest.MonkeyPatch) -> type[TankModel]:
    """Load the previous release's `model.py` (v0.2.0, kept as a fixture) as a module."""
    name = "custom_components.hot_water_tank_estimator.previous_release_model"
    source = (
        Path(__file__).parent / "fixtures" / "previous_release_model.txt"
    ).read_text(encoding="utf-8")
    module = ModuleType(name)
    module.__package__ = "custom_components.hot_water_tank_estimator"
    monkeypatch.setitem(sys.modules, name, module)
    exec(compile(source, name, "exec"), module.__dict__)  # noqa: S102
    return module.TankModel


def test_a_state_saved_now_loads_in_the_previous_release(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A rollback: the previous release's own `TankModel.from_dict` restores a state saved now."""
    previous = _previous_release_model(monkeypatch)
    model = _short_run_model(outside_heat=True)
    model.on_tank_sensor(T0, 50.0)
    model.on_energy(T0, 100.0)
    model.on_heating(T0, True)
    model.on_energy(T0 + 2 * MINUTE, 100.9)
    model.on_water_meter(T0 + 3 * MINUTE, 1000.0, "L")
    model.on_water_meter(T0 + 4 * MINUTE, 1020.0, "L")
    model.on_heating(T0 + 5 * MINUTE, False)  # a short run: the new keys and the credit
    model.on_heating(T0 + 20 * MINUTE, False)
    model.on_energy(
        T0 + 25 * MINUTE, 102.0
    )  # heat outside a run: `heat` and the heat below the hot layer
    model.on_heating(T0 + 30 * MINUTE, True)
    model.on_water_meter(
        T0 + 31 * MINUTE, 1030.0, "L"
    )  # mid run, with a draw in the log
    state = json.loads(json.dumps(model.to_dict()))
    assert state["short_runs"] == 1
    assert state["sums"]["heat"] > 0
    assert state["heat_uncredited"] > 0
    assert state["heat_below_hot_layer"] > 0
    old = previous.from_dict(model.options, model.sources, state)
    assert old.t_avg == pytest.approx(model.t_avg)
    assert old.t_ch == pytest.approx(model.t_ch)
    assert old.heating
    # v0.2.0 reads the keys added since v0.1.0 and keeps their values.
    assert old.interval_sums.as_dict() == model.interval_sums.as_dict()
    assert old.to_dict()["short_runs"] == 1
    assert old.to_dict()["heat_uncredited"] == pytest.approx(state["heat_uncredited"])


# ----- heat outside a run ---------------------------------------------------------------------

KWH_PER_K = 1.163 * 285 / 1000  # kWh that raise the 285 L tank by 1 K


def _outside_model(
    t_avg: float = 45.0, t_ch: float = 55.0, **overrides: float
) -> TankModel:
    """A 285 L tank with a binary sensor (off) and a counter at 100 kWh."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True),
        t_avg=t_avg,
        t_ch=t_ch,
        **{"volume": 285.0, "outside_heat": True, **overrides},
    )
    model.on_heating(T0, False)
    model.on_energy(T0, 100.0)
    return model


def test_heat_of_cooling_with_the_dhw_demand_off() -> None:
    """1.3 kWh with the binary sensor off: T_avg 45.0 + 1300 / (1.163 * 285) = 48.9 C, T_ch 55.0 C."""
    model = _outside_model()
    litres = model.outputs.tank_litres
    (event,) = model.on_energy(T0 + 5 * MINUTE, 101.3)
    assert model.t_avg == pytest.approx(45.0 + 1300 / (1.163 * 285))
    assert model.t_avg == pytest.approx(48.9, abs=0.05)
    assert model.t_ch == 55.0
    assert not model.heating
    assert model.last_reset is None
    assert event.kind == EventKind.HEAT
    assert event.change["outside_run"] is True
    assert event.change["t_avg_rise"] == pytest.approx(1300 / (1.163 * 285))
    # No charge, no start-up energy, and the interval goes on with the heat in its sums.
    assert model.interval_sums.heat == pytest.approx(1300 / (1.163 * 285))
    # The heat enters below the hot layer: L takes it, the litres do not change, no credit.
    assert model.heat_below == pytest.approx(1300 / (1.163 * 285))
    assert model.heat_below == pytest.approx(3.9, abs=0.05)
    assert model.t_hot == pytest.approx(45.0)
    assert model.outputs.tank_litres == litres
    assert event.change["below_hot_layer"] == pytest.approx(1300 / (1.163 * 285))
    assert event.change["released"] == 0.0
    assert model.to_dict()["heat_uncredited"] == 0.0


def test_start_up_energy_is_not_used_outside_a_run() -> None:
    """Heat outside a run warms nothing up first: the whole step raises T_avg."""
    model = _outside_model(startup_energy=1.8)
    model.on_energy(T0 + 5 * MINUTE, 101.0)
    assert model.t_avg == pytest.approx(45.0 + 1000 / (1.163 * 285))


def test_heat_outside_a_run_reaches_the_charged_temperature() -> None:
    """T_avg 54.0 C, T_ch 55.0 C and 1.0 kWh on 285 L: both 54.0 + 3.02 = 57.0 C."""
    model = _outside_model(t_avg=54.0, t_ch=55.0)
    model.on_energy(T0 + 5 * MINUTE, 101.0)
    assert model.t_avg == pytest.approx(54.0 + 3.02, abs=0.01)
    assert model.t_avg == pytest.approx(57.0, abs=0.02)
    assert model.t_ch == pytest.approx(model.t_avg)


def test_counter_lag_after_a_run() -> None:
    """A run of 30 minutes (at least 15) ended 4 minutes ago and the counter rises by 0.2 kWh: T_avg stays, the closure gets it."""
    model = _outside_model()
    model.on_tank_sensor(T0, 55.0)
    model.on_heating(T0 + MINUTE, True)
    end = T0 + 31 * MINUTE
    model.on_heating(end, False)
    t_avg = model.t_avg
    (late,) = model.on_energy(end + 4 * MINUTE, 100.2)
    assert late.change == {
        "counter_lag_kwh": pytest.approx(0.2),
        "run_end": end.isoformat(),
    }
    assert model.t_avg == t_avg
    assert model.interval_sums.heat == 0.0


def test_power_below_the_threshold() -> None:
    """A heat power of 40 W for an hour with the binary sensor off and a threshold of 100 W: no rise."""
    model = make_model(
        Sources(power=True, heating_binary=True),
        t_avg=45.0,
        t_ch=55.0,
        volume=285.0,
        outside_heat=True,
    )
    model.on_heating(T0, False)
    model.on_power(T0, 40.0)
    model.on_power(T0 + HOUR, 40.0)
    assert model.t_avg == 45.0
    assert model.interval_sums.heat == 0.0


def test_power_above_the_threshold_outside_a_run_raises_t_avg() -> None:
    """500 W for an hour while the binary sensor is off: 500 Wh / (1.163 * 285) = 1.51 K."""
    model = make_model(
        Sources(power=True, heating_binary=True),
        t_avg=45.0,
        t_ch=55.0,
        volume=285.0,
        outside_heat=True,
    )
    model.on_heating(T0, False)
    model.on_power(T0, 500.0)
    events = model.on_power(T0 + HOUR, 0.0)
    assert model.t_avg == pytest.approx(45.0 + 500 / (1.163 * 285))
    assert model.interval_sums.heat == pytest.approx(500 / (1.163 * 285))
    heat = [e for e in events if e.kind == EventKind.HEAT]
    assert [e.change["outside_run"] for e in heat] == [True]
    # A power gap adds nothing, and the reading at 0 W before it does not either.
    model.on_power(T0 + 2 * HOUR, None)
    model.on_power(T0 + 3 * HOUR, 500.0)
    assert model.interval_sums.heat == pytest.approx(500 / (1.163 * 285))


def test_a_counter_only_entry_still_starts_a_run_on_an_increase() -> None:
    """With only a counter, an increase is a run, not heat outside one."""
    model = make_model(t_avg=40.0, t_ch=40.0, startup_energy=0.5)
    model.on_energy(T0, 100.0)
    (event,) = model.on_energy(T0 + MINUTE, 101.0)
    assert model.heating
    assert "outside_run" not in event.change
    assert event.change["startup_used_kwh"] == pytest.approx(0.5)
    assert model.interval_sums.heat == 0.0


def test_heat_outside_a_run_is_clamped() -> None:
    """The rise is limited by the maximum temperature like any heat."""
    model = _outside_model(max_temperature=60.0)
    model.on_energy(T0 + 5 * MINUTE, 120.0)
    assert (model.t_avg, model.t_ch) == (60.0, 60.0)


def test_a_state_saved_before_the_heat_keys_loads() -> None:
    """A stored state without `heat` in its sums and without the credit loads with 0."""
    model = _outside_model()
    model.on_energy(T0 + 5 * MINUTE, 101.0)
    state = json.loads(json.dumps(model.to_dict()))
    assert state["sums"]["heat"] > 0
    restored = TankModel.from_dict(model.options, model.sources, state)
    assert restored.to_dict() == model.to_dict()
    for key in ("sums", "run_snapshot", "increase_sums"):
        del state[key]["heat"]
    del state["heat_uncredited"]
    old = TankModel.from_dict(model.options, model.sources, state)
    assert old.interval_sums.heat == 0.0
    assert old.to_dict()["heat_uncredited"] == 0.0


def test_the_heat_sums_reach_the_charge_change() -> None:
    """The interval and run sums in a charge change carry `heat`: the interval's, not the run's."""
    model = _outside_model()
    model.on_tank_sensor(T0, 55.0)
    model.on_energy(T0 + 20 * MINUTE, 101.0)
    model.on_heating(T0 + HOUR, True)
    charge = model.on_heating(T0 + 2 * HOUR, False)[-1]
    assert charge.change["interval"]["heat"] == pytest.approx(1000 / (1.163 * 285))
    assert charge.change["run"]["heat"] == 0.0


# ----- the credit of the raise rule ---------------------------------------------------------


def test_sensor_sees_heat_outside_a_run() -> None:
    """T_ch 50 C, T_avg 45 C, heat adds 3 K (48 C), the sensor reads 55 C: T_ch 55 C and T_avg 50 C."""
    model = _outside_model(t_avg=45.0, t_ch=50.0)
    model.on_energy(T0 + 5 * MINUTE, 100.0 + 3.0 * KWH_PER_K)
    assert model.t_avg == pytest.approx(48.0)
    assert model.heat_below == pytest.approx(3.0)
    events = model.on_tank_sensor(T0 + 6 * MINUTE, 55.0)
    assert model.t_ch == 55.0
    assert model.t_avg == pytest.approx(50.0)
    # 3 K of the 5 K step were in the tank already, below the hot layer.
    assert model.heat_below == 0.0
    assert events[-1].change["from_below"] == pytest.approx(3.0)


def test_the_credit_is_used_once() -> None:
    """A second raise adds its whole step again."""
    model = _outside_model(t_avg=45.0, t_ch=50.0)
    model.on_energy(T0 + 5 * MINUTE, 100.0 + 3.0 * KWH_PER_K)
    model.on_tank_sensor(T0 + 6 * MINUTE, 55.0)
    model.on_tank_sensor(T0 + 7 * MINUTE, 60.0)
    assert model.t_ch == 60.0
    assert model.t_avg == pytest.approx(55.0)


def test_a_credit_larger_than_the_step_is_kept_for_the_rest() -> None:
    """A step of 2 K with 3 K credited raises T_avg by 0 and leaves 1 K of credit."""
    model = _outside_model(t_avg=45.0, t_ch=50.0)
    model.on_energy(T0 + 5 * MINUTE, 100.0 + 3.0 * KWH_PER_K)
    model.on_tank_sensor(T0 + 6 * MINUTE, 52.0)
    assert model.t_ch == 52.0
    assert model.t_avg == pytest.approx(48.0)
    model.on_tank_sensor(T0 + 7 * MINUTE, 57.0)
    assert model.t_avg == pytest.approx(48.0 + 5.0 - 1.0)


def test_a_short_runs_heat_is_credited_the_same_way() -> None:
    """A short run adds 3 K after its start-up energy, the counter lag 1.5 K; a 6 K raise adds 1.5 K."""
    model = _short_run_model()
    model.on_energy(T0, 100.0)
    model.on_heating(T0, True)
    model.on_energy(T0 + 3 * MINUTE, 100.5 + 3.0 * KWH_PER_K)
    model.on_heating(T0 + 6 * MINUTE, False)
    assert model.t_avg == pytest.approx(43.0)
    model.on_energy(T0 + 8 * MINUTE, 100.5 + 4.5 * KWH_PER_K)
    assert model.t_avg == pytest.approx(44.5)
    model.on_tank_sensor(T0 + 20 * MINUTE, 61.0)
    assert model.t_ch == 61.0
    # T_ch was 55 C: a step of 6 K, of which 4.5 K were counted already.
    assert model.t_avg == pytest.approx(44.5 + 1.5)


def test_a_charge_clears_the_credit() -> None:
    """After a charge a sensor raise adds its whole step, whatever heat came before it."""
    model = _outside_model()
    model.on_tank_sensor(T0, 55.0)
    model.on_energy(T0 + 5 * MINUTE, 100.0 + 3.0 * KWH_PER_K)
    model.on_heating(T0 + 10 * MINUTE, True)
    model.on_heating(T0 + 40 * MINUTE, False)
    assert model.to_dict()["heat_uncredited"] == 0.0
    t_ch = model.t_ch
    model.on_tank_sensor(T0 + 50 * MINUTE, t_ch + 5.0)
    assert model.t_avg == pytest.approx(t_ch + 5.0)


def test_set_state_clears_the_credit() -> None:
    """The set_tank_state action starts again: no credit and no heat below the hot layer is left."""
    model = _short_run_model()
    model.on_energy(T0, 100.0)
    model.on_heating(T0, True)
    model.on_energy(T0 + 3 * MINUTE, 100.5 + 3.0 * KWH_PER_K)
    model.on_heating(T0 + 6 * MINUTE, False)
    assert model.to_dict()["heat_uncredited"] == pytest.approx(3.0)
    model.set_state(T0 + 7 * MINUTE, t_avg=43.0, t_ch=50.0)
    assert model.to_dict()["heat_uncredited"] == 0.0
    model.on_tank_sensor(T0 + 8 * MINUTE, 55.0)
    assert model.t_avg == pytest.approx(48.0)
    outside = _outside_model(t_avg=45.0, t_ch=50.0)
    outside.on_energy(T0 + 5 * MINUTE, 100.0 + 3.0 * KWH_PER_K)
    assert outside.heat_below == pytest.approx(3.0)
    outside.set_state(T0 + 6 * MINUTE, t_avg=48.0, t_ch=50.0)
    assert outside.heat_below == 0.0


def test_option_off() -> None:
    """With the option off, 1.3 kWh with the binary sensor off changes nothing."""
    model = _outside_model(outside_heat=False)
    model.heat_below = 2.0
    assert model.on_energy(T0 + 5 * MINUTE, 101.3) == []
    assert (model.t_avg, model.t_ch, model.heat_below) == (45.0, 55.0, 2.0)
    assert model.interval_sums.heat == 0.0
    assert model.to_dict()["heat_uncredited"] == 0.0
    # Power outside a run is dropped the same way.
    powered = make_model(
        Sources(power=True, heating_binary=True), t_avg=45.0, t_ch=55.0, volume=285.0
    )
    powered.on_heating(T0, False)
    powered.on_power(T0, 1500.0)
    powered.on_power(T0 + HOUR, 1500.0)
    assert powered.t_avg == 45.0


def _power_model(
    t_avg: float = 45.0, t_ch: float = 55.0, **overrides: float | bool
) -> TankModel:
    """A 285 L tank with a power sensor and a binary sensor (off), T_avg 45.0 C and T_ch 55.0 C."""
    model = make_model(
        Sources(power=True, heating_binary=True),
        t_avg=t_avg,
        t_ch=t_ch,
        **{"volume": 285.0, "outside_heat": True, **overrides},
    )
    model.on_heating(T0, False)
    return model


def test_power_before_a_run_start_is_heat_outside_a_run() -> None:
    """1500 W reported at 06:00 and nothing more, the binary sensor on at 07:00: T_avg rises 4.53 K."""
    model = _power_model()
    model.on_power(T0, 1500.0)
    model.on_heating(T0 + HOUR, True)
    assert model.t_avg == pytest.approx(45.0 + 1500 / (1.163 * 285))
    assert model.t_avg == pytest.approx(49.53, abs=0.01)
    assert model.interval_sums.heat == pytest.approx(4.53, abs=0.01)


def test_power_heat_outside_a_run_is_credited_before_the_sensor_raise() -> None:
    """The tank sensor raises T_avg without counting the power heat that came already."""
    model = _power_model(t_avg=45.0, t_ch=50.0)
    model.on_power(T0, 1500.0)
    model.on_tank_sensor(T0 + 40 * MINUTE, 53.0)
    # 40 minutes of 1500 W are 1000 Wh, 3.02 K: the whole 3 K step was counted already.
    assert model.t_ch == 53.0
    assert model.t_avg == pytest.approx(45.0 + 1000 / (1.163 * 285))
    model.on_power(T0 + HOUR, 1500.0)
    assert model.t_avg == pytest.approx(45.0 + 1500 / (1.163 * 285))


def _power_run(model: TankModel, minutes: int) -> datetime:
    """Run the binary sensor for `minutes` at 3000 W and return the run end."""
    start = T0 + MINUTE
    model.on_power(start, 3000.0)
    model.on_heating(start, True)
    end = start + minutes * MINUTE
    model.on_power(end, 3000.0)
    model.on_heating(end, False)
    return end


def test_power_lag_after_a_charged_run() -> None:
    """3000 W reported 5 minutes after a charged run is the run's tail: the closure only."""
    model = _power_model()
    model.on_tank_sensor(T0, 55.0)
    end = _power_run(model, 20)
    t_avg = model.t_avg
    events = model.on_power(end + 5 * MINUTE, 3000.0)
    (late,) = [e for e in events if e.kind == EventKind.HEAT]
    assert late.change == {
        "counter_lag_kwh": pytest.approx(0.25),
        "run_end": end.isoformat(),
    }
    assert model.t_avg == t_avg
    assert model.interval_sums.heat == 0.0


def test_power_lag_after_a_short_run() -> None:
    """After a short run the tail raises T_avg as run heat: 250 Wh is 0.75 K."""
    model = _power_model()
    end = _power_run(model, 5)
    t_avg = model.t_avg
    model.on_power(end + 5 * MINUTE, 3000.0)
    assert model.t_avg - t_avg == pytest.approx(250 / (1.163 * 285))
    assert model.interval_sums.heat == 0.0
    assert model.to_dict()["heat_uncredited"] == pytest.approx(
        model.t_avg - 45.0 - 0.0, abs=1e-6
    )


def test_power_past_the_lag_is_heat_outside_a_run() -> None:
    """A report 15 minutes after a charged run: 10 minutes of lag, 5 minutes of heat outside it."""
    model = _power_model()
    model.on_tank_sensor(T0, 55.0)
    end = _power_run(model, 20)
    t_avg = model.t_avg
    events = model.on_power(end + 15 * MINUTE, 3000.0)
    lag, outside = [e for e in events if e.kind == EventKind.HEAT]
    assert lag.change["counter_lag_kwh"] == pytest.approx(0.5)
    assert outside.change["energy_kwh"] == pytest.approx(0.25)
    assert model.t_avg - t_avg == pytest.approx(250 / (1.163 * 285))


def test_power_lag_counts_with_the_option_off() -> None:
    """The lag split does not depend on the option; only the part beyond the lag does."""
    # A short run: the tail raises T_avg as run heat (250 Wh is 0.75 K).
    short = _power_model(outside_heat=False)
    end = _power_run(short, 5)
    t_avg = short.t_avg
    short.on_power(end + 5 * MINUTE, 3000.0)
    assert short.t_avg - t_avg == pytest.approx(250 / (1.163 * 285))
    # A charged run: the tail reaches the closure only.
    charged = _power_model(outside_heat=False)
    charged.on_tank_sensor(T0, 55.0)
    end = _power_run(charged, 20)
    t_avg = charged.t_avg
    events = charged.on_power(end + 15 * MINUTE, 3000.0)
    (lag,) = [e for e in events if e.kind == EventKind.HEAT]
    assert lag.change["counter_lag_kwh"] == pytest.approx(0.5)
    assert charged.t_avg == t_avg
    # Power beyond the lag is still dropped.
    assert charged.interval_sums.heat == 0.0
    charged.on_power(end + HOUR, 3000.0)
    assert charged.t_avg == t_avg


def test_the_credit_covers_a_run_without_a_charged_temperature() -> None:
    """A run with no charged temperature keeps its heat in T_avg; the sensor raise does not add it again."""
    model = _outside_model(t_avg=45.0, t_ch=50.0)
    model.on_heating(T0 + MINUTE, True)
    model.on_energy(T0 + 10 * MINUTE, 100.0 + 3.0 * KWH_PER_K)
    events = model.on_heating(T0 + 31 * MINUTE, False)
    assert events[-1].kind == EventKind.CHARGE
    assert events[-1].change["charge_temperature"] is None
    assert model.t_avg == pytest.approx(48.0)
    assert model.to_dict()["heat_uncredited"] == pytest.approx(3.0)
    model.on_tank_sensor(T0 + 40 * MINUTE, 55.0)
    assert model.t_avg == pytest.approx(50.0)


def test_consecutive_heat_events_outside_a_run_merge() -> None:
    """Power outside a run logs one event for a stretch of inputs, so draws stay in the log."""
    model = _power_model()
    model.on_power(T0, 1500.0)
    for minute in range(1, 61):
        model.on_flow_return(T0 + minute * MINUTE, 45.0, 40.0)
    heat = [e for e in model.events if e.kind == EventKind.HEAT]
    assert len(heat) == 1
    assert heat[0].change["energy_kwh"] == pytest.approx(1.5)
    assert heat[0].change["t_avg_rise"] == pytest.approx(1500 / (1.163 * 285))
    assert heat[0].t_avg_before == 45.0
    assert heat[0].t_avg_after == pytest.approx(model.t_avg)
    # A draw in between keeps the next heat event apart.
    model.on_water_meter(T0 + 61 * MINUTE, 1000.0, "L")
    model.on_water_meter(T0 + 62 * MINUTE, 1010.0, "L")
    model.on_flow_return(T0 + 63 * MINUTE, 45.0, 40.0)
    assert len([e for e in model.events if e.kind == EventKind.HEAT]) == 2


# ----- humidity reports in the store ----------------------------------------------------------


def _reporting_model() -> TankModel:
    """A model with one humidity sensor that last reported 90 minutes before T0 + 1 h."""
    model = make_model(Sources(energy_counter=True, humidity_sensors=("bath",)))
    model.on_humidity(T0 + HOUR, "bath", 55.0, T0 - 30 * MINUTE)
    return model


def test_the_humidity_reports_survive_a_restore() -> None:
    """The last report and the unavailable flag are saved and restored."""
    model = _reporting_model()
    state = json.loads(json.dumps(model.to_dict()))
    assert state["humidity_reports"] == {
        "bath": {"last_report": (T0 - 30 * MINUTE).isoformat(), "unavailable": False}
    }
    restored = TankModel.from_dict(model.options, model.sources, state)
    assert restored.to_dict() == model.to_dict()
    # Silent 2 hours after that report, not 2 hours after the restore.
    assert not restored.humidity_silent("bath", T0 + 90 * MINUTE - SECOND)
    assert restored.humidity_silent("bath", T0 + 90 * MINUTE)
    model.on_humidity(T0 + 2 * HOUR, "bath", None)
    saved = json.loads(json.dumps(model.to_dict()))
    assert saved["humidity_reports"]["bath"]["unavailable"] is True
    again = TankModel.from_dict(model.options, model.sources, saved)
    assert again.humidity_degraded(T0 + 2 * HOUR)


def test_a_state_saved_before_the_humidity_silence_loads() -> None:
    """A stored state without `humidity_reports` loads: the sensor counts from the restored start."""
    model = _reporting_model()
    state = json.loads(json.dumps(model.to_dict()))
    del state["humidity_reports"]
    old = TankModel.from_dict(model.options, model.sources, state)
    assert old.humidity_status(T0 + HOUR)["bath"]["last_report"] is None
    assert not old.humidity_silent("bath", T0 + HOUR)
    assert old.humidity_silent("bath", T0 + HOUR + 2 * HOUR)


def test_the_reports_of_a_sensor_that_is_no_longer_configured_are_dropped() -> None:
    """A stored report of a removed sensor is ignored, and a new sensor starts without one."""
    model = _reporting_model()
    state = json.loads(json.dumps(model.to_dict()))
    other = Sources(energy_counter=True, humidity_sensors=("hall",))
    restored = TankModel.from_dict(model.options, other, state)
    assert set(restored.to_dict()["humidity_reports"]) == {"hall"}
    assert restored.to_dict()["humidity_reports"]["hall"]["last_report"] is None


def test_a_state_with_humidity_reports_loads_in_the_previous_release(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A rollback: the previous release restores a state saved with the humidity reports."""
    previous = _previous_release_model(monkeypatch)
    model = _reporting_model()
    model.on_water_meter(T0 + 2 * HOUR, 1000.0, "L")
    state = json.loads(json.dumps(model.to_dict()))
    assert "humidity_reports" in state
    old = previous.from_dict(model.options, model.sources, state)
    assert old.t_avg == pytest.approx(model.t_avg)
    assert old.t_ch == pytest.approx(model.t_ch)
    assert old.to_dict()["humidity_reports"] == state["humidity_reports"]


# ----- heat below the hot layer ---------------------------------------------------------------


def _sensor_bound(events: list) -> dict:
    """Return the change of the one sensor-bound event in `events`."""
    (event,) = [e for e in events if e.kind == EventKind.SENSOR_BOUND]
    return event.change


def test_cold_fraction_with_heat_below_the_hot_layer() -> None:
    """T_ch 57 C, T_avg 50 C, L 3 K, T_cold 14 C: T_hot 47 C and the cold fraction 10 / 43 = 0.233."""
    model = make_model(t_avg=50.0, t_ch=57.0, volume=285.0)
    model.heat_below = 3.0
    assert model.t_hot == pytest.approx(47.0)
    assert model.cold_fraction == pytest.approx(10 / 43)
    assert model.cold_fraction == pytest.approx(0.233, abs=0.0005)
    assert model.tank_litres_exact == pytest.approx(
        285 * (model.options.usable_fraction - 10 / 43)
    )


def test_draw_takes_the_heat_below_an_empty_hot_layer() -> None:
    """T_avg 20 C, L 5 K, T_ch 50 C: a draw of 2 K gives T_avg 18 C and L 4 K, as L <= T_avg - T_cold."""
    model = make_model(t_avg=20.0, t_ch=50.0, volume=285.0)
    model.heat_below = 5.0
    start_shower(model, T0)
    lift = model.options.mix_temperature - 14.0
    model.on_water_meter(T0 + MINUTE, 1000.0 + 2.0 * 285 / lift, "L")
    assert model.t_avg == pytest.approx(18.0)
    assert model.heat_below == pytest.approx(4.0)


def test_a_draw_leaves_the_heat_below_the_hot_layer_while_it_fits() -> None:
    """Water leaves from the top: T_avg drops by the draw and L stays, while L fits under T_avg."""
    model = make_model(t_avg=45.0, t_ch=55.0, volume=285.0)
    model.heat_below = 3.0
    start_shower(model, T0)
    model.on_water_meter(T0 + MINUTE, 1010.0, "L")
    lift = model.options.mix_temperature - 14.0
    assert model.t_avg == pytest.approx(45.0 - 10 * lift / 285)
    assert model.heat_below == 3.0


def test_the_heat_below_the_hot_layer_is_bounded() -> None:
    """L is at least 0 and at most T_avg - T_cold, also when T_avg is at T_ch."""
    model = make_model(t_avg=20.0, t_ch=50.0)
    model.heat_below = 9.0
    model.set_options(make_options())
    assert model.heat_below == pytest.approx(6.0)
    model.heat_below = -1.0
    model.set_options(make_options())
    assert model.heat_below == 0.0
    full = make_model(t_avg=50.0, t_ch=50.0)
    full.heat_below = 4.0
    full.set_options(make_options())
    assert full.heat_below == 4.0
    full.heat_below = 40.0
    full.set_options(make_options())
    assert full.heat_below == pytest.approx(36.0)


def test_the_heat_below_the_hot_layer_is_stored() -> None:
    """L is saved as `heat_below_hot_layer`; a store without the key loads with L = 0."""
    model = _outside_model()
    model.on_energy(T0 + 5 * MINUTE, 101.0)
    state = json.loads(json.dumps(model.to_dict()))
    assert state["heat_below_hot_layer"] == pytest.approx(1000 / (1.163 * 285))
    restored = TankModel.from_dict(model.options, model.sources, state)
    assert restored.heat_below == pytest.approx(model.heat_below)
    assert restored.to_dict() == model.to_dict()
    del state["heat_below_hot_layer"]
    older = TankModel.from_dict(model.options, model.sources, state)
    assert older.heat_below == 0.0
    assert older.t_avg == pytest.approx(model.t_avg)


def test_a_state_with_heat_below_the_hot_layer_loads_in_the_previous_release(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A rollback: v0.2.0 ignores the new key and keeps the energy in T_avg."""
    previous = _previous_release_model(monkeypatch)
    model = _outside_model()
    model.on_energy(T0 + 5 * MINUTE, 101.0)
    state = json.loads(json.dumps(model.to_dict()))
    assert state["heat_below_hot_layer"] > 0
    old = previous.from_dict(model.options, model.sources, state)
    assert old.t_avg == pytest.approx(model.t_avg)
    assert old.t_ch == pytest.approx(model.t_ch)
    assert "heat_below_hot_layer" not in old.to_dict()


def test_heat_recovery_while_the_heat_pump_heats_the_house() -> None:
    """T_avg 40 C, L 2 K and 0.5 kWh over an hour: T_avg 41.5 C, L 3.5 K, T_hot stays 38 C."""
    model = _outside_model(t_avg=40.0, t_ch=55.0)
    model.heat_below = 2.0
    model.on_energy(T0 + HOUR, 100.5)
    assert model.t_avg == pytest.approx(40.0 + 500 / (1.163 * 285))
    assert model.t_avg == pytest.approx(41.5, abs=0.01)
    assert model.heat_below == pytest.approx(3.5, abs=0.01)
    assert model.t_hot == pytest.approx(38.0)
    assert model.t_ch == 55.0


@pytest.mark.parametrize("sensor", [None, 53.5, 55.0])
def test_heat_outside_a_run_that_reaches_the_charged_temperature_clears_l(
    sensor: float | None,
) -> None:
    """T_avg 54.0 C, T_ch 55.0 C, L 0 K and 1.0 kWh: T_avg and T_ch 57.0 C and L 0 K.

    The same with no tank sensor reading as with one of at least T_ch - 1.5 K.
    """
    model = _outside_model(t_avg=54.0, t_ch=55.0)
    if sensor is not None:
        model.on_tank_sensor(T0, sensor)
    (event,) = model.on_energy(T0 + 5 * MINUTE, 101.0)
    assert model.t_avg == pytest.approx(57.0, abs=0.02)
    assert model.t_ch == pytest.approx(model.t_avg)
    assert model.heat_below == 0.0
    assert event.change["t_avg_rise"] == pytest.approx(3.02, abs=0.01)
    # 1.0 K fills the tank up to T_ch, below the hot layer; the 2.02 K beyond moves it out again.
    assert event.change["below_hot_layer"] == pytest.approx(1.0)
    assert event.change["released"] == pytest.approx(1.0)
    assert event.change["dropped"] == 0.0


def _low_sensor_model() -> TankModel:
    """T_avg 54.0 C, T_ch 55.0 C and L 14.0 K on 285 L, and the tank sensor reads 50.0 C."""
    model = _outside_model(t_avg=54.0, t_ch=55.0)
    model.heat_below = 14.0
    assert model.on_tank_sensor(T0, 50.0) == []
    return model


def _check_heat_dropped(model: TankModel, event: ModelEvent) -> None:
    """1.0 kWh on `_low_sensor_model`: T_avg 55.0 C, L 15.0 K, 2.02 of the 3.02 K dropped."""
    rise = 1000 / (1.163 * 285)
    assert rise == pytest.approx(3.02, abs=0.005)
    assert model.t_avg == 55.0
    assert model.t_ch == 55.0
    assert model.heat_below == pytest.approx(15.0)
    assert model.t_hot == pytest.approx(40.0)
    assert event.change["dropped"] == pytest.approx(2.02, abs=0.005)
    assert event.change["t_avg_rise"] == pytest.approx(1.0)
    assert event.change["below_hot_layer"] == pytest.approx(1.0)
    assert event.change["released"] == 0.0
    assert event.change["energy_kwh"] == pytest.approx(1.0)
    # The plain balance and the heat of the closure count the whole rise.
    assert model.interval_sums.heat == pytest.approx(rise)
    state = model.to_dict()
    assert state["bal_avg"] == state["bal_ch"] == pytest.approx(54.0 + rise)


def test_heat_outside_a_run_reaches_the_charged_temperature_while_the_sensor_reads_lower() -> (
    None
):
    """Sensor 50.0 C and 1.0 kWh: T_avg 55.0 C, T_ch 55.0 C, L 15.0 K, 2.02 K dropped."""
    model = _low_sensor_model()
    (event,) = model.on_energy(T0 + 5 * MINUTE, 101.0)
    _check_heat_dropped(model, event)


def test_sensor_drops_out_while_it_reads_lower() -> None:
    """The sensor is unavailable after its 50.0 C: the same result, its last reading counts."""
    model = _low_sensor_model()
    model.on_tank_sensor(T0 + MINUTE, None)
    (event,) = model.on_energy(T0 + 5 * MINUTE, 101.0)
    _check_heat_dropped(model, event)


def test_the_last_reading_survives_a_restart_during_a_dropout(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A state saved while the sensor is unavailable keeps its last reading, and loads in v0.2.0."""
    model = _low_sensor_model()
    model.on_tank_sensor(T0 + MINUTE, None)
    state = json.loads(json.dumps(model.to_dict()))
    assert state["tank_sensor"] is None
    assert state["last_tank_reading"] == 50.0
    restored = TankModel.from_dict(model.options, model.sources, state)
    assert restored.to_dict() == model.to_dict()
    (event,) = restored.on_energy(T0 + 5 * MINUTE, 101.0)
    _check_heat_dropped(restored, event)
    old = _previous_release_model(monkeypatch).from_dict(
        model.options, model.sources, state
    )
    assert (old.t_avg, old.t_ch) == (54.0, 55.0)
    assert "last_tank_reading" not in old.to_dict()


def test_a_state_saved_before_the_last_reading_uses_the_stored_sensor() -> None:
    """A store without `last_tank_reading` takes the stored tank sensor reading as the last one."""
    model = _low_sensor_model()
    state = json.loads(json.dumps(model.to_dict()))
    del state["last_tank_reading"]
    restored = TankModel.from_dict(model.options, model.sources, state)
    restored.on_tank_sensor(T0 + MINUTE, None)
    (event,) = restored.on_energy(T0 + 5 * MINUTE, 101.0)
    _check_heat_dropped(restored, event)


def test_a_manual_state_forgets_the_reading_of_an_absent_sensor() -> None:
    """After set_tank_state an unavailable sensor's old reading holds no heat back."""
    model = _low_sensor_model()
    model.on_tank_sensor(T0 + MINUTE, None)
    model.set_state(T0 + 2 * MINUTE, t_avg=54.0, t_ch=55.0)
    (event,) = model.on_energy(T0 + 5 * MINUTE, 101.0)
    assert model.t_ch == pytest.approx(54.0 + 1000 / (1.163 * 285))
    assert model.heat_below == 0.0
    assert event.change["dropped"] == 0.0


def test_a_press_keeps_the_reading_of_an_absent_sensor() -> None:
    """The press and its undo keep L, so they keep the reading that holds the heat back."""
    model = _low_sensor_model()
    model.on_tank_sensor(T0 + MINUTE, None)
    model.set_state(T0 + 2 * MINUTE, t_avg=54.0, keep_heat_below=True)
    (event,) = model.on_energy(T0 + 5 * MINUTE, 101.0)
    _check_heat_dropped(model, event)


def _charged_low_sensor_model(sensor_stays: bool) -> TankModel:
    """A run charged the tank to 55 C from flow and return while the sensor read 50 C."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True, flow_return=True),
        t_avg=45.0,
        t_ch=55.0,
        volume=285.0,
        outside_heat=True,
    )
    model.on_energy(T0, 100.0)
    model.on_tank_sensor(T0, 50.0)
    model.on_heating(T0, True)
    model.on_flow_return(T0 + 19 * MINUTE, 57.0, 53.0)
    if not sensor_stays:
        model.on_tank_sensor(T0 + 19 * MINUTE, None)
    model.on_heating(T0 + 20 * MINUTE, False)
    assert model.t_avg == model.t_ch == 55.0
    return model


def test_a_charge_forgets_the_reading_of_an_absent_sensor() -> None:
    """A sensor that stays away holds the heat back for one interval at most."""
    model = _charged_low_sensor_model(sensor_stays=False)
    (event,) = model.on_energy(T0 + HOUR, 101.0)
    assert event.change["dropped"] == 0.0
    assert model.t_ch == pytest.approx(55.0 + 1000 / (1.163 * 285))
    assert model.heat_below == 0.0


def test_a_reading_still_in_force_after_a_charge_counts() -> None:
    """A sensor that still reads 50.0 C after a charge to 55 C holds the heat back."""
    model = _charged_low_sensor_model(sensor_stays=True)
    (event,) = model.on_energy(T0 + HOUR, 101.0)
    assert event.change["dropped"] == pytest.approx(1000 / (1.163 * 285))
    assert (model.t_avg, model.t_ch, model.heat_below) == (55.0, 55.0, 0.0)


def test_merged_heat_events_add_up_what_was_dropped() -> None:
    """1500 W for 40 minutes on a full tank whose sensor reads 45 C: one event, 3.02 K dropped."""
    model = _power_model(t_avg=55.0, t_ch=55.0)
    model.on_tank_sensor(T0, 45.0)
    model.on_power(T0, 1500.0)
    model.on_power(T0 + 20 * MINUTE, 1500.0)
    model.on_power(T0 + 40 * MINUTE, 1500.0)
    (heat,) = [e for e in model.events if e.kind == EventKind.HEAT]
    assert heat.change["dropped"] == pytest.approx(1000 / (1.163 * 285))
    assert heat.change["t_avg_rise"] == 0.0
    assert model.t_ch == 55.0


def test_run_heat_that_reaches_the_charged_temperature_clears_l() -> None:
    """Heat of a run past T_ch clears L, whatever the sensor reads; start-up energy does not."""
    model = _low_sensor_model()
    model.set_options(replace(model.options, startup_energy=0.5))
    model.on_heating(T0 + MINUTE, True)
    model.on_energy(T0 + 2 * MINUTE, 100.5)
    assert model.heat_below == 14.0
    model.on_energy(T0 + 3 * MINUTE, 101.5)
    assert model.t_avg == model.t_ch == pytest.approx(54.0 + 1000 / (1.163 * 285))
    assert model.heat_below == 0.0


def test_the_sensor_of_a_heating_tank_clears_l_at_the_charged_temperature() -> None:
    """Without a heat input, T_avg and T_ch rise to the sensor, and then all of it is hot water."""
    model = make_model(Sources(heating_binary=True), t_avg=45.0, t_ch=55.0)
    model.heat_below = 4.0
    model.on_heating(T0, True)
    model.on_tank_sensor(T0 + MINUTE, 50.0)
    assert (model.t_avg, model.heat_below) == (50.0, 4.0)
    model.on_tank_sensor(T0 + 2 * MINUTE, 56.0)
    assert (model.t_avg, model.t_ch, model.heat_below) == (56.0, 56.0, 0.0)


def test_heat_beyond_the_charged_temperature_moves_as_much_out_of_l() -> None:
    """L 2 K and 6.03 K of heat with 5 K of room: L 7 K at T_ch, and 1.03 K beyond it moves 1.03 K."""
    model = _outside_model(t_avg=50.0, t_ch=55.0)
    model.heat_below = 2.0
    (event,) = model.on_energy(T0 + 5 * MINUTE, 102.0)
    beyond = 2000 / (1.163 * 285) - 5.0
    assert model.t_avg == model.t_ch == pytest.approx(55.0 + beyond)
    assert model.heat_below == pytest.approx(7.0 - beyond)
    assert event.change["below_hot_layer"] == pytest.approx(5.0)
    assert event.change["released"] == pytest.approx(beyond)
    assert event.change["dropped"] == 0.0


def test_small_heat_step_on_a_full_tank_with_heat_below_the_hot_layer() -> None:
    """Sensor 53.5 C, T_avg and T_ch 55.0 C, L 15.0 K and 0.01 kWh: both 55.03 C and L 14.97 K."""
    model = _outside_model(t_avg=55.0, t_ch=55.0, sensor_height=0.58)
    model.heat_below = 15.0
    assert model.on_tank_sensor(T0, 53.5) == []
    litres = model.tank_litres_exact
    (event,) = model.on_energy(T0 + 5 * MINUTE, 100.01)
    rise = 10 / (1.163 * 285)
    assert model.t_avg == model.t_ch == pytest.approx(55.0 + rise)
    assert model.t_avg == pytest.approx(55.03, abs=0.001)
    assert model.heat_below == pytest.approx(15.0 - rise)
    assert model.heat_below == pytest.approx(14.97, abs=0.001)
    assert event.change["released"] == pytest.approx(rise)
    assert event.change["dropped"] == 0.0
    assert model.tank_litres_exact == pytest.approx(litres, abs=1.0)


def test_a_sensor_at_the_edge_of_the_tolerance_moves_the_litres_in_small_steps() -> (
    None
):
    """Sensor between 53.4 and 53.5 C at T_ch 55 C, 0.01 kWh each time: under 5 L per step."""
    model = _outside_model(
        t_avg=55.0, t_ch=55.0, sensor_height=0.58, loss_coefficient=0.004
    )
    model.heat_below = 15.0
    model.on_tank_sensor(T0, 53.4)
    moved = [0.0]
    for step in range(1, 60):
        at = T0 + 5 * step * MINUTE
        before = model.tank_litres_exact
        model.on_tank_sensor(at, 53.5 if step % 2 else 53.4)
        between = model.tank_litres_exact
        model.on_energy(at + MINUTE, 100.0 + 0.01 * step)
        moved += [abs(between - before), abs(model.tank_litres_exact - between)]
    assert max(moved) < 5.0
    assert model.outputs.percent_charged < 100


def test_counter_lag_after_a_run_leaves_t_avg_and_l() -> None:
    """The counter lag of a charged run changes neither T_avg nor L."""
    model = _outside_model()
    model.on_tank_sensor(T0, 55.0)
    model.on_heating(T0 + MINUTE, True)
    end = T0 + 31 * MINUTE
    model.on_heating(end, False)
    state = (model.t_avg, model.heat_below)
    model.on_energy(end + 4 * MINUTE, 100.2)
    assert (model.t_avg, model.heat_below) == state
    assert model.heat_below == 0.0


def test_power_outside_a_run_goes_below_the_hot_layer() -> None:
    """1500 W for 40 minutes: 1000 Wh raise T_avg and L by 3.02 K, and the events merge their L."""
    model = _power_model()
    model.on_power(T0, 1500.0)
    model.on_power(T0 + 20 * MINUTE, 1500.0)
    model.on_power(T0 + 40 * MINUTE, 1500.0)
    rise = 1000 / (1.163 * 285)
    assert model.t_avg == pytest.approx(45.0 + rise)
    assert model.heat_below == pytest.approx(rise)
    assert model.to_dict()["heat_uncredited"] == 0.0
    heat = [e for e in model.events if e.kind == EventKind.HEAT]
    assert len(heat) == 1
    assert heat[0].change["below_hot_layer"] == pytest.approx(rise)
    assert heat[0].change["released"] == 0.0


def test_power_that_reaches_the_charged_temperature_clears_l() -> None:
    """1500 W for an hour on T_avg 54.0 C, T_ch 55.0 C: both 58.5 C and L 0 K."""
    model = _power_model(t_avg=54.0, t_ch=55.0)
    model.on_power(T0, 1500.0)
    model.on_power(T0 + HOUR, 1500.0)
    assert model.t_avg == pytest.approx(54.0 + 1500 / (1.163 * 285))
    assert model.t_ch == pytest.approx(model.t_avg)
    assert model.heat_below == 0.0
    heat = [e for e in model.events if e.kind == EventKind.HEAT]
    # Only the 1.0 K up to T_ch went below the hot layer.
    assert heat[-1].change["released"] == pytest.approx(1.0)


def test_power_with_the_option_off_keeps_l() -> None:
    """Power outside a run is dropped with the option off, and L stays."""
    model = _power_model(outside_heat=False)
    model.heat_below = 2.0
    model.on_power(T0, 1500.0)
    model.on_power(T0 + HOUR, 1500.0)
    assert (model.t_avg, model.heat_below) == (45.0, 2.0)


def test_a_run_that_ends_below_the_setpoint_clears_l() -> None:
    """Flow and return mean 50.3 C at the end: T_avg and T_ch 50.3 C, L 0 K and the cold fraction 0."""
    model = make_model(
        Sources(heating_binary=True, flow_return=True), t_avg=45.0, t_ch=55.0
    )
    model.heat_below = 4.0
    model.on_heating(T0, True)
    model.on_flow_return(T0 + 19 * MINUTE, 52.2, 48.4)
    model.on_heating(T0 + 20 * MINUTE, False)
    assert model.t_avg == pytest.approx(50.3)
    assert model.t_ch == pytest.approx(50.3)
    assert model.heat_below == 0.0
    assert model.cold_fraction == 0.0


def test_charged_temperature_unavailable_keeps_l() -> None:
    """With no charged temperature, T_avg, T_ch and L keep their modelled values."""
    model = make_model(
        Sources(heating_binary=True, flow_return=True), t_avg=45.0, t_ch=50.0
    )
    model.heat_below = 2.0
    model.on_heating(T0, True)
    model.on_flow_return(T0 + MINUTE, None, None)
    model.on_tank_sensor(T0 + MINUTE, None)
    model.on_heating(T0 + 20 * MINUTE, False)
    assert (model.t_avg, model.t_ch, model.heat_below) == (45.0, 50.0, 2.0)


def test_loss_of_the_heat_below_the_hot_layer() -> None:
    """L of 5 K at k 0.004 per hour drops by 0.004 * 5 = 0.02 K in one hour."""
    model = make_model(t_avg=50.0, t_ch=57.0, loss_coefficient=0.004)
    model.heat_below = 5.0
    model.tick(T0 + HOUR)
    assert model.heat_below == pytest.approx(5.0 - 0.02)


def test_heat_below_the_hot_layer_on_a_full_tank_is_stored(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """L above 0 at T_avg = T_ch survives a restore, and v0.2.0 loads the state without it."""
    model = _low_sensor_model()
    model.on_energy(T0 + 5 * MINUTE, 101.0)
    assert model.t_avg == model.t_ch
    state = json.loads(json.dumps(model.to_dict()))
    assert state["heat_below_hot_layer"] == pytest.approx(15.0)
    restored = TankModel.from_dict(model.options, model.sources, state)
    assert restored.heat_below == pytest.approx(15.0)
    assert restored.to_dict() == model.to_dict()
    old = _previous_release_model(monkeypatch).from_dict(
        model.options, model.sources, state
    )
    assert (old.t_avg, old.t_ch) == (55.0, 55.0)
    assert "heat_below_hot_layer" not in old.to_dict()


def test_the_loss_of_a_full_tank_keeps_the_heat_below_the_hot_layer() -> None:
    """At T_avg = T_ch the loss step cools L by its share and does not clear it."""
    model = make_model(t_avg=55.0, t_ch=55.0, loss_coefficient=0.004)
    model.heat_below = 5.0
    model.tick(T0 + HOUR)
    assert model.t_avg == model.t_ch < 55.0
    assert model.heat_below == pytest.approx(5.0 - 0.02)


def test_a_press_and_its_undo_restore_the_heat_below_a_full_tank() -> None:
    """T_avg = T_ch 55 C with L 15 K: a press of 10 K and its undo give the same state back."""
    model = make_model(t_avg=55.0, t_ch=55.0)
    model.heat_below = 15.0
    model.set_state(T0 + MINUTE, t_avg=45.0, keep_heat_below=True)
    assert (model.t_avg, model.heat_below) == (45.0, 15.0)
    model.set_state(T0 + 2 * MINUTE, t_avg=55.0, keep_heat_below=True)
    assert (model.t_avg, model.t_ch, model.heat_below) == (55.0, 55.0, 15.0)


def test_sensor_confirms_heat_below_the_hot_layer_as_hot_water() -> None:
    """T_avg 42 C, L 4 K, sensor at T_ch: L 0 K and T_avg 43.0 C, 4 K of the 5.0 K rise from L."""
    model = make_model(t_avg=42.0, t_ch=57.0, volume=285.0)
    model.heat_below = 4.0
    change = _sensor_bound(model.on_tank_sensor(T0, 57.0))
    assert model.heat_below == 0.0
    assert model.t_avg == pytest.approx(57 - 0.325 * 43)
    assert model.t_avg == pytest.approx(43.0, abs=0.03)
    assert change["from_below"] == pytest.approx(4.0)
    assert "lower_bound" in change["rules"]


def test_the_lower_bound_takes_only_what_it_needs_from_l() -> None:
    """T_avg 44 C and L 2 K: T_hot 42 C rises 1.025 K to the floor from L, and T_avg stays."""
    model = make_model(t_avg=44.0, t_ch=57.0)
    model.heat_below = 2.0
    change = _sensor_bound(model.on_tank_sensor(T0, 57.0))
    assert model.t_avg == 44.0
    assert model.heat_below == pytest.approx(2.0 - (57 - 0.325 * 43 - 42.0))
    assert change["from_below"] == pytest.approx(57 - 0.325 * 43 - 42.0)


def test_the_raise_rule_takes_from_l_then_from_the_credit_then_new_heat() -> None:
    """Step 5 K with L 1 K and 2 K of credit from a short run: L 0 K, T_avg + 2 K."""
    model = _short_run_model(sensor_height=0.9)
    model.on_energy(T0, 100.0)
    model.on_heating(T0, True)
    model.on_energy(T0 + 3 * MINUTE, 100.5 + 2.0 * KWH_PER_K)
    model.on_heating(T0 + 6 * MINUTE, False)
    assert model.t_avg == pytest.approx(42.0)
    model.heat_below = 1.0
    change = _sensor_bound(model.on_tank_sensor(T0 + 10 * MINUTE, 60.0))
    assert model.t_ch == 60.0
    assert model.heat_below == 0.0
    # 5 K step: 1 K from L, 2 K credited, 2 K new heat.
    assert model.t_avg == pytest.approx(44.0)
    assert change["from_below"] == pytest.approx(1.0)


def test_the_caps_act_on_the_hot_layer() -> None:
    """The thermocline cap 39.1 C binds T_hot, not T_avg: T_avg 44 C with L 2 K falls 2.9 K to 41.1 C."""
    model, at = _drawn_model(60.0, 44.0)
    model.heat_below = 2.0
    model.on_tank_sensor(at, 40.0)
    cap = 57 - (0.675 - (40 - 14) / 43 * 0.35) * 43 + 2
    assert model.t_hot == pytest.approx(cap)
    assert model.t_avg == pytest.approx(cap + 2.0)
    assert model.heat_below == pytest.approx(2.0)
    # T_hot 39 C is under that cap already: nothing changes.
    low, at = _drawn_model(60.0, 41.0)
    low.heat_below = 2.0
    low.on_tank_sensor(at, 40.0)
    assert low.t_avg == 41.0


def test_loss_keeps_l_within_its_bounds() -> None:
    """After the loss step itself, L is at most T_avg - T_cold."""
    model = make_model(t_avg=15.0, t_ch=57.0, loss_coefficient=0.004)
    model.heat_below = 1.0
    model.t_avg = 14.5
    # The loss step itself, not a tick: a tick clamps again in `_refresh_cold`.
    model._step_loss(T0 + HOUR)  # noqa: SLF001
    assert model.heat_below <= model.t_avg - model.t_cold


def test_set_the_average_with_heat_below_the_hot_layer() -> None:
    """L 3 K, T_ch 55 C and the action with a tank average of 30 C: T_avg 30 C, T_ch 55 C, L 0 K."""
    model = make_model(t_avg=50.0, t_ch=55.0)
    model.heat_below = 3.0
    model.set_state(T0 + MINUTE, t_avg=30.0)
    assert (model.t_avg, model.t_ch, model.heat_below) == (30.0, 55.0, 0.0)


# ----- cap steps: the split and the band ------------------------------------------------------


def test_sensor_falls_with_no_water_drawn() -> None:
    """No water in 30 minutes: T_avg stays 41 C, L becomes 1.9 K, the event records 0 K removed, 1.9 K mixed."""
    model = make_model(t_avg=41.0, t_ch=57.0, volume=285.0)
    change = _sensor_bound(model.on_tank_sensor(T0, 40.0))
    assert model.t_avg == 41.0
    assert model.heat_below == pytest.approx(1.9, abs=0.05)
    assert model.t_hot == pytest.approx(39.1, abs=0.05)
    assert change["removed"] == pytest.approx(0.0)
    assert change["mixed"] == pytest.approx(1.9, abs=0.05)
    assert "thermocline_cap" in change["rules"]


def test_small_draw_before_the_sensor_falls() -> None:
    """12 L of other draws (share 0.2) give D 1.45 K: T_avg 41 - 1.45 = 39.6 C, L 0.5 K, T_hot 39.1 C."""
    model, at = _drawn_model(12.0, 41.0)
    change = _sensor_bound(model.on_tank_sensor(at, 40.0))
    d = 12 * 0.8 * 43 / 285
    assert d == pytest.approx(1.45, abs=0.005)
    assert model.t_avg == pytest.approx(41 - d)
    assert model.t_avg == pytest.approx(39.6, abs=0.05)
    assert model.heat_below == pytest.approx(0.5, abs=0.05)
    assert model.t_hot == pytest.approx(39.1, abs=0.05)
    assert change["removed"] == pytest.approx(d)
    assert change["mixed"] == pytest.approx(1.9 - d, abs=0.05)


def test_capacity_used_by_an_earlier_step() -> None:
    """The scenario numbers: a 1 K step after the 0.5 K one leaves T_avg 39.6 C and L at 1.5 K."""
    model, at = _drawn_model(12.0, 41.0)
    model.on_tank_sensor(at, 40.0)
    t_avg, hot = model.t_avg, model.t_hot
    # A sensor reading with a linear cap 1 K under the current T_hot. For T_ch 57 C, T_cold
    # 14 C, h 0.5, w 0.35 and margin 2 K the linear cap is 25.075 + 0.35 * T_sensor.
    target = hot - 1.0
    sensor = (target - 25.075) / 0.35
    change = _sensor_bound(model.on_tank_sensor(at + MINUTE, sensor))
    assert model.t_hot == pytest.approx(target, abs=1e-6)
    assert model.t_avg == pytest.approx(t_avg)
    assert model.heat_below == pytest.approx(1.5, abs=0.05)
    assert change["removed"] == pytest.approx(0.0)
    assert change["mixed"] == pytest.approx(1.0)


def test_draws_older_than_the_window_explain_nothing() -> None:
    """Water drawn 31 minutes before the step has left the list: all of the step goes to L."""
    model, at = _drawn_model(60.0, 41.0, minutes_ago=31.0)
    change = _sensor_bound(model.on_tank_sensor(at, 40.0))
    assert model.t_avg == 41.0
    assert change["removed"] == 0.0
    assert change["mixed"] == pytest.approx(1.9, abs=0.05)


def test_the_draw_capacity_is_used_up_oldest_first() -> None:
    """Two draws: a step takes the older one's capacity first, then the newer."""
    model = make_model(t_avg=50.0, t_ch=57.0, volume=285.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + MINUTE, 1010.0, "L")
    model.on_water_meter(T0 + 10 * MINUTE, 1020.0, "L")
    each = 10 * 0.8 * 43 / 285
    assert [c.left for c in model._draw_capacity] == [  # noqa: SLF001
        pytest.approx(each),
        pytest.approx(each),
    ]
    used = model._take_capacity(each * 1.5, cap_step=True)  # noqa: SLF001
    assert used == pytest.approx(each * 1.5)
    # The older draw has nothing left, but stays: it knows what the cap step took.
    assert [(c.left, c.taken) for c in model._draw_capacity] == [  # noqa: SLF001
        (pytest.approx(0.0), pytest.approx(each)),
        (pytest.approx(each * 0.5), pytest.approx(each * 0.5)),
    ]


def test_a_mixed_draw_leaves_the_capacity_above_the_mix_temperature() -> None:
    """10 L of mixed draw at T_mix 38 C take 10 * 24 / 285 K of the 10 * 43 / 285 K it could."""
    model = make_model(t_avg=57.0, t_ch=57.0, volume=285.0)
    start_shower(model, T0)
    model.on_water_meter(T0 + MINUTE, 1010.0, "L")
    assert [c.left for c in model._draw_capacity] == [  # noqa: SLF001
        pytest.approx(10 * (57 - 38) / 285)
    ]


def test_a_charge_clears_the_draw_capacity() -> None:
    """Water drawn before a charge explains nothing after it."""
    model, at = _drawn_model(60.0, 41.0)
    model.set_state(at, t_avg=41.0)
    change = _sensor_bound(model.on_tank_sensor(at + MINUTE, 40.0))
    assert change["removed"] == 0.0
    assert model.t_avg == 41.0


def test_sensor_just_past_the_tolerance() -> None:
    """Sensor 54.75 C: q 0.5, cap 57 - 0.5 * 12.8 = 50.6 C, T_avg 53 C stays and L becomes 2.4 K."""
    model = make_model(t_avg=53.0, t_ch=57.0, volume=285.0)
    model.on_tank_sensor(T0, 54.75)
    linear = 57 - (0.675 - (54.75 - 14) / 43 * 0.35) * 43 + 2
    assert linear == pytest.approx(44.2, abs=0.05)
    assert 57 - linear == pytest.approx(12.8, abs=0.05)
    assert model.t_hot == pytest.approx(57 - 0.5 * (57 - linear))
    assert model.t_hot == pytest.approx(50.6, abs=0.05)
    assert model.t_avg == 53.0
    assert model.heat_below == pytest.approx(2.4, abs=0.05)


def test_sensor_reading_one_step_lower() -> None:
    """After that cap the sensor at 54.65 C gives q 0.567 and a cap of 49.7 C, 0.9 K lower for 0.1 K."""
    model = make_model(t_avg=53.0, t_ch=57.0, volume=285.0)
    model.on_tank_sensor(T0, 54.75)
    first = model.t_hot
    model.on_tank_sensor(T0 + MINUTE, 54.65)
    linear = 57 - (0.675 - (54.65 - 14) / 43 * 0.35) * 43 + 2
    q = (55.5 - 54.65) / 1.5
    assert q == pytest.approx(0.567, abs=0.0005)
    assert model.t_hot == pytest.approx(57 - q * (57 - linear))
    assert model.t_hot == pytest.approx(49.7, abs=0.1)
    assert first - model.t_hot == pytest.approx(0.9, abs=0.1)


def test_sensor_inside_the_tolerance_band_start_does_not_cap() -> None:
    """At T_ch - tolerance the cap is T_ch and nothing binds: q is 0."""
    model = make_model(t_avg=53.0, t_ch=57.0, volume=285.0)
    assert model.on_tank_sensor(T0, 55.5) == []
    assert model.t_avg == 53.0
    assert model.heat_below == 0.0


def test_a_run_end_clears_the_draw_capacity() -> None:
    """Water drawn before a run explains nothing after the charge that ends it."""
    model = make_model(
        Sources(heating_binary=True, energy_counter=True),
        t_avg=50.0,
        t_ch=57.0,
        volume=285.0,
    )
    model.on_tank_sensor(T0, 55.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + MINUTE, 1020.0, "L")
    assert model._draw_capacity  # noqa: SLF001
    model.on_heating(T0 + 2 * MINUTE, True)
    model.on_heating(T0 + 20 * MINUTE, False)
    assert model.t_avg == model.t_ch == 55.0
    assert model._draw_capacity == []  # noqa: SLF001


def test_a_reclassified_draw_leaves_full_minus_mixed_capacity() -> None:
    """30 L of other draws that turn out to be a shower keep 30 * (57 - 38) / 281 K of capacity."""
    model = make_model(
        Sources(energy_counter=True, humidity_sensors=("bath",)), t_avg=57.0, t_ch=57.0
    )
    model.on_humidity(T0 - 10 * MINUTE, "bath", 50.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + 5 * SECOND, 1030.0, "L")
    assert sum(c.left for c in model._draw_capacity) == pytest.approx(  # noqa: SLF001
        30 * 0.8 * 43 / 281
    )
    model.on_humidity(T0 + 10 * SECOND, "bath", 70.0)
    assert model.shower_detected
    assert sum(c.left for c in model._draw_capacity) == pytest.approx(  # noqa: SLF001
        30 * 19 / 281
    )


def test_a_reclassify_takes_its_extra_drop_from_the_newest_draws_still_in_the_window() -> (
    None
):
    """The extra drop of 10 L reclassified comes off the newest entry, and expired entries are gone."""
    model = make_model(t_avg=57.0, t_ch=57.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + MINUTE, 1010.0, "L")
    model.on_water_meter(T0 + 2 * MINUTE, 1020.0, "L")
    each = 10 * 0.8 * 43 / 281
    extra = 10 * (24 - 0.2 * 43) / 281
    model._apply_reclassify(T0 + 3 * MINUTE, 10.0)  # noqa: SLF001
    assert [c.left for c in model._draw_capacity] == [  # noqa: SLF001
        pytest.approx(each),
        pytest.approx(each - extra),
    ]
    # A reclassify long after the window cannot take from entries that expired from it.
    model._apply_reclassify(T0 + 60 * MINUTE, 10.0)  # noqa: SLF001
    assert model._draw_capacity == []  # noqa: SLF001


def test_a_press_and_its_undo_keep_the_draw_capacity() -> None:
    """A state set that keeps L (the press and its undo) keeps the draw capacity; a manual set clears it."""
    model = make_model(t_avg=50.0, t_ch=57.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + MINUTE, 1020.0, "L")
    kept = [replace(c) for c in model._draw_capacity]  # noqa: SLF001
    assert kept
    model.set_state(T0 + 2 * MINUTE, t_avg=40.0, keep_heat_below=True)
    assert model._draw_capacity == kept  # noqa: SLF001
    model.set_state(T0 + 3 * MINUTE, t_avg=50.0, keep_heat_below=True)
    assert model._draw_capacity == kept  # noqa: SLF001
    model.set_state(T0 + 4 * MINUTE, t_avg=50.0)
    assert model._draw_capacity == []  # noqa: SLF001


def test_the_late_draw_replay_notes_the_capacity_again() -> None:
    """A run end found late charges the tank, and the replayed draws explain a later cap again."""
    model = make_model(
        Sources(energy_counter=True, humidity_sensors=("bath",)), t_avg=40.0, t_ch=40.0
    )
    model.on_tank_sensor(T0, 54.0)
    model.on_energy(T0, 100.0)
    model.on_energy(T0 + 10 * MINUTE, 101.0)
    model.on_energy(T0 + 19 * MINUTE, 101.5)
    model.on_energy(T0 + 25 * MINUTE, 102.0)
    model.on_energy(T0 + 30 * MINUTE, 103.0)
    model.on_water_meter(T0 + 35 * MINUTE, 1000.0, "L")
    for i, seconds in enumerate((0, 50, 100), start=1):
        model.on_water_meter(T0 + 38 * MINUTE + seconds * SECOND, 1000.0 + 10 * i, "L")
    model.tick(T0 + 40 * MINUTE)
    assert not model.heating
    assert [c.left for c in model._draw_capacity] == [  # noqa: SLF001
        pytest.approx(10 * 0.8 * (54 - 14) / 281)
    ] * 3


def test_a_tolerance_of_zero_has_the_full_cap_at_once() -> None:
    """With no tolerance the band has no width: q is 1 and the cap is the linear cap, 44.2 C."""
    model = make_model(t_avg=53.0, t_ch=57.0, volume=285.0, sensor_tolerance=0.0)
    model.on_tank_sensor(T0, 54.75)
    linear = 57 - (0.675 - (54.75 - 14) / 43 * 0.35) * 43 + 2
    assert model.t_hot == pytest.approx(linear)
    assert model.t_avg == 53.0


CAP_AT_40 = (
    57 - (0.675 - (40 - 14) / 43 * 0.35) * 43 + 2
)  # 39.1 C, the cap at a sensor of 40 C


def test_sensor_falls_after_heat_outside_a_run_filled_the_tank() -> None:
    """Heat filled the tank to 57 C and the sensor reads 40 C: T_avg 57 C, L 17.9 K, T_hot 39.1 C."""
    model = _outside_model(t_avg=56.0, t_ch=56.2)
    model.on_energy(T0 + 5 * MINUTE, 100.0 + 1.0 * KWH_PER_K)
    assert model.t_avg == model.t_ch == pytest.approx(57.0)
    assert model.heat_below == 0.0
    change = _sensor_bound(model.on_tank_sensor(T0 + HOUR, 40.0))
    assert model.t_avg == model.t_ch == pytest.approx(57.0)
    assert model.heat_below == pytest.approx(17.9, abs=0.05)
    assert model.t_hot == pytest.approx(CAP_AT_40)
    assert model.t_hot == pytest.approx(39.1, abs=0.05)
    assert change["removed"] == 0.0
    assert change["mixed"] == pytest.approx(17.9, abs=0.05)
    # The same reading again changes nothing, so it records nothing.
    assert model.tick(T0 + HOUR + 5 * MINUTE) == []


def test_sensor_falls_on_a_tank_that_was_just_charged() -> None:
    """No heat counted since the charge: T_avg stays 57 C, L 0 K, and no event is recorded."""
    model = _outside_model(t_avg=45.0, t_ch=57.0)
    model.on_energy(T0 + 5 * MINUTE, 101.0)
    model.set_state(T0 + 10 * MINUTE, t_avg=57.0, t_ch=57.0)
    assert model.on_tank_sensor(T0 + HOUR, 40.0) == []
    assert (model.t_avg, model.t_ch, model.heat_below) == (57.0, 57.0, 0.0)
    # Nor does the cap of a sensor at the cold temperature, or a later tick.
    assert model.on_tank_sensor(T0 + 2 * HOUR, 15.0) == []
    assert model.tick(T0 + 3 * HOUR) == []
    assert (model.t_avg, model.t_ch, model.heat_below) == (57.0, 57.0, 0.0)


def test_short_runs_fill_the_tank_while_the_sensor_reads_lower() -> None:
    """Three 12-minute runs of 1.4 kWh lift T_avg 46 C past T_ch 55 C; the sensor stays at 42 C.

    No heat outside a run is counted, but the short runs are heat since the charge: the next
    sensor update lowers T_hot to the cap, also after a restart.
    """
    model = _outside_model(
        t_avg=46.0, t_ch=55.0, sensor_height=0.58, loss_coefficient=0.004
    )
    model.heat_below = 11.3
    model.on_tank_sensor(T0, 42.0)
    for run in range(1, 4):
        at = T0 + 30 * run * MINUTE
        model.on_heating(at, True)
        model.on_energy(at + 10 * MINUTE, 100.0 + 1.4 * run)
        model.on_heating(at + 12 * MINUTE, False)
    assert model.interval_sums.heat == 0.0
    assert model.t_avg == model.t_ch > 55.0
    assert model.outputs.percent_charged == 100
    state = json.loads(json.dumps(model.to_dict()))
    restored = TankModel.from_dict(model.options, model.sources, state)
    for tank in (model, restored):
        change = _sensor_bound(tank.on_tank_sensor(at + 13 * MINUTE, 42.0))
        span = tank.t_ch - 14
        cap = tank.t_ch - (0.755 - (42 - 14) / span * 0.35) * span + 2
        assert tank.t_hot == pytest.approx(cap)
        assert change["removed"] == 0.0
        assert change["mixed"] == pytest.approx(tank.t_avg - cap)
        assert tank.outputs.percent_charged < 50
    # A manual state starts the interval again, so the tank is as just charged.
    model.set_state(at + 14 * MINUTE, t_avg=55.0, t_ch=55.0)
    events = model.on_tank_sensor(at + 15 * MINUTE, 42.0)
    assert [e.kind for e in events] == [EventKind.LOSS]
    assert model.outputs.percent_charged == 100


def test_a_draw_that_took_nothing_still_lets_the_cap_act_on_a_charged_tank() -> None:
    """At a hot share of 0, 60 L leave T_avg at T_ch, and their capacity explains a cap step."""
    model = make_model(t_avg=57.0, t_ch=57.0, volume=285.0, other_hot_share=0.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + MINUTE, 1060.0, "L")
    assert model.t_avg == 57.0
    change = _sensor_bound(model.on_tank_sensor(T0 + 2 * MINUTE, 40.0))
    assert change["removed"] == pytest.approx(60 * 43 / 285)
    assert model.t_hot == pytest.approx(CAP_AT_40)


@pytest.mark.parametrize("below", [1.1, 5.0, 8.0, 12.0])
def test_a_night_of_heat_recovery_never_shows_a_full_tank_against_the_sensor(
    below: float,
) -> None:
    """3.66 kWh in 12 hours while the sensor falls from 49.9 to 45.1 C, T_ch 50 C, 285 L.

    Once the sensor is 2 * tolerance below T_ch the tank does not read full, and the night ends
    near the 131 to 133 L of a model that does not count the heat as hot water.
    """
    model = _outside_model(
        t_avg=50.0 - below, t_ch=50.0, sensor_height=0.58, loss_coefficient=0.004
    )
    model.on_tank_sensor(T0, 49.9)
    low = 0
    for step in range(1, 145):
        at = T0 + 5 * step * MINUTE
        sensor = 49.9 - 4.8 * step / 144
        model.on_energy(at, 100.0 + 3.66 * step / 144)
        model.on_tank_sensor(at, sensor)
        model.tick(at)
        if sensor <= model.t_ch - 2 * model.options.sensor_tolerance:
            low += 1
            assert model.outputs.percent_charged < 100
            assert model.cold_fraction > 0.1
    assert low > 0
    assert model.outputs.tank_litres == pytest.approx(132, abs=2)
    # Learning is not changed: the closure's heat is all of the counted heat.
    assert model.interval_sums.heat == pytest.approx(3660 / (1.163 * 285))


# ----- reclassified draws after a cap step ----------------------------------------------------

EXTRA_32 = (
    32 * (24 - 0.2 * 43) / 285
)  # K that 32 L take more as mixed than as other draws


def _capped_draw_model(step: float) -> tuple[TankModel, float]:
    """32 L of other draws on a 285 L tank at T_ch 57 C, then a cap step of `step` K.

    Returns the model and T_avg before the draw.
    """
    drop = 32 * 0.2 * 43 / 285
    start = CAP_AT_40 + step + drop
    model = make_model(
        Sources(energy_counter=True, humidity_sensors=("bath",)),
        t_avg=start,
        t_ch=57.0,
        volume=285.0,
    )
    model.on_humidity(T0, "bath", 50.0)
    model.on_water_meter(T0, 1000.0, "L")
    model.on_water_meter(T0 + 30 * SECOND, 1032.0, "L")
    change = _sensor_bound(model.on_tank_sensor(T0 + 50 * SECOND, 40.0))
    capacity = 32 * 0.8 * 43 / 285
    assert capacity == pytest.approx(3.86, abs=0.005)
    assert change["removed"] == pytest.approx(min(step, capacity))
    return model, start


def test_reclassified_draw_after_a_cap_step_took_its_capacity() -> None:
    """The cap took all 3.86 K: the extra 1.73 K is left out, 32 L took 4.83 K in all."""
    model, start = _capped_draw_model(step=5.0)
    before = model.t_avg
    balance = model.to_dict()["bal_avg"]
    (event,) = model.on_humidity(T0 + 55 * SECOND, "bath", 70.0)
    assert model.shower_detected
    assert model.t_avg == before
    assert start - model.t_avg == pytest.approx(32 * 43 / 285)
    assert start - model.t_avg == pytest.approx(4.83, abs=0.005)
    assert event.change == {
        "reclassified_litres": pytest.approx(32.0),
        "left_out": pytest.approx(EXTRA_32),
    }
    assert pytest.approx(1.73, abs=0.005) == EXTRA_32
    # The plain balance and the sums take the whole extra drop.
    assert balance - model.to_dict()["bal_avg"] == pytest.approx(EXTRA_32)
    assert model.interval_sums.mixed == pytest.approx(32 * 24 / 285)
    assert model.interval_sums.other == pytest.approx(0.0)


def test_reclassified_draw_after_a_cap_step_took_part_of_its_capacity() -> None:
    """The cap took 3.0 K: T_avg drops by the 0.86 K that is left, and 0.87 K is left out."""
    model, start = _capped_draw_model(step=3.0)
    before = model.t_avg
    (event,) = model.on_humidity(T0 + 55 * SECOND, "bath", 70.0)
    left = 32 * 0.8 * 43 / 285 - 3.0
    assert before - model.t_avg == pytest.approx(left)
    assert before - model.t_avg == pytest.approx(0.86, abs=0.005)
    assert event.change["left_out"] == pytest.approx(EXTRA_32 - left)
    assert event.change["left_out"] == pytest.approx(0.87, abs=0.005)
    assert start - model.t_avg == pytest.approx(32 * 43 / 285)


def test_reclassified_draw_after_its_capacity_expired_takes_the_whole_extra_drop() -> (
    None
):
    """31 minutes after the draw nothing is known of the cap step: T_avg drops by all 1.73 K."""
    model, _ = _capped_draw_model(step=5.0)
    before = model.t_avg
    (event,) = model._apply_reclassify(T0 + 31 * MINUTE, 32.0)  # noqa: SLF001
    assert before - model.t_avg == pytest.approx(EXTRA_32)
    assert event.change == {"reclassified_litres": 32.0}


def test_what_a_cap_step_took_is_left_out_once() -> None:
    """Three reclassifications of 1.73 K leave out the cap's 3.86 K in all, not 5.19 K."""
    model, _ = _capped_draw_model(step=5.0)
    before = model.t_avg
    left_out = 0.0
    for second in (51, 52, 53):
        (event,) = model._apply_reclassify(T0 + second * SECOND, 32.0)  # noqa: SLF001
        left_out += event.change["left_out"]
    capacity = 32 * 0.8 * 43 / 285
    assert left_out == pytest.approx(capacity)
    assert before - model.t_avg == pytest.approx(3 * EXTRA_32 - capacity)
